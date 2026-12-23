import { promotions } from './promotions.js';
import type { OrderDetail, SalesDay, SalesState } from '@pos/contracts';
import type { EntityManager } from 'typeorm';

import type { SalesContext } from './context.js';

/** Kode bawaan bila pemilik belum mengatur: huruf awal dan enam karakter heksadesimal ID. */
const fallback = (prefix: string, id: string) =>
  (prefix + id.replace(/-/g, '').slice(-6)).toUpperCase();

type Settings = {
  service_rate: string;
  tax_rate: string;
  tax_included: boolean;
  max_discount: string;
  tolerance: string;
  stock_policy: 'block' | 'allow' | 'allow_with_approval';
  code: string;
};
async function settings(db: EntityManager, oid: string) {
  const [s] = await db.query<Settings[]>(
    `SELECT trim_scale(service_rate)::text service_rate,trim_scale(tax_rate)::text tax_rate,tax_included,
 trim_scale(max_discount)::text max_discount,trim_scale(tolerance)::text tolerance,stock_policy,code FROM sales.settings WHERE outlet_id=$1`,
    [oid],
  );
  return {
    serviceRate: s?.service_rate ?? '0',
    taxRate: s?.tax_rate ?? '0',
    taxIncluded: s?.tax_included ?? false,
    maxDiscount: s?.max_discount ?? '0',
    tolerance: s?.tolerance ?? '0',
    stockPolicy: s?.stock_policy ?? 'block',
    outletCode: s?.code ?? fallback('O', oid),
  };
}

export async function salesState(db: EntityManager, ctx: SalesContext): Promise<SalesState> {
  const [shift] = await db.query<{ id: string; business_date: string; opening_cash: string }[]>(
    `SELECT id,business_date::text,trim_scale(opening_cash)::text opening_cash FROM sales.shifts
 WHERE register_id=$1 AND status='open'`,
    [ctx.register],
  );
  const [code] = await db.query<{ code: string }[]>(
    'SELECT code FROM sales.register_codes WHERE register_id=$1',
    [ctx.register],
  );
  const [last] = await db.query<{ seq: number | null }[]>(
    `SELECT max(split_part(o.receipt,'-',4)::int) seq FROM sales.orders o JOIN sales.shifts s ON s.id=o.shift_id
 WHERE s.register_id=$1 AND NOT EXISTS(SELECT FROM fnb.bills b WHERE b.id=o.id) AND o.business_date=coalesce($2::date,(SELECT (now() AT TIME ZONE timezone)::date FROM core.tenants))`,
    [ctx.register, shift?.business_date ?? null],
  );
  return {
    cashier: ctx.mid,
    shift: shift
      ? { id: shift.id, businessDate: shift.business_date, openingCash: shift.opening_cash }
      : null,
    lastReceipt: last?.seq ?? 0,
    promotions: await promotions(db, ctx.oid),
    settings: {
      ...(await settings(db, ctx.oid)),
      registerCode: code?.code ?? fallback('K', ctx.register),
    },
  };
}

/**
 * Ringkasan hari itu: pendapatan bersih tanpa layanan dan pajak, HPP dari mutasi stok jual baris
 * itu, termasuk bahan racikan, dikurangi HPP yang dibalik saat retur, dan lima produk terlaris menurut nilai
 * jual kotor (tanpa dikurangi refund). Penjualan stok minus bisa ber-HPP nol, sehingga laba bersifat sementara.
 */
const recognizedItems = `WITH recognized AS (
 SELECT i.id,i.variant_id,i.quantity,i.factor,i.total,i.total-i.service-i.tax net
 FROM sales.order_items i JOIN sales.orders o ON o.id=i.order_id
 WHERE o.outlet_id=$1 AND o.business_date=$2 AND NOT EXISTS(SELECT 1 FROM sales.prepaid a WHERE a.order_id=o.id)
 UNION ALL
 SELECT d.id,i.variant_id,d.quantity,i.factor,d.released,
 coalesce((SELECT sum(j.amount) FROM accounting.event_journals j WHERE j.source=d.id AND j.kind='sales.delivery' AND j.credit='4101'),0)
 FROM sales.deliveries d JOIN sales.shifts s ON s.id=d.shift_id JOIN sales.order_items i ON i.id=d.item_id
 WHERE s.outlet_id=$1 AND s.business_date=$2)`;

async function summary(db: EntityManager, oid: string, date: string, withCost: boolean) {
  const [money] = await db.query<{ revenue: string; cost: string }[]>(
    `${recognizedItems}, sold AS (
   SELECT i.net,coalesce((SELECT sum(abs(m.amount)) FROM inventory.stock_movements m
   WHERE m.kind='sale' AND (m.id=i.id OR m.id IN (SELECT movement FROM fnb.consumption WHERE item=i.id))),0) cost FROM recognized i),
 back AS (
   SELECT ri.quantity/i.quantity share,i.total-i.service-i.tax net,coalesce(ri.cost,(SELECT abs(sm.amount) FROM inventory.stock_movements sm WHERE sm.id=ri.item_id AND sm.kind='sale')*ri.quantity/i.quantity,0) cost FROM sales.refund_items ri
   JOIN sales.refunds f ON f.id=ri.refund_id JOIN sales.orders o ON o.id=f.order_id
   JOIN sales.order_items i ON i.id=ri.item_id
   WHERE o.outlet_id=$1 AND f.business_date=$2)
 SELECT trim_scale(round(coalesce((SELECT sum(net) FROM sold),0)-coalesce((SELECT sum(share*net) FROM back),0),0))::text revenue,
 trim_scale(round(coalesce((SELECT sum(cost) FROM sold),0)-coalesce((SELECT sum(cost) FROM back),0),0))::text cost`,
    [oid, date],
  );
  const products = await db.query<SalesDay['summary']['products']>(
    `${recognizedItems} SELECT v.id variant,CASE WHEN v.name='Default' THEN p.name ELSE p.name||' · '||v.name END name,
 trim_scale(sum(i.quantity*i.factor))::text quantity,trim_scale(sum(i.total))::text total
 FROM recognized i JOIN catalog.product_variants v ON v.id=i.variant_id
 JOIN catalog.products p ON p.id=v.product_id
 GROUP BY v.id,p.name,v.name ORDER BY sum(i.total) DESC,v.id LIMIT 5`,
    [oid, date],
  );
  return {
    revenue: withCost ? (money?.revenue ?? '0') : null,
    cost: withCost ? (money?.cost ?? '0') : null,
    products,
  };
}

/** Detail satu transaksi outlet: baris dengan jumlah yang sudah direfund, pembayaran dan refund. */
export async function orderDetail(
  db: EntityManager,
  oid: string,
  id: string,
): Promise<OrderDetail | undefined> {
  const [order] = await db.query<Omit<OrderDetail, 'lines' | 'refunds'>[]>(
    `SELECT o.id,o.receipt,m.display_name cashier,r.name register,o.occurred_at::text "occurredAt",
 trim_scale(o.subtotal)::text subtotal,trim_scale(o.line_discount+o.order_discount)::text discount,
 trim_scale(o.service)::text service,trim_scale(o.tax)::text tax,trim_scale(o.total)::text total,
 coalesce(o.payload#>>'{payment,tendered}',trim_scale(o.total)::text) tendered,coalesce(o.payload#>>'{payment,change}','0') change,o.flags
 FROM sales.orders o JOIN core.tenant_memberships m ON m.id=o.cashier JOIN sales.shifts s ON s.id=o.shift_id
 JOIN core.registers r ON r.id=s.register_id WHERE o.outlet_id=$1 AND o.id=$2`,
    [oid, id],
  );
  if (!order) return undefined;
  const lines = await db.query<OrderDetail['lines']>(
    `SELECT i.id,coalesce((SELECT l->>'incidental' FROM sales.orders o CROSS JOIN LATERAL jsonb_array_elements(o.payload->'lines') l WHERE o.id=i.order_id AND l->>'id'=i.id::text LIMIT 1),CASE WHEN v.name='Default' THEN p.name ELSE p.name||' · '||v.name END) name,u.code unit,
 trim_scale(i.quantity)::text quantity,trim_scale(i.price)::text price,trim_scale(i.total)::text total,
 trim_scale(coalesce((SELECT sum(ri.quantity) FROM sales.refund_items ri WHERE ri.item_id=i.id),0))::text refunded
 FROM sales.order_items i JOIN catalog.product_variants v ON v.id=i.variant_id JOIN catalog.products p ON p.id=v.product_id
 JOIN catalog.units u ON u.id=i.unit_id WHERE i.order_id=$1 ORDER BY i.id`,
    [id],
  );
  const refunds = await db.query<OrderDetail['refunds']>(
    `SELECT id,trim_scale(amount)::text amount,reason,created::text created FROM sales.refunds WHERE order_id=$1 ORDER BY created`,
    [id],
  );
  return { ...order, lines, refunds };
}

export async function salesDay(
  db: EntityManager,
  oid: string,
  date: string,
  withCost = false,
): Promise<SalesDay> {
  const shifts = await db.query<SalesDay['shifts']>(
    `SELECT s.id,r.name register,s.status,m.display_name "openedBy",trim_scale(s.opening_cash)::text "openingCash",
 trim_scale(s.expected)::text expected,trim_scale(s.counted_total)::text "countedTotal",
 (SELECT trim_scale(coalesce(sum(amount),0))::text FROM sales.shift_settlements x WHERE x.shift_id=s.id) settled,
 c.display_name cashier,s.forced_reason "forcedReason",s.close_reason "closeReason",
 (SELECT trim_scale(coalesce(sum(amount),0))::text FROM sales.refunds f WHERE f.shift_id=s.id) refunds,
 (SELECT count(*)::int FROM sales.voids v WHERE v.shift_id=s.id) voids
 FROM sales.shifts s JOIN core.registers r ON r.id=s.register_id JOIN core.tenant_memberships m ON m.id=s.opened_by
 JOIN core.tenant_memberships c ON c.id=coalesce(s.cashier,s.opened_by)
 WHERE s.outlet_id=$1 AND s.business_date=$2 ORDER BY s.opened_at`,
    [oid, date],
  );
  const orders = await db.query<SalesDay['orders']>(
    `SELECT o.id,o.receipt,m.display_name cashier,o.occurred_at::text "occurredAt",trim_scale(coalesce(fulfilled.amount,o.total))::text total,o.flags
 FROM sales.orders o JOIN core.tenant_memberships m ON m.id=o.cashier
 LEFT JOIN sales.prepaid a ON a.order_id=o.id
 LEFT JOIN (SELECT d.order_id,sum(d.released) amount FROM sales.deliveries d JOIN sales.shifts s ON s.id=d.shift_id WHERE s.outlet_id=$1 AND s.business_date=$2 GROUP BY d.order_id) fulfilled ON fulfilled.order_id=o.id
 WHERE o.outlet_id=$1 AND ((o.business_date=$2 AND a.order_id IS NULL) OR fulfilled.amount IS NOT NULL) ORDER BY o.occurred_at`,
    [oid, date],
  );
  const registers = await db.query<{ id: string; name: string; code: string | null }[]>(
    `SELECT r.id,r.name,c.code FROM core.registers r LEFT JOIN sales.register_codes c ON c.register_id=r.id
 WHERE r.outlet_id=$1 ORDER BY r.name`,
    [oid],
  );
  const { serviceRate, taxRate, taxIncluded, maxDiscount, tolerance, stockPolicy, outletCode } =
    await settings(db, oid);
  return {
    shifts,
    orders,
    summary: await summary(db, oid, date, withCost),
    settings: {
      serviceRate,
      taxRate,
      taxIncluded,
      maxDiscount,
      tolerance,
      stockPolicy,
      outletCode,
      registers: registers.map((r) => ({
        id: r.id,
        name: r.name,
        code: r.code ?? fallback('K', r.id),
      })),
    },
  };
}

export async function saveSettings(
  db: EntityManager,
  tid: string,
  input: {
    outlet: string;
    serviceRate: string;
    taxRate: string;
    taxIncluded: boolean;
    maxDiscount: string;
    tolerance: string;
    stockPolicy: 'block' | 'allow' | 'allow_with_approval';
    outletCode: string;
    registers: { id: string; code: string }[];
  },
) {
  await db.query(
    `INSERT INTO sales.settings(tenant_id,outlet_id,code,service_rate,tax_rate,tax_included,max_discount,tolerance,stock_policy) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
 ON CONFLICT(tenant_id,outlet_id) DO UPDATE SET code=excluded.code,service_rate=excluded.service_rate,tax_rate=excluded.tax_rate,
 tax_included=excluded.tax_included,max_discount=excluded.max_discount,tolerance=excluded.tolerance,stock_policy=excluded.stock_policy`,
    [
      tid,
      input.outlet,
      input.outletCode,
      input.serviceRate,
      input.taxRate,
      input.taxIncluded,
      input.maxDiscount,
      input.tolerance,
      input.stockPolicy,
    ],
  );
  for (const r of input.registers)
    await db.query(
      `INSERT INTO sales.register_codes(tenant_id,outlet_id,register_id,code) VALUES($1,$2,$3,$4)
 ON CONFLICT(tenant_id,register_id) DO UPDATE SET code=excluded.code`,
      [tid, input.outlet, r.id, r.code],
    );
}
