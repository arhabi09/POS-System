import { AuthorizationError, ConflictError, DomainError } from '@pos/backend-shared-kernel';
import {
  directIncentive,
  prepaidFulfillment,
  settleExchange,
  type Delivery,
  type Incentive,
  type IncentivePolicy,
} from '@pos/business-logic';
import type { SyncEvent, RefundRequest } from '@pos/contracts';
import type { EntityManager } from 'typeorm';
import { completeSale, type SalesContext, type SalesHooks } from './events.js';
import { refundSale, type RefundHooks } from './refunds.js';

type Sale = Extract<SyncEvent, { type: 'sales.order.completed' }>;
export type CheckoutExtra =
  | { type: 'prepay'; sale: Sale }
  | { type: 'deliver'; order: string; delivery: Delivery }
  | { type: 'exchange'; sale: Sale; original: RefundRequest }
  | {
      type: 'incentive';
      sale: Sale;
      payout: Omit<Incentive, 'cashierId' | 'orderId'>;
      organization: boolean;
    };

function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new DomainError('SALES_CHECKOUT_INVALID', message);
}
function checked<T>(calculate: () => T) {
  try {
    return calculate();
  } catch (error) {
    throw new DomainError(
      'SALES_CHECKOUT_INVALID',
      error instanceof Error ? error.message : 'Data transaksi tidak valid.',
    );
  }
}

export async function saveIncentivePolicy(
  db: EntityManager,
  tid: string,
  outlet: string,
  actor: string,
  policy: IncentivePolicy,
) {
  await db.query(
    'INSERT INTO sales.incentive_policies(tenant_id,outlet_id,actor,policy) VALUES($1,$2,$3,$4)',
    [tid, outlet, actor, policy],
  );
}

type Item = { lineId: string; quantity: string; total: string; tax: string; service: string };
export function deliveryPosting(lines: Item[], deliveries: Delivery[]) {
  const projected = prepaidFulfillment(lines, deliveries);
  const postings = ['4101', '4102', '2102'].map((credit) => {
    const components = lines.map((l) => ({
      ...l,
      total:
        credit === '4101'
          ? String(BigInt(l.total) - BigInt(l.tax) - BigInt(l.service))
          : credit === '4102'
            ? l.service
            : l.tax,
    }));
    const result = prepaidFulfillment(components, deliveries);
    return {
      debit: '2202',
      credit,
      amount: result.movements.at(-1)?.appliedAdvance ?? '0',
      remaining: result.remainingAdvance,
    };
  });
  const released = String(postings.reduce((sum, p) => sum + BigInt(p.amount), 0n));
  const remainingAdvance = String(postings.reduce((sum, p) => sum + BigInt(p.remaining), 0n));
  return {
    status: projected.status,
    remaining: projected.remaining,
    remainingAdvance,
    released,
    lines: postings.map(({ debit, credit, amount }) => ({ debit, credit, amount })),
  };
}

async function deliver(
  db: EntityManager,
  ctx: SalesContext,
  h: SalesHooks,
  order: string,
  d: Delivery,
  shift: string,
  date: string,
) {
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,4))', [
    ctx.tid + order.toLowerCase(),
  ]);
  const [source] = await db.query<{ receipt: string; variant: string; quantity: string }[]>(
    `
 SELECT o.receipt,i.variant_id variant,trim_scale(i.factor*$4::numeric)::text quantity
 FROM sales.prepaid p JOIN sales.orders o ON o.tenant_id=p.tenant_id AND o.id=p.order_id
 JOIN sales.order_items i ON i.tenant_id=p.tenant_id AND i.order_id=p.order_id
 WHERE p.tenant_id=$1 AND p.order_id=$2 AND i.id=$3 AND o.outlet_id=$5 AND i.factor*$4::numeric=round(i.factor*$4::numeric,6)`,
    [ctx.tid, order, d.lineId, d.quantity, ctx.oid],
  );
  ensure(
    source && d.locationId === 'store',
    'Periksa baris pesanan, jumlah dan lokasi penyerahan.',
  );
  const lines = await db.query<Item[]>(
    `SELECT id "lineId",quantity::text,trim_scale(total)::text total,trim_scale(service)::text service,trim_scale(tax)::text tax FROM sales.order_items WHERE tenant_id=$1 AND order_id=$2 ORDER BY id`,
    [ctx.tid, order],
  );
  const previous = await db.query<Delivery[]>(
    `SELECT id,item_id "lineId",quantity::text,location "locationId" FROM sales.deliveries WHERE tenant_id=$1 AND order_id=$2 ORDER BY sequence`,
    [ctx.tid, order],
  );
  const result = checked(() => deliveryPosting(lines, [...previous, d]));
  const short = await h.stock(
    [{ id: d.id, variant: source.variant, quantity: source.quantity }],
    source.receipt,
    date,
  );
  ensure(!short.length, 'Stok tidak mencukupi untuk penyerahan.');
  await db.query(
    'INSERT INTO sales.deliveries(tenant_id,id,order_id,item_id,shift_id,actor,location,quantity,released) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [ctx.tid, d.id, order, d.lineId, shift, ctx.mid, d.locationId, d.quantity, result.released],
  );
  ensure(await h.journal(d.id, date, 'sales.delivery', result.lines), 'Periode sudah ditutup.');
  return {
    status: result.status,
    remaining: result.remaining,
    remainingAdvance: result.remainingAdvance,
    released: result.released,
  };
}

async function processCheckout(
  db: EntityManager,
  ctx: SalesContext,
  c: CheckoutExtra,
  h: SalesHooks,
  r: RefundHooks,
) {
  const [shift] = await db.query<{ id: string; date: string }[]>(
    `SELECT id,business_date::text date FROM sales.shifts WHERE tenant_id=$1 AND outlet_id=$2 AND register_id=$3 AND status='open' AND coalesce(cashier,opened_by)=$4 FOR UPDATE`,
    [ctx.tid, ctx.oid, ctx.register, ctx.mid],
  );
  ensure(shift, 'Shift kasir tidak aktif.');
  if (c.type === 'deliver') return deliver(db, ctx, h, c.order, c.delivery, shift.id, shift.date);
  const sale = c.sale,
    p = sale.payload;
  ensure(
    p.cashier === ctx.mid && p.shift === shift.id && !p.credit && sale.businessDate === shift.date,
    'Periksa kasir, tanggal dan pelunasan.',
  );
  const date = shift.date;
  const pay = async (hooks: SalesHooks) => {
    const result = await completeSale(db, ctx, sale, hooks);
    ensure(!result.flags.length, 'Transaksi memerlukan pemeriksaan harga atau stok.');
  };
  if (c.type === 'prepay') {
    ensure(!p.lines.some((l) => l.incidental), 'Jasa insidental harus diserahkan langsung.');
    ensure(BigInt(p.totals.total) > 0n, 'Nilai uang muka harus positif.');
    await pay({
      ...h,
      stock: () => Promise.resolve([]),
      journal: () =>
        h.journal(p.id, date, 'sales.advance', [
          { debit: '1101', credit: '2202', amount: p.totals.total },
        ]),
    });
    await db.query('INSERT INTO sales.prepaid VALUES($1,$2,$3)', [ctx.tid, p.id, p.totals.total]);
    return { status: 'pending', remainingAdvance: p.totals.total };
  }
  if (c.type === 'exchange') {
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,4))', [
      ctx.tid + c.original.order.toLowerCase(),
    ]);
    const [original] = await db.query<{ paid: string }[]>(
      'SELECT total::text paid FROM sales.orders WHERE tenant_id=$1 AND id=$2 AND outlet_id=$3',
      [ctx.tid, c.original.order, ctx.oid],
    );
    ensure(original, 'Struk tidak ditemukan.');
    const [prev] = await db.query<{ amount: string }[]>(
      'SELECT coalesce(sum(amount),0)::text amount FROM sales.refunds WHERE tenant_id=$1 AND order_id=$2',
      [ctx.tid, c.original.order],
    );
    // Both sides pass through the same clearing account. Only the difference touches cash.
    const returned = await refundSale(db, ctx, c.original, {
      ...r,
      drawer: () => Promise.resolve(),
      journal: (source, day, kind, lines) =>
        h.journal(
          source,
          day,
          kind,
          lines.map((l) => ({ ...l, credit: '2202' })),
        ),
    });
    const difference = checked(() =>
      settleExchange({
        orderId: c.original.order,
        returnId: returned.refund,
        replacementOrderId: p.id,
        reason: c.original.reason,
        approvalId: c.original.approval,
        online: true,
        paid: original.paid,
        previouslyReturned: prev?.amount ?? '0',
        returnTotal: returned.amount,
        replacementTotal: p.totals.total,
      }),
    );
    const { collect, refund } = difference;
    ensure(
      p.payment.tendered === p.totals.total && p.payment.change === '0',
      'Penjualan pengganti harus senilai tagihan.',
    );
    ensure(BigInt(refund) <= BigInt(await h.drawerExpected(shift.id)), 'Kas laci tidak mencukupi.');
    await pay({
      ...h,
      drawer: () => Promise.resolve(),
      payment: (v) =>
        collect === '0'
          ? Promise.resolve()
          : h.payment({ ...v, amount: collect, tendered: collect }),
      journal: (source, day, kind, lines) =>
        h.journal(source, day, kind, [
          ...lines.map((l) => ({ ...l, debit: '2202' })),
          { debit: '1101', credit: '2202', amount: collect },
          { debit: '2202', credit: '1101', amount: refund },
        ]),
    });
    if (refund !== '0' || collect !== '0')
      await h.drawer({
        id: p.id,
        shift: shift.id,
        kind: refund === '0' ? 'sale' : 'refund',
        amount: refund === '0' ? collect : refund,
        reason: p.receipt,
        businessDate: date,
      });
    await db.query('INSERT INTO sales.exchanges VALUES($1,$2,$3,$4,$5)', [
      ctx.tid,
      returned.refund,
      p.id,
      collect,
      refund,
    ]);
    return difference;
  }
  const [policy] = await db.query<{ id: string; policy: IncentivePolicy }[]>(
    'SELECT id,policy FROM sales.incentive_policies WHERE tenant_id=$1 AND outlet_id=$2 ORDER BY created DESC,id DESC LIMIT 1',
    [ctx.tid, ctx.oid],
  );
  ensure(policy, 'Insentif belum diaktifkan.');
  const result = checked(() =>
    directIncentive(
      policy.policy,
      {
        authorized: ctx.permissions.includes('sales.incentive'),
        atCheckout: true,
        representsOrganization: c.organization,
        paid: p.totals.total,
      },
      { ...c.payout, orderId: p.id, cashierId: ctx.mid },
    ),
  );
  const expense = result.expense;
  await pay(h);
  if (expense.method === 'cash') {
    ensure(
      BigInt(await h.drawerExpected(shift.id)) >= BigInt(expense.amount),
      'Kas laci tidak mencukupi.',
    );
    await h.drawer({
      id: expense.id,
      shift: shift.id,
      kind: 'out',
      amount: expense.amount,
      reason: expense.reason,
      businessDate: date,
    });
  }
  ensure(
    await h.journal(expense.id, date, 'sales.incentive', [
      {
        debit: '6102',
        credit: expense.method === 'cash' ? '1101' : '1102',
        amount: expense.amount,
      },
    ]),
    'Periode sudah ditutup.',
  );
  await db.query('INSERT INTO sales.incentives VALUES($1,$2,$3,$4,$5,$6,$7)', [
    ctx.tid,
    expense.id,
    p.id,
    policy.id,
    expense.amount,
    expense.proofId,
    expense,
  ]);
  return result;
}

export async function checkoutExtra(
  db: EntityManager,
  ctx: SalesContext,
  c: CheckoutExtra,
  h: SalesHooks,
  r: RefundHooks,
) {
  ensure(db.queryRunner?.isTransactionActive, 'Transaksi wajib aktif.');
  if (
    !['sales.create', 'payments.receive', 'cash.record'].every((code) =>
      ctx.permissions.includes(code),
    )
  )
    throw new AuthorizationError('CHECKOUT_DENIED', 'Tidak berizin.');
  const id = c.type === 'deliver' ? c.delivery.id : c.sale.eventId;
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,17))', [
    ctx.tid + id.toLowerCase(),
  ]);
  const [prior] = await db.query<{ same: boolean; result: Record<string, unknown> }[]>(
    'SELECT request=$3::jsonb AND actor=$4 AND outlet_id=$5 same,result FROM sales.checkout_operations WHERE tenant_id=$1 AND id=$2',
    [ctx.tid, id, c, ctx.mid, ctx.oid],
  );
  if (prior) {
    if (!prior.same) throw new ConflictError('CHECKOUT_REPLAY', 'ID transaksi sudah dipakai.');
    return prior.result;
  }
  const result = await processCheckout(db, ctx, c, h, r);
  await db.query(
    'INSERT INTO sales.checkout_operations(tenant_id,id,actor,outlet_id,request,result) VALUES($1,$2,$3,$4,$5,$6)',
    [ctx.tid, id, ctx.mid, ctx.oid, c, result],
  );
  return result;
}

export async function currentPolicy(db: EntityManager, outlet: string) {
  const [row] = await db.query<{ policy: IncentivePolicy }[]>(
    'SELECT policy FROM sales.incentive_policies WHERE outlet_id=$1 ORDER BY created DESC,id DESC LIMIT 1',
    [outlet],
  );
  return row?.policy ?? { enabled: false, requireSupervisor: true };
}
export async function pendingDeliveries(db: EntityManager, outlet: string) {
  return db.query<
    {
      order: string;
      lineId: string;
      receipt: string;
      name: string;
      unit: string;
      remaining: string;
    }[]
  >(
    `SELECT o.id "order",i.id "lineId",o.receipt,p.name||' · '||v.sku AS name,u.code unit,trim_scale(i.quantity-coalesce(sum(d.quantity),0))::text remaining
 FROM sales.prepaid a JOIN sales.orders o ON o.id=a.order_id JOIN sales.order_items i ON i.order_id=a.order_id JOIN catalog.product_variants v ON v.id=i.variant_id JOIN catalog.products p ON p.id=v.product_id JOIN catalog.units u ON u.id=i.unit_id LEFT JOIN sales.deliveries d ON d.item_id=i.id AND d.order_id=o.id
 WHERE o.outlet_id=$1 GROUP BY o.id,o.receipt,i.id,i.quantity,p.name,v.sku,u.code,o.occurred_at HAVING i.quantity>coalesce(sum(d.quantity),0) ORDER BY o.occurred_at,i.id`,
    [outlet],
  );
}
