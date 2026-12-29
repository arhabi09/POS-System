import type { EntityManager } from 'typeorm';
import { createHash } from 'node:crypto';
import {
  suggested,
  cost,
  ensure,
  fixed,
  scale,
  decimal,
  round,
  type Document,
} from '../domain/purchase.js';
export type Actor = {
  tid: string;
  mid: string;
  oid: string;
  owner: boolean;
  permissions: string[];
};
export function scoped(db: EntityManager, a: Actor) {
  return <T = Record<string, unknown>>(sql: string, ...params: unknown[]) =>
    db.query<T[]>(sql, [a.tid, a.oid, ...params]);
}
export const items = `SELECT i.*,o.supplier,o.business_date::text date,o.command->>'number' number,o.command->'lines'->i.position original,
trim_scale(i.quantity-coalesce(m.qty,0))::text remaining,coalesce(m.amount,0)::text matched,
coalesce(m.final,0)::text final,trim_scale(coalesce(t.qty,0))::text returned,trim_scale(coalesce(t.damaged,0))::text bad_returned,coalesce(t.amount,0)::text refunded
FROM purchasing.items i JOIN purchasing.operations o ON o.tenant_id=i.tenant_id AND o.id=i.source
LEFT JOIN LATERAL (SELECT sum(quantity) qty,sum(CASE WHEN i.side='receipt' THEN temporary ELSE final END) amount,sum(final) final FROM purchasing.matches WHERE tenant_id=i.tenant_id AND (receipt=i.id OR invoice=i.id)) m ON true
LEFT JOIN LATERAL (SELECT sum(quantity) qty,sum(quantity) FILTER(WHERE damaged) damaged,sum(amount) amount FROM purchasing.returns WHERE tenant_id=i.tenant_id AND receipt=i.id) t ON true
WHERE i.tenant_id=$1 AND o.outlet_id=$2`;
export type Item = {
  id: string;
  source: string;
  side: string;
  variant: string;
  location: 'store' | 'warehouse';
  quantity: string;
  amount: string;
  damaged: string;
  remaining: string;
  matched: string;
  final: string;
  returned: string;
  bad_returned: string;
  refunded: string;
  number: string;
};
export const invoices = `SELECT i.*,o.business_date::text date, i.due::text deadline, (now() AT TIME ZONE t.timezone)::date-i.due late,
(i.amount-coalesce((SELECT sum(amount) FROM purchasing.funds WHERE tenant_id=i.tenant_id AND invoice=i.id),0))::text balance
FROM purchasing.invoices i JOIN purchasing.operations o USING(tenant_id,id) JOIN core.tenants t ON t.id=i.tenant_id
WHERE i.tenant_id=$1 AND o.outlet_id=$2`;
export const funds = `SELECT o.supplier,f.kind,sum(f.amount)::text balance FROM purchasing.funds f JOIN purchasing.operations o ON o.tenant_id=f.tenant_id AND o.id=f.source WHERE f.tenant_id=$1 AND o.outlet_id=$2 AND f.invoice IS NULL GROUP BY o.supplier,f.kind`;
export const prices = `SELECT i.source,o.supplier,i.variant,o.created,o.command->>'number' number,sum(i.fee)::text fee,sum(i.amount)::text amount,trim_scale(sum(i.quantity))::text quantity,trim_scale(round(sum(i.amount)/sum(i.quantity),6))::text effective
FROM purchasing.items i JOIN purchasing.operations o ON o.tenant_id=i.tenant_id AND o.id=i.source
WHERE i.tenant_id=$1 AND o.outlet_id=$2 AND i.side='invoice' GROUP BY i.source,o.supplier,i.variant,o.created,o.command ORDER BY o.created DESC`;
export const replacements = `SELECT r.*,o.command->>'shipment' shipment,o.supplier,o.command->>'outcome' outcome,o.command->>'reason' reason,x.id received
FROM purchasing.returns r JOIN purchasing.operations o USING(tenant_id,id)
LEFT JOIN purchasing.replacements x ON x.tenant_id=r.tenant_id AND x.source=r.id WHERE r.tenant_id=$1 AND o.outlet_id=$2`;
export const catalog = `SELECT v.id variant,v.sku,p.name||CASE WHEN v.name='Default' THEN '' ELSE ' · '||v.name END name,b.code base,u.unit_id unit,c.code,trim_scale(u.factor)::text factor,
 trim_scale(coalesce(s.available,0))::text available,trim_scale(coalesce(s.minimum,0))::text minimum,trim_scale(coalesce(s.target,0))::text target
 FROM catalog.product_variants v JOIN catalog.products p ON p.tenant_id=v.tenant_id AND p.id=v.product_id
 JOIN catalog.product_units u ON u.tenant_id=v.tenant_id AND u.variant_id=v.id JOIN catalog.units c ON c.tenant_id=u.tenant_id AND c.id=u.unit_id JOIN catalog.units b ON b.tenant_id=v.tenant_id AND b.id=v.base_unit_id
 LEFT JOIN LATERAL (SELECT sum(physical-reserved-damaged)+coalesce(max(a.transit),0) available,sum(minimum) minimum,sum(target) target FROM inventory.inventory_balances i JOIN core.warehouses w ON w.tenant_id=i.tenant_id AND w.id=i.warehouse_id JOIN inventory.stock_assets a ON a.tenant_id=i.tenant_id AND a.warehouse_id=i.warehouse_id AND a.variant_id=i.variant_id WHERE i.tenant_id=$1 AND w.outlet_id=$2 AND i.variant_id=v.id) s ON true
 WHERE v.tenant_id=$1 AND p.is_active AND v.is_active AND u.is_active AND p.is_stock_tracked AND p.is_purchasable ORDER BY p.name,v.id,u.factor`;
export async function policy(db: EntityManager, a: Actor) {
  const [row] = await scoped(
    db,
    a,
  )<{ rise: number; threshold: string }>(
    "SELECT (command->>'rise')::int rise,command->>'threshold' threshold FROM purchasing.operations WHERE tenant_id=$1 AND outlet_id=$2 AND command->>'type'='policy' ORDER BY created DESC LIMIT 1",
  );
  return row ?? { rise: 10, threshold: '0' };
}
export async function preview(db: EntityManager, a: Actor, d: Document) {
  const q = scoped(db, a);
  const options = await q<{ variant: string; unit: string; factor: string }>(catalog);
  const result = cost(
    d,
    d.lines.map((l) => {
      const unit = options.find((u) => u.variant === l.variant && u.unit === l.unit);
      ensure(unit, 'Produk atau satuan tidak tersedia untuk dibeli.');
      return unit.factor;
    }),
  );
  const rules = await policy(db, a);
  const history = await q<{ variant: string; effective: string; amount: string; quantity: string }>(
    `SELECT * FROM (${prices}) p WHERE supplier=$3 AND amount::numeric>0 ORDER BY created DESC`,
    d.supplier,
  );
  const comparison = [...new Set(result.lines.map((l) => l.variant))].map((variant) => {
    const group = result.lines.filter((l) => l.variant === variant);
    const old = history.find((l) => l.variant === variant);
    const amount = group.reduce((s, x) => s + BigInt(x.amount), 0n);
    const quantity = group.reduce((s, x) => s + fixed(x.quantity), 0n);
    return {
      variant,
      previous: old?.effective ?? null,
      effective: decimal(round(amount * scale * scale, quantity)),
      warning:
        !!old &&
        amount * fixed(old.quantity) * 100n >
          BigInt(old.amount) * quantity * BigInt(100 + rules.rise),
    };
  });
  const approval = BigInt(rules.threshold) > 0n && BigInt(result.total) >= BigInt(rules.threshold);
  const ack = createHash('sha256')
    .update(JSON.stringify([result, comparison, rules, d.supplier]))
    .digest('hex');
  return { ...result, comparison, approval, ack, rules };
}
export async function dashboard(db: EntityManager, a: Actor) {
  const q = scoped(db, a);
  const suppliers = await db.query<{ profile: unknown }[]>(
    'SELECT profile FROM purchasing.suppliers WHERE tenant_id=$1 ORDER BY code',
    [a.tid],
  );
  const stock = await q<{ variant: string; target: string; minimum: string; available: string }>(
    catalog,
  );
  const rows = await q<Item>(items + ' ORDER BY o.created DESC,i.position');
  const outstanding = await q<{
    variant: string | null;
    expected: string;
    received: string | null;
  }>(replacements);
  const incoming = new Map<string, bigint>();
  for (const row of rows)
    if (row.side === 'invoice')
      incoming.set(row.variant, (incoming.get(row.variant) ?? 0n) + fixed(row.remaining));
  for (const row of outstanding)
    if (row.variant && !row.received)
      incoming.set(row.variant, (incoming.get(row.variant) ?? 0n) + fixed(row.expected));
  return {
    suppliers: suppliers.map((r) => r.profile),
    rules: await policy(db, a),
    catalog: stock.map((row) => {
      const supply = decimal(incoming.get(row.variant) ?? 0n);
      return {
        ...row,
        incoming: supply,
        suggestion:
          fixed(row.available) <= fixed(row.minimum)
            ? suggested(row.target, row.available, supply)
            : '0',
      };
    }),
    invoices: await q(invoices + ' ORDER BY i.due'),
    items: rows,
    funds: await q(funds),
    prices: await q(prices),
    returns: outstanding,
    matches: await q(
      'SELECT m.* FROM purchasing.matches m JOIN purchasing.operations o ON o.tenant_id=m.tenant_id AND o.id=m.source WHERE m.tenant_id=$1 AND o.outlet_id=$2',
    ),
    history: await q(
      `SELECT o.id,o.journal_id,o.created,o.business_date::text date,o.command,m.display_name actor FROM purchasing.operations o JOIN core.tenant_memberships m ON m.tenant_id=o.tenant_id AND m.id=o.actor WHERE o.tenant_id=$1 AND o.outlet_id=$2 ORDER BY o.created DESC`,
    ),
  };
}
/** Data formulir barang masuk di kasir: tanpa saldo utang, riwayat dan kontak pemasok. */
export async function receiving(db: EntityManager, a: Actor) {
  const q = scoped(db, a);
  const suppliers = await db.query<{ id: string; name: string; terms: number }[]>(
    `SELECT id,profile->>'name' name,(profile->>'terms')::int terms FROM purchasing.suppliers
 WHERE tenant_id=$1 AND (profile->>'active')::boolean ORDER BY profile->>'name'`,
    [a.tid],
  );
  const units = await q<{
    variant: string;
    sku: string;
    name: string;
    base: string;
    unit: string;
    code: string;
    factor: string;
  }>(catalog);
  const barcodes = await db.query<{ variant: string; unit: string; code: string }[]>(
    'SELECT variant_id variant,unit_id unit,code FROM catalog.product_barcodes WHERE tenant_id=$1',
    [a.tid],
  );
  const codes = new Map<string, string[]>();
  for (const b of barcodes) {
    const key = b.variant + b.unit;
    codes.set(key, [...(codes.get(key) ?? []), b.code]);
  }
  const waiting = await q<Item & { supplier: string; position: number }>(
    `SELECT * FROM (${items}) x WHERE side='invoice' AND remaining::numeric>0 ORDER BY date,number,position`,
  );
  const recent = await q(
    `SELECT o.id,o.command->>'number' number,o.business_date::text date,s.profile->>'name' supplier,m.display_name actor,
 (SELECT coalesce(sum(amount),0)::text FROM purchasing.items i WHERE i.tenant_id=o.tenant_id AND i.source=o.id AND i.side='receipt') total
 FROM purchasing.operations o JOIN purchasing.suppliers s ON s.tenant_id=o.tenant_id AND s.id=o.supplier
 JOIN core.tenant_memberships m ON m.tenant_id=o.tenant_id AND m.id=o.actor
 WHERE o.tenant_id=$1 AND o.outlet_id=$2 AND o.command->>'type' IN ('direct','receipt') ORDER BY o.created DESC LIMIT 20`,
  );
  return {
    suppliers,
    units: units.map(({ variant, sku, name, base, unit, code, factor }) => ({
      variant,
      sku,
      name,
      base,
      unit,
      code,
      factor,
      barcodes: codes.get(variant + unit) ?? [],
    })),
    waiting: waiting.map(({ id, supplier, variant, number, position, remaining }) => ({
      id,
      supplier,
      variant,
      number,
      position,
      remaining,
    })),
    recent,
  };
}
