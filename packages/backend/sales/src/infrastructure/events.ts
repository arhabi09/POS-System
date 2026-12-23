import { AuthorizationError, DomainError } from '@pos/backend-shared-kernel';
import { promotions } from './promotions.js';
import {
  baseQuantity,
  roundMoney,
  promotionalCart,
  type BuyGetPromotion,
  type CartTotals,
} from '@pos/business-logic';
import {
  denominations,
  type Promotion,
  type SaleCompleted,
  type ShiftSettlement,
  type SyncEvent,
} from '@pos/contracts';
import type { EntityManager } from 'typeorm';

import { debt } from './credit.js';
import { useApproval } from './approvals.js';

import type { SalesContext } from './context.js';

export type { SalesContext };
type Line = { debit: string; credit: string; amount: string };
type DrawerKind = 'opening' | 'sale' | 'in' | 'out' | 'refund';
/** Fungsi modul lain yang disuntikkan aplikasi, agar modul sales tidak mengimpor modul bisnis lain. */
export type SalesHooks = {
  price(
    variant: string,
    unit: string,
    quantity: string,
    date: string,
  ): Promise<{ price: string; factor: string } | null>;
  stock(
    lines: { id: string; variant: string; quantity: string }[],
    receipt: string,
    businessDate: string,
  ): Promise<string[]>;
  journal(source: string, businessDate: string, kind: string, lines: Line[]): Promise<boolean>;
  drawer(e: {
    id: string;
    shift: string;
    kind: DrawerKind;
    amount: string;
    reason: string;
    businessDate: string;
  }): Promise<void>;
  drawerExpected(shift: string): Promise<string>;
  /** Izin efektif karyawan di outlet; kosong bila tidak aktif. */
  permissionsOf(mid: string): Promise<string[]>;
  customerLimit?(id: string): Promise<string | undefined>;
  payment(p: {
    id: string;
    order: string;
    amount: string;
    tendered: string;
    change: string;
    businessDate: string;
  }): Promise<void>;
};
type Event<T extends SyncEvent['type']> = Extract<SyncEvent, { type: T }>;

const fail = (code: string, message: string): never => {
  throw new DomainError(code, message);
};
function need(ctx: SalesContext, permission: string) {
  if (!ctx.permissions.includes(permission))
    throw new AuthorizationError('SALES_ACCESS_DENIED', 'Tidak memiliki akses untuk tindakan ini.');
}
/**
 * Kunci shift terminal ini. `late` menerima shift yang sudah ditutup: uang sudah berpindah tangan
 * sebelum event tiba, misalnya setelah Owner menutup paksa shift.
 */
async function openShiftOf(db: EntityManager, ctx: SalesContext, id: string, late = false) {
  const [shift] = await db.query<{ business_date: string; status: string }[]>(
    'SELECT business_date::text,status FROM sales.shifts WHERE id=$1 AND register_id=$2 FOR UPDATE',
    [id, ctx.register],
  );
  if (!shift) return fail('SALES_SHIFT_NOT_FOUND', 'Shift tidak ditemukan untuk terminal ini.');
  if (shift.status !== 'open' && !late) fail('SALES_SHIFT_CLOSED', 'Shift sudah ditutup.');
  return shift;
}
/** Kas seharusnya ikut berubah bila kas bergerak setelah shift ditutup. */
async function refreshExpected(
  db: EntityManager,
  hooks: SalesHooks,
  id: string,
  shift: { status: string },
) {
  if (shift.status !== 'open')
    await db.query('UPDATE sales.shifts SET expected=$2 WHERE id=$1', [
      id,
      await hooks.drawerExpected(id),
    ]);
}
/** True bila shift ada di server. Dipakai untuk menunda event yang tiba lebih dulu. */
export async function shiftExists(db: EntityManager, id: string) {
  return (await db.query<unknown[]>('SELECT 1 FROM sales.shifts WHERE id=$1', [id])).length > 0;
}

export async function openShift(
  db: EntityManager,
  ctx: SalesContext,
  e: Event<'shift.opened'>,
  hooks: SalesHooks,
) {
  need(ctx, 'cash.record');
  const [busy] = await db.query<unknown[]>(
    "SELECT 1 FROM sales.shifts WHERE register_id=$1 AND status='open'",
    [ctx.register],
  );
  if (busy) fail('SALES_SHIFT_OPEN', 'Terminal masih memiliki shift terbuka.');
  const p = e.payload;
  await db.query(
    `INSERT INTO sales.shifts(tenant_id,id,outlet_id,register_id,device_id,business_date,opened_by,opened_at,opening_cash,cashier)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$7)`,
    [
      ctx.tid,
      p.shift,
      ctx.oid,
      ctx.register,
      ctx.did,
      e.businessDate,
      ctx.mid,
      p.openedAt,
      p.openingCash,
    ],
  );
  await hooks.drawer({
    id: e.eventId,
    shift: p.shift,
    kind: 'opening',
    amount: p.openingCash,
    reason: 'Kas awal',
    businessDate: e.businessDate,
  });
}

export async function moveCash(
  db: EntityManager,
  ctx: SalesContext,
  e: Event<'cash.moved'>,
  hooks: SalesHooks,
) {
  need(ctx, 'cash.record');
  const p = e.payload;
  const shift = await openShiftOf(db, ctx, p.shift, true);
  if (p.direction === 'out' && Number(await hooks.drawerExpected(p.shift)) < Number(p.amount))
    fail('SALES_DRAWER_SHORT', 'Kas laci tidak mencukupi.');
  await hooks.drawer({
    id: p.id,
    shift: p.shift,
    kind: p.direction,
    amount: p.amount,
    reason: p.reason,
    businessDate: shift.business_date,
  });
  const [debit, credit] = p.direction === 'in' ? ['1101', '6101'] : ['6101', '1101'];
  if (
    !(await hooks.journal(p.id, shift.business_date, 'cash.' + p.direction, [
      { debit, credit, amount: p.amount },
    ]))
  )
    fail('SALES_PERIOD_CLOSED', 'Periode akuntansi sudah ditutup.');
  await refreshExpected(db, hooks, p.shift, shift);
}

function percentOf(part: string, whole: string) {
  return Number(whole) > 0 ? (Number(part) / Number(whole)) * 100 : 0;
}
async function outletSettings(db: EntityManager, oid: string) {
  const [s] = await db.query<{ max: string; service: string; tax: string; included: boolean }[]>(
    'SELECT max_discount::text max,service_rate::text service,tax_rate::text tax,tax_included included FROM sales.settings WHERE outlet_id=$1',
    [oid],
  );
  return {
    max: Number(s?.max ?? '0'),
    service: Number(s?.service ?? '0'),
    tax: Number(s?.tax ?? '0'),
    included: s?.included ?? false,
  };
}

async function approvedPrice(db: EntityManager, ctx: SalesContext, approval: string, line: string) {
  try {
    return (await useApproval(db, ctx, approval, 'price', line)).amount;
  } catch (err) {
    if (err instanceof DomainError) return null;
    throw err;
  }
}

/**
 * Uang yang dibayar harus sama. Pembagian pembulatan antarbaris dari aplikasi versi lain boleh
 * berbeda karena server menyimpan dan menjurnal pembagiannya sendiri.
 */
function sameTotals(server: CartTotals, client: CartTotals) {
  const money = (t: CartTotals) =>
    JSON.stringify([
      [t.subtotal, t.lineDiscount, t.orderDiscount, t.service, t.tax, t.total],
      t.lines.map((l) => [l.id, l.gross, l.lineDiscount]),
    ]);
  return money(server) === money(client);
}

export async function completeSale(
  db: EntityManager,
  ctx: SalesContext,
  e: Event<'sales.order.completed'>,
  hooks: SalesHooks,
) {
  need(ctx, 'sales.create');
  const p: SaleCompleted = e.payload;
  const shift = await openShiftOf(db, ctx, p.shift, true);
  // Penjualan offline dapat dikirim sesi kasir lain; catat atas nama kasir yang menjual.
  const flags = new Set<string>();
  if (shift.status !== 'open') flags.add('shift_closed');
  if (p.cashier !== ctx.mid && !(await hooks.permissionsOf(p.cashier)).includes('sales.create')) {
    // Uang sudah diterima: kasir yang kini nonaktif tetap dicatat dan ditinjau; ID asing ditolak.
    const [member] = await db.query<unknown[]>(
      'SELECT 1 FROM core.tenant_memberships WHERE id=$1',
      [p.cashier],
    );
    if (!member) fail('SALES_CASHIER_INVALID', 'Kasir penjualan tidak dikenal.');
    flags.add('cashier_review');
  }
  const date = shift.business_date;
  const ids = p.lines.flatMap((l) => (l.promotion ? [l.promotion] : []));
  const rules: BuyGetPromotion[] = [];
  if (ids.length) {
    const versions = await db.query<{ id: string; rule: Omit<Promotion, 'id'> }[]>(
      'SELECT id,rule FROM sales.promotions WHERE outlet_id=$1 AND id=ANY($2::uuid[])',
      [ctx.oid, ids],
    );
    const latest = await promotions(db, ctx.oid);
    for (const l of p.lines) {
      if (!l.promotion) continue;
      const rule = versions.find((v) => v.id === l.promotion)?.rule;
      if (
        !rule?.enabled ||
        rule.variant !== l.variant ||
        rule.unit !== l.unit ||
        rule.start > date ||
        rule.end < date
      )
        return fail('PROMO_INVALID', 'Promo tidak tersedia.');
      if (!latest.some((v) => v.id === l.promotion)) flags.add('price_review');
      rules.push({ ...rule, id: l.promotion, lineId: l.id });
    }
  }
  const calculation = () =>
    promotionalCart(
      {
        lines: p.lines.map((l) => ({
          id: l.id,
          price: l.price,
          quantity: l.quantity,
          discount: l.discount,
        })),
        discount: p.discount,
        serviceRate: p.serviceRate,
        taxRate: p.taxRate,
        taxIncluded: p.taxIncluded,
      },
      rules,
    );
  let calculated;
  try {
    calculated = calculation();
  } catch {
    return fail('PROMO_INVALID', 'Periksa promo dan diskon.');
  }
  const { totals, applied } = calculated;
  if (!sameTotals(totals, p.totals))
    fail('SALES_TOTAL_MISMATCH', 'Total penjualan tidak sesuai perhitungan server.');
  const cash = BigInt(p.payment.tendered) - BigInt(p.payment.change);
  const unpaid = BigInt(totals.total) - cash;
  if (
    cash < 0 ||
    (p.credit
      ? unpaid <= 0 ||
        (p.payment.change !== '0' && (p.credit.kind !== 'digital' || !p.credit.report || !cash))
      : unpaid !== 0n)
  )
    fail('SALES_PAYMENT_MISMATCH', 'Pembayaran tunai atau kembalian tidak sesuai.');
  const credit = p.credit;
  if (credit) {
    need(ctx, 'payments.receive');
    if (credit.kind !== 'digital' && cash > 0)
      fail('CREDIT_SPLIT', 'Tempo dan kasbon tidak bisa dicampur.');
    if (credit.kind !== 'digital' && credit.dueDate < date)
      fail('CREDIT_DATE', 'Jatuh tempo mendahului tanggal transaksi.');
    if (credit.customer) {
      const max = await hooks.customerLimit?.(credit.customer);
      if (max === undefined) return fail('CUSTOMER_UNKNOWN', 'Pelanggan tidak aktif.');
      if (
        credit.kind === 'kasbon' &&
        BigInt(await debt(db, ctx.tid, credit.customer)) + unpaid > BigInt(max)
      ) {
        if (credit.offline) flags.add('credit_limit');
        else {
          if (!credit.approval) return fail('CREDIT_LIMIT', 'Butuh persetujuan supervisor.');
          const approved = await useApproval(db, ctx, credit.approval, 'credit', p.id);
          if (approved.amount !== String(unpaid))
            fail('CREDIT_APPROVAL', 'Nominal persetujuan berbeda.');
        }
      }
    }
  }
  const outlet = await outletSettings(db, ctx.oid);
  const limit = ctx.permissions.includes('products.update') ? 100 : outlet.max;
  // Tarif dari perangkat yang berbeda dari pengaturan outlet ditinjau, bukan ditolak.
  if (
    Number(p.serviceRate) !== outlet.service ||
    Number(p.taxRate) !== outlet.tax ||
    p.taxIncluded !== outlet.included
  )
    flags.add('price_review');
  const stockLines: { id: string; variant: string; quantity: string }[] = [];
  const factors: string[] = [];
  p.lines.forEach((l, i) => {
    const t = totals.lines[i];
    const saving = Number(applied.find((r) => r.lineId === l.id)?.saving ?? 0);
    if (
      t &&
      percentOf(String(Number(t.lineDiscount) - saving), String(Number(t.gross) - saving)) > limit
    )
      flags.add('price_review');
  });
  if (
    percentOf(totals.orderDiscount, String(Number(totals.subtotal) - Number(totals.lineDiscount))) >
    limit
  )
    flags.add('price_review');
  for (const l of p.lines) {
    if (l.incidental) {
      need(ctx, 'sales.incidental');
      if (
        p.cashier !== ctx.mid &&
        !(await hooks.permissionsOf(p.cashier)).includes('sales.incidental')
      )
        return fail('SALES_INCIDENTAL', 'Kasir tidak berizin.');
      const [service] = await db.query<unknown[]>(
        `SELECT 1 FROM catalog.product_variants v JOIN catalog.products p ON p.id=v.product_id JOIN catalog.product_units u ON u.variant_id=v.id
      WHERE v.id=$1 AND u.unit_id=$2 AND u.factor=1 AND u.is_active AND v.is_active AND p.is_sellable AND p.is_active AND p.product_type='service' AND NOT p.is_stock_tracked`,
        [l.variant, l.unit],
      );
      if (!service || l.factor !== '1' || !Number(l.price) || l.override || l.promotion)
        return fail('SALES_INCIDENTAL', 'Pilih varian jasa aktif tanpa stok dan masukkan harga.');
      factors.push('1');
      continue;
    }
    const official = await hooks.price(l.variant, l.unit, l.quantity, date);
    // Harga diganti dengan persetujuan supervisor untuk baris ini dan harga yang sama.
    const approved = l.override ? await approvedPrice(db, ctx, l.override.approval, l.id) : null;
    const priceOk =
      approved !== null
        ? roundMoney(approved) === roundMoney(l.price)
        : official && roundMoney(official.price) === roundMoney(l.price);
    if (!official || !priceOk || baseQuantity(official.factor, '1') !== baseQuantity(l.factor, '1'))
      flags.add('price_review');
    const factor = official?.factor ?? l.factor;
    factors.push(factor);
    stockLines.push({
      id: l.id,
      variant: l.variant,
      quantity: baseQuantity(factor, l.quantity),
    });
  }
  // Persetujuan stok minus hanya dicatat bila sah untuk pesanan ini.
  let stockApproval: string | null = null;
  if (p.stockApproval)
    try {
      await useApproval(db, ctx, p.stockApproval, 'stock', p.id);
      stockApproval = p.stockApproval;
    } catch (err) {
      if (!(err instanceof DomainError)) throw err;
      flags.add('price_review');
    }
  const short = stockLines.length ? await hooks.stock(stockLines, p.receipt, date) : [];
  if (short.length) flags.add('stock_short');
  await db.query(
    `INSERT INTO sales.orders(tenant_id,id,shift_id,outlet_id,receipt,cashier,business_date,occurred_at,subtotal,line_discount,order_discount,service,tax,total,flags,payload,stock_approval)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
    [
      ctx.tid,
      p.id,
      p.shift,
      ctx.oid,
      p.receipt,
      p.cashier,
      date,
      e.occurredAt,
      totals.subtotal,
      totals.lineDiscount,
      totals.orderDiscount,
      totals.service,
      totals.tax,
      totals.total,
      [...flags].sort(),
      JSON.stringify(p),
      stockApproval,
    ],
  );
  for (const [i, l] of p.lines.entries()) {
    const t = totals.lines[i];
    if (!t) continue;
    await db.query(
      `INSERT INTO sales.order_items(tenant_id,order_id,id,variant_id,unit_id,factor,quantity,price,discount,net,service,tax,total)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        ctx.tid,
        p.id,
        l.id,
        l.variant,
        l.unit,
        factors[i],
        l.quantity,
        l.price,
        JSON.stringify(l.discount),
        t.net,
        t.service,
        t.tax,
        t.total,
      ],
    );
  }
  if (credit)
    await db.query(
      'INSERT INTO sales.receivables(tenant_id,order_id,customer_id,amount,due_date,kind,approval) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [
        ctx.tid,
        p.id,
        credit.customer ?? null,
        String(unpaid),
        credit.kind === 'digital' ? null : credit.dueDate,
        credit.kind,
        credit.kind === 'kasbon' && !credit.offline ? (credit.approval ?? null) : null,
      ],
    );
  if (!credit || cash > 0) {
    await hooks.payment({
      id: e.eventId,
      order: p.id,
      amount: String(cash),
      tendered: p.payment.tendered,
      change: p.payment.change,
      businessDate: date,
    });
    await hooks.drawer({
      id: p.id,
      shift: p.shift,
      kind: 'sale',
      amount: String(cash),
      reason: p.receipt,
      businessDate: date,
    });
  }
  const debit = credit ? '1103' : '1101';
  const revenue = String(BigInt(totals.total) - BigInt(totals.service) - BigInt(totals.tax));
  const posted = await hooks.journal(p.id, date, 'sales.order', [
    { debit, credit: '4101', amount: revenue },
    { debit, credit: '4102', amount: totals.service },
    { debit, credit: '2102', amount: totals.tax },
    ...(credit && cash > 0 ? [{ debit: '1101', credit: '1103', amount: String(cash) }] : []),
  ]);
  if (!posted) fail('SALES_PERIOD_CLOSED', 'Periode akuntansi sudah ditutup.');
  await refreshExpected(db, hooks, p.shift, shift);
  return { flags: [...flags] };
}

async function checkKitchen(db: EntityManager, shift: string) {
  if (
    (
      await db.query<unknown[]>(
        "SELECT 1 FROM fnb.bills WHERE body->>'shift'=$1 AND body->>'status'='open'",
        [shift],
      )
    ).length
  )
    fail('FNB_OPEN', 'Selesaikan tagihan F&B sebelum menutup shift.');
}
export async function closeShift(
  db: EntityManager,
  ctx: SalesContext,
  e: Event<'shift.closed'>,
  hooks: SalesHooks,
) {
  need(ctx, 'cash.record');
  const p = e.payload;
  // Shift yang ditutup paksa masih menerima hitungan kas dari perangkat, sekali.
  const { status } = await openShiftOf(db, ctx, p.shift, true);
  if (status !== 'open') {
    const [uncounted] = await db.query<unknown[]>(
      'SELECT 1 FROM sales.shifts WHERE id=$1 AND forced_reason IS NOT NULL AND counted_total IS NULL',
      [p.shift],
    );
    if (!uncounted) fail('SALES_SHIFT_CLOSED', 'Shift sudah ditutup.');
  }
  await checkKitchen(db, p.shift);
  const counted = denominations.reduce(
    (n, d) => n + Number(d) * Number((p.counted as Partial<Record<string, string>>)[d] ?? '0'),
    0,
  );
  if (String(counted) !== p.countedTotal)
    fail('SALES_COUNT_MISMATCH', 'Jumlah per pecahan tidak sama dengan total fisik.');
  const expected = await hooks.drawerExpected(p.shift);
  await db.query(
    `UPDATE sales.shifts SET status='closed',closed_by=coalesce(closed_by,$2),closed_at=coalesce(closed_at,$3),counted=$4,counted_total=$5,expected=$6,close_reason=$7 WHERE id=$1`,
    [
      p.shift,
      ctx.mid,
      e.occurredAt,
      JSON.stringify(p.counted),
      p.countedTotal,
      expected,
      p.reason ?? null,
    ],
  );
  return { expected };
}

/**
 * Serah terima shift ke kasir lain di outlet yang sama. Selisih kas di atas toleransi outlet
 * memerlukan persetujuan sebesar minimal selisihnya.
 */
export async function handoverShift(
  db: EntityManager,
  ctx: SalesContext,
  e: Event<'shift.handover'>,
  hooks: SalesHooks,
) {
  need(ctx, 'cash.record');
  const p = e.payload;
  await openShiftOf(db, ctx, p.shift);
  const counted = denominations.reduce(
    (n, d) => n + Number(d) * Number((p.counted as Partial<Record<string, string>>)[d] ?? '0'),
    0,
  );
  if (String(counted) !== p.countedTotal)
    fail('SALES_COUNT_MISMATCH', 'Jumlah per pecahan tidak sama dengan total fisik.');
  const [target] = await db.query<{ mid: string }[]>(
    `SELECT p.membership_id mid FROM identity.employee_pins p JOIN core.member_outlet_access a ON a.membership_id=p.membership_id
 WHERE p.code=$1 AND a.outlet_id=$2`,
    [p.to, ctx.oid],
  );
  if (!target)
    return fail('SALES_HANDOVER_TARGET', 'Kasir pengganti tidak ditemukan di outlet ini.');
  if (target.mid === ctx.mid) fail('SALES_HANDOVER_TARGET', 'Pilih kasir lain.');
  const allowed = await hooks.permissionsOf(target.mid);
  if (!allowed.includes('sales.create') || !allowed.includes('cash.record'))
    fail('SALES_HANDOVER_TARGET', 'Kasir pengganti tidak berwenang menjual atau mencatat kas.');
  const expected = await hooks.drawerExpected(p.shift);
  const diff = Math.abs(counted - Number(expected));
  const [setting] = await db.query<{ tolerance: string }[]>(
    'SELECT tolerance::text FROM sales.settings WHERE outlet_id=$1',
    [ctx.oid],
  );
  if (diff > Number(setting?.tolerance ?? '0')) {
    if (!p.approval)
      return fail('SALES_HANDOVER_APPROVAL', 'Selisih kas melebihi toleransi. Minta persetujuan.');
    const approval = await useApproval(db, ctx, p.approval, 'handover', p.shift);
    if (Number(approval.amount) < diff)
      fail('SALES_APPROVAL_INVALID', 'Persetujuan lebih kecil dari selisih.');
  }
  await db.query(
    `INSERT INTO sales.handovers(tenant_id,id,shift_id,from_cashier,to_cashier,counted,counted_total,expected,approval,reason)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      ctx.tid,
      e.eventId,
      p.shift,
      ctx.mid,
      target.mid,
      JSON.stringify(p.counted),
      p.countedTotal,
      expected,
      p.approval ?? null,
      p.reason ?? null,
    ],
  );
  await db.query('UPDATE sales.shifts SET cashier=$2 WHERE id=$1', [p.shift, target.mid]);
}

/** Tutup paksa oleh pemilik atau pemegang izin persetujuan void, dengan alasan. */
export async function forceCloseShift(
  db: EntityManager,
  shift: string,
  actor: string,
  reason: string,
  expected: string,
) {
  const [row] = await db.query<{ status: string }[]>(
    'SELECT status FROM sales.shifts WHERE id=$1 FOR UPDATE',
    [shift],
  );
  if (!row) return fail('SALES_SHIFT_NOT_FOUND', 'Shift tidak ditemukan.');
  if (row.status !== 'open') fail('SALES_SHIFT_CLOSED', 'Shift sudah ditutup.');
  await checkKitchen(db, shift);
  await db.query(
    `UPDATE sales.shifts SET status='closed',closed_by=$2,closed_at=clock_timestamp(),expected=$3,forced_reason=$4 WHERE id=$1`,
    [shift, actor, expected, reason],
  );
}

export type SettleHooks = {
  expected(shift: string): Promise<string>;
  journal(source: string, businessDate: string, lines: Line[]): Promise<boolean>;
};
/**
 * Setujui selisih kas shift tertutup dan jurnal ke akun Selisih kas. Shift yang ditutup paksa tanpa
 * hitungan harus diisi kas fisiknya. Penjualan terlambat dapat memunculkan sisa selisih baru.
 */
export async function settleShift(
  db: EntityManager,
  actor: { tid: string; mid: string; owner: boolean },
  id: string,
  input: ShiftSettlement,
  hooks: SettleHooks,
) {
  const [shift] = await db.query<
    { date: string; status: string; counted: string | null; people: (string | null)[] }[]
  >(
    `SELECT business_date::text date,status,counted_total::text counted,ARRAY[opened_by,cashier,closed_by]::text[] people
 FROM sales.shifts WHERE id=$1 FOR UPDATE`,
    [id],
  );
  if (!shift) return fail('SALES_SHIFT_NOT_FOUND', 'Shift tidak ditemukan.');
  if (shift.status !== 'closed')
    fail('SALES_SHIFT_OPEN', 'Tutup shift sebelum menyetujui selisih.');
  if (!actor.owner && shift.people.includes(actor.mid))
    throw new AuthorizationError('SALES_SELF_APPROVAL', 'Minta persetujuan dari orang lain.');
  if (shift.counted === null && input.counted === undefined)
    fail('SALES_COUNT_REQUIRED', 'Isi kas fisik di laci.');
  if (shift.counted !== null && input.counted !== undefined)
    fail('SALES_COUNT_EXISTS', 'Kas fisik sudah dihitung kasir.');
  const counted = shift.counted ?? input.counted ?? '0';
  const expected = await hooks.expected(id);
  await db.query('UPDATE sales.shifts SET counted_total=$2,expected=$3 WHERE id=$1', [
    id,
    counted,
    expected,
  ]);
  const [row] = await db.query<{ source: string; delta: string; short: boolean; amount: string }[]>(
    `SELECT source,trim_scale(delta)::text delta,delta<0 short,trim_scale(abs(delta))::text amount FROM (
 SELECT uuidv7() source,$2::numeric-$3::numeric-coalesce((SELECT sum(amount) FROM sales.shift_settlements WHERE shift_id=$1),0) delta) x`,
    [id, counted, expected],
  );
  if (!row) return fail('SALES_SHIFT_NOT_FOUND', 'Shift tidak ditemukan.');
  if (row.amount === '0') {
    if (input.counted === undefined)
      fail('SALES_NO_VARIANCE', 'Tidak ada selisih untuk disetujui.');
    return { amount: '0' };
  }
  await db.query(
    'INSERT INTO sales.shift_settlements(tenant_id,id,shift_id,amount,reason,actor) VALUES($1,$2,$3,$4,$5,$6)',
    [actor.tid, row.source, id, row.delta, input.reason, actor.mid],
  );
  const [debit, credit] = row.short ? ['6230', '1101'] : ['1101', '6230'];
  if (!(await hooks.journal(row.source, shift.date, [{ debit, credit, amount: row.amount }])))
    fail('SALES_PERIOD_CLOSED', 'Periode akuntansi sudah ditutup.');
  return { amount: row.delta };
}
