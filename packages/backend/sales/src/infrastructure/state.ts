import type { SalesDay, SalesState } from '@pos/contracts';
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
 WHERE s.register_id=$1 AND o.business_date=coalesce($2::date,(SELECT (now() AT TIME ZONE timezone)::date FROM core.tenants))`,
    [ctx.register, shift?.business_date ?? null],
  );
  return {
    cashier: ctx.mid,
    shift: shift
      ? { id: shift.id, businessDate: shift.business_date, openingCash: shift.opening_cash }
      : null,
    lastReceipt: last?.seq ?? 0,
    settings: {
      ...(await settings(db, ctx.oid)),
      registerCode: code?.code ?? fallback('K', ctx.register),
    },
  };
}

export async function salesDay(db: EntityManager, oid: string, date: string): Promise<SalesDay> {
  const shifts = await db.query<SalesDay['shifts']>(
    `SELECT s.id,r.name register,s.status,m.display_name "openedBy",trim_scale(s.opening_cash)::text "openingCash",
 trim_scale(s.expected)::text expected,trim_scale(s.counted_total)::text "countedTotal",
 c.display_name cashier,s.forced_reason "forcedReason",
 (SELECT trim_scale(coalesce(sum(amount),0))::text FROM sales.refunds f WHERE f.shift_id=s.id) refunds,
 (SELECT count(*)::int FROM sales.voids v WHERE v.shift_id=s.id) voids
 FROM sales.shifts s JOIN core.registers r ON r.id=s.register_id JOIN core.tenant_memberships m ON m.id=s.opened_by
 JOIN core.tenant_memberships c ON c.id=coalesce(s.cashier,s.opened_by)
 WHERE s.outlet_id=$1 AND s.business_date=$2 ORDER BY s.opened_at`,
    [oid, date],
  );
  const orders = await db.query<SalesDay['orders']>(
    `SELECT o.id,o.receipt,m.display_name cashier,o.occurred_at::text "occurredAt",trim_scale(o.total)::text total,o.flags
 FROM sales.orders o JOIN core.tenant_memberships m ON m.id=o.cashier
 WHERE o.outlet_id=$1 AND o.business_date=$2 ORDER BY o.occurred_at`,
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
