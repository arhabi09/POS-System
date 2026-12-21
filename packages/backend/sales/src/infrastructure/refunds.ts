import { AuthorizationError, DomainError } from '@pos/backend-shared-kernel';
import type { ReceiptLookup, RefundRequest, SyncEvent } from '@pos/contracts';
import type { EntityManager } from 'typeorm';

import { useApproval } from './approvals.js';
import type { SalesContext, SalesHooks } from './events.js';

export type RefundHooks = Pick<SalesHooks, 'journal' | 'drawer'> & {
  /** HPP asli per satuan dasar dari mutasi jual baris itu. */
  saleCost(item: string): Promise<string>;
  returnStock(
    lines: { variant: string; quantity: string; cost: string; damaged: boolean }[],
    reason: string,
    businessDate: string,
  ): Promise<void>;
};
const fail = (code: string, message: string): never => {
  throw new DomainError(code, message);
};
const rupiah = (n: number) => Math.round(n);

export async function receiptLookup(
  db: EntityManager,
  receipt: string,
  oid: string,
): Promise<ReceiptLookup> {
  // Refund hanya di outlet asal agar stok dan laci yang dikoreksi tepat.
  const [order] = await db.query<{ id: string; total: string }[]>(
    'SELECT id,trim_scale(total)::text total FROM sales.orders WHERE receipt=$1 AND outlet_id=$2',
    [receipt, oid],
  );
  if (!order) return fail('SALES_RECEIPT_NOT_FOUND', 'Struk tidak ditemukan.');
  const items = await db.query<ReceiptLookup['items']>(
    `SELECT i.id,coalesce((SELECT l->>'incidental' FROM sales.orders o CROSS JOIN LATERAL jsonb_array_elements(o.payload->'lines') l WHERE o.id=i.order_id AND l->>'id'=i.id::text LIMIT 1),p.name||CASE WHEN v.name='Default' THEN '' ELSE ' · '||v.name END) name,u.code unit,
 trim_scale(i.quantity)::text quantity,trim_scale(coalesce((SELECT sum(quantity) FROM sales.refund_items r WHERE r.item_id=i.id),0))::text refunded,
 trim_scale(i.total)::text total
 FROM sales.order_items i JOIN catalog.product_variants v ON v.id=i.variant_id JOIN catalog.products p ON p.id=v.product_id
 JOIN catalog.units u ON u.id=i.unit_id WHERE i.order_id=$1 ORDER BY i.id`,
    [order.id],
  );
  return { id: order.id, receipt, total: order.total, items };
}

/**
 * Refund tunai online. Nominal per baris sebanding jumlah; refund terakhir sebuah baris
 * mengambil sisa agar kumulatif tidak melebihi total baris.
 */
export async function refundSale(
  db: EntityManager,
  ctx: SalesContext,
  input: RefundRequest,
  hooks: RefundHooks,
) {
  if (!ctx.permissions.includes('sales.create'))
    throw new AuthorizationError('SALES_ACCESS_DENIED', 'Tidak memiliki akses untuk tindakan ini.');
  if (new Set(input.lines.map((l) => l.item)).size !== input.lines.length)
    fail('SALES_REFUND_INVALID', 'Setiap baris hanya boleh muncul sekali.');
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,4))', [ctx.tid + input.order]);
  const [shift] = await db.query<{ id: string; business_date: string }[]>(
    "SELECT id,business_date::text FROM sales.shifts WHERE register_id=$1 AND status='open'",
    [ctx.register],
  );
  if (!shift) return fail('SALES_SHIFT_REQUIRED', 'Buka shift sebelum refund.');
  const [order] = await db.query<{ receipt: string }[]>(
    'SELECT receipt FROM sales.orders WHERE id=$1 AND outlet_id=$2 AND NOT EXISTS(SELECT 1 FROM sales.prepaid WHERE order_id=$1) AND NOT EXISTS(SELECT 1 FROM sales.receivables WHERE order_id=$1)',
    [input.order, ctx.oid],
  );
  if (!order) return fail('SALES_RECEIPT_NOT_FOUND', 'Struk tidak ditemukan.');
  let amount = 0,
    service = 0,
    tax = 0;
  const rows: { item: string; quantity: string; condition: string; amount: number }[] = [];
  const stock: { variant: string; quantity: string; cost: string; damaged: boolean }[] = [];
  for (const l of input.lines) {
    const [i] = await db.query<
      {
        incidental: boolean;
        variant: string;
        factor: string;
        quantity: string;
        total: string;
        service: string;
        tax: string;
        done: string;
        paid: string;
      }[]
    >(
      `SELECT EXISTS(SELECT 1 FROM sales.orders o CROSS JOIN LATERAL jsonb_array_elements(o.payload->'lines') l WHERE o.id=i.order_id AND l->>'id'=i.id::text AND l ? 'incidental') incidental,variant_id variant,factor::text,quantity::text,total::text,service::text,tax::text,
 coalesce((SELECT sum(quantity) FROM sales.refund_items r WHERE r.item_id=i.id),0)::text done,
 coalesce((SELECT sum(amount) FROM sales.refund_items r WHERE r.item_id=i.id),0)::text paid
 FROM sales.order_items i WHERE i.id=$1 AND i.order_id=$2`,
      [l.item, input.order],
    );
    if (!i) return fail('SALES_REFUND_INVALID', 'Baris tidak ada di struk ini.');
    const left = Number(i.quantity) - Number(i.done);
    const q = Number(l.quantity);
    if (q > left + 1e-9) fail('SALES_REFUND_EXCEEDS', 'Jumlah refund melebihi sisa yang terjual.');
    const last = Math.abs(q - left) < 1e-9;
    const ratio = q / Number(i.quantity);
    const lineAmount = last ? Number(i.total) - Number(i.paid) : rupiah(Number(i.total) * ratio);
    amount += lineAmount;
    service += rupiah(Number(i.service) * ratio);
    tax += rupiah(Number(i.tax) * ratio);
    rows.push({ item: l.item, quantity: l.quantity, condition: l.condition, amount: lineAmount });
    if (!i.incidental)
      stock.push({
        variant: i.variant,
        quantity: String(q * Number(i.factor)),
        cost: await hooks.saleCost(l.item),
        damaged: l.condition === 'damaged',
      });
  }
  const approval = await useApproval(db, ctx, input.approval, 'refund', input.order);
  if (Number(approval.amount) < amount)
    fail('SALES_APPROVAL_INVALID', 'Nominal refund melebihi persetujuan.');
  const [refund] = await db.query<{ id: string }[]>(
    `INSERT INTO sales.refunds(tenant_id,order_id,shift_id,cashier,approval,amount,reason,business_date)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [
      ctx.tid,
      input.order,
      shift.id,
      ctx.mid,
      input.approval,
      amount,
      input.reason,
      shift.business_date,
    ],
  );
  if (!refund) return fail('SALES_REFUND_INVALID', 'Refund gagal disimpan.');
  for (const r of rows)
    await db.query(
      'INSERT INTO sales.refund_items(tenant_id,refund_id,item_id,quantity,condition,amount) VALUES($1,$2,$3,$4,$5,$6)',
      [ctx.tid, refund.id, r.item, r.quantity, r.condition, r.amount],
    );
  if (stock.length) await hooks.returnStock(stock, order.receipt, shift.business_date);
  await hooks.drawer({
    id: refund.id,
    shift: shift.id,
    kind: 'refund',
    amount: String(amount),
    reason: order.receipt,
    businessDate: shift.business_date,
  });
  const posted = await hooks.journal(refund.id, shift.business_date, 'sales.refund', [
    { debit: '4101', credit: '1101', amount: String(amount - service - tax) },
    { debit: '4102', credit: '1101', amount: String(service) },
    { debit: '2102', credit: '1101', amount: String(tax) },
  ]);
  if (!posted) fail('SALES_PERIOD_CLOSED', 'Periode akuntansi sudah ditutup.');
  return { refund: refund.id, amount: String(amount) };
}

type Voided = Extract<SyncEvent, { type: 'sales.cart.voided' }>;
/** Keranjang belum dibayar dibatalkan dengan persetujuan; tidak ada stok atau jurnal. */
export async function voidCart(db: EntityManager, ctx: SalesContext, e: Voided) {
  if (!ctx.permissions.includes('sales.create'))
    throw new AuthorizationError('SALES_ACCESS_DENIED', 'Tidak memiliki akses untuk tindakan ini.');
  const p = e.payload;
  const [shift] = await db.query<unknown[]>(
    "SELECT 1 FROM sales.shifts WHERE id=$1 AND register_id=$2 AND status='open'",
    [p.shift, ctx.register],
  );
  if (!shift) fail('SALES_SHIFT_CLOSED', 'Shift tidak terbuka.');
  await useApproval(db, ctx, p.approval, 'void', p.id);
  await db.query(
    'INSERT INTO sales.voids(tenant_id,id,shift_id,cashier,approval,total,reason,payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [ctx.tid, p.id, p.shift, ctx.mid, p.approval, p.total, p.reason, JSON.stringify(p)],
  );
}
