import type { EntityManager } from 'typeorm';
import type { Inventory, StockItem, Place } from '@pos/contracts';
import { available, decimal, fixed, opposite, suggestion } from '../domain/stock.js';
import { allow, type Operator } from './mutate.js';

type Row = {
  physical: string;
  reserved: string;
  damaged: string;
  minimum: string;
  target: string;
  rack: string;
  bin: string;
};
type Raw = {
  variant: string;
  name: string;
  sku: string;
  unit: string;
  category: string;
  store: Row | null;
  warehouse: Row | null;
  transit: string;
  amount: string;
};
function unpack(row: Row | null) {
  return {
    physical: fixed(row?.physical ?? '0'),
    reserved: fixed(row?.reserved ?? '0'),
    damaged: fixed(row?.damaged ?? '0'),
  };
}
export async function inventory(
  db: EntityManager,
  actor: Operator,
  variant?: string,
): Promise<Inventory> {
  allow(actor, 'inventory.read');
  const costs = actor.permissions.includes('products.view_cost');
  // A single statement keeps transit, reservations and pending documents on the same snapshot.
  const [snapshot] = await db.query<{ rows: Raw[] | null; docs: Inventory['documents'] | null }[]>(
    `
 WITH w AS (SELECT id FROM core.warehouses WHERE outlet_id=$1),
 balances AS (SELECT variant_id,location,jsonb_build_object('physical',physical::text,'reserved',reserved::text,'damaged',damaged::text,'minimum',minimum::text,'target',target::text,'rack',rack,'bin',bin) data FROM inventory.inventory_balances WHERE warehouse_id=(SELECT id FROM w) AND ($2::uuid IS NULL OR variant_id=$2))
 SELECT (SELECT jsonb_agg(x ORDER BY x.name,x.sku) FROM (
 SELECT v.id variant,v.sku,p.name||CASE WHEN v.name='Default' THEN '' ELSE ' · '||v.name END AS name,u.code AS unit,coalesce(c.name,'') category,
 s.data store,g.data warehouse,coalesce(a.transit,0)::text transit,coalesce(a.amount,0)::text amount
 FROM catalog.product_variants v JOIN catalog.products p ON v.product_id=p.id
 JOIN catalog.units u ON u.id=v.base_unit_id LEFT JOIN catalog.categories c ON p.category_id=c.id
 LEFT JOIN inventory.stock_assets a ON a.variant_id=v.id AND a.warehouse_id=(SELECT id FROM w)
 LEFT JOIN balances s ON s.variant_id=v.id AND s.location='store' LEFT JOIN balances g ON g.variant_id=v.id AND g.location='warehouse'
 WHERE p.is_stock_tracked AND ((p.is_active AND v.is_active) OR a.variant_id IS NOT NULL) AND ($2::uuid IS NULL OR v.id=$2)) x) AS rows,
 (SELECT jsonb_agg(jsonb_build_object('id',d.id,'variant',d.variant_id,'location',d.location,'kind',d.kind,'status',d.status,'quantity',trim_scale(quantity)::text,
 'remaining',trim_scale(remaining)::text,'expected',trim_scale(expected)::text,'difference',trim_scale(difference)::text,'actor',m.display_name,'mid',m.id,'reason',reason,'batch',batch,'created',d.created) ORDER BY d.created)
 FROM inventory.stock_documents d JOIN core.tenant_memberships m ON m.id=d.actor
 WHERE d.warehouse_id=(SELECT id FROM w) AND d.status IN ('pending','sent') AND ($2::uuid IS NULL OR d.variant_id=$2)) AS docs`,
    [actor.oid, variant ?? null],
  );
  const docs = snapshot?.docs ?? [];
  const incoming = new Map<string, bigint>();
  for (const doc of docs)
    if (doc.kind === 'request') {
      const key = doc.variant + opposite(doc.location);
      incoming.set(key, (incoming.get(key) ?? 0n) + fixed(doc.remaining));
    }
  const items = (snapshot?.rows ?? []).map((r): StockItem => {
    const location = (place: Place) => {
      const row = r[place],
        b = unpack(row);
      const min = fixed(row?.minimum ?? '0'),
        target = fixed(row?.target ?? '0'),
        pending = incoming.get(r.variant + place) ?? 0n;
      return {
        physical: decimal(b.physical),
        damaged: decimal(b.damaged),
        reserved: decimal(b.reserved),
        available: decimal(available(b)),
        minimum: decimal(min),
        target: decimal(target),
        rack: row?.rack ?? '',
        bin: row?.bin ?? '',
        incoming: decimal(pending),
        ...suggestion(b, min, target, pending, unpack(r[opposite(place)])),
      };
    };
    const total = unpack(r.store).physical + unpack(r.warehouse).physical + fixed(r.transit);
    const amount = fixed(r.amount);
    return {
      name: r.name,
      category: r.category,
      variant: r.variant,
      unit: r.unit,
      sku: r.sku,
      store: location('store'),
      warehouse: location('warehouse'),
      total: decimal(total),
      transit: decimal(fixed(r.transit)),
      ...(costs
        ? {
            value: decimal(amount),
            average: decimal(total ? (amount * 1000000n + total / 2n) / total : 0n),
          }
        : {}),
    };
  });
  return {
    items,
    documents: docs.filter(
      (d) =>
        d.kind !== 'count' ||
        actor.permissions.includes('inventory.approve') ||
        actor.permissions.includes('inventory.adjust'),
    ),
  };
}
export async function stockCard(db: EntityManager, actor: Operator, variant: string) {
  allow(actor, 'inventory.read');
  return db.query<unknown[]>(
    `SELECT s.id,s.reference,s.created,s.kind,s.location,m.display_name actor,s.reason,
 trim_scale(s.before_qty)::text AS "before", trim_scale(s.delta)::text delta,trim_scale(s.before_qty+s.delta)::text AS "after",
 trim_scale(s.reserved)::text reserved,trim_scale(s.damaged)::text damaged,trim_scale(s.transit)::text transit
 ${actor.permissions.includes('products.view_cost') ? ',trim_scale(s.amount)::text AS value,trim_scale(s.correction)::text correction,coalesce(j.movement, (SELECT o.journal_id FROM purchasing.movement_links l JOIN purchasing.operations o ON o.tenant_id=l.tenant_id AND o.id=l.operation JOIN accounting.event_journals e ON e.tenant_id=o.tenant_id AND e.source=o.journal_id AND e.line=1 WHERE l.tenant_id=s.tenant_id AND l.movement=s.id)) AS journal' : ''}
 FROM inventory.valued_movements s JOIN core.warehouses w ON w.id=s.warehouse_id
 JOIN core.tenant_memberships m ON m.id=s.actor LEFT JOIN accounting.stock_journals j ON s.id=j.movement
 WHERE w.outlet_id=$1 AND s.variant_id=$2 ORDER BY s.created DESC`,
    [actor.oid, variant],
  );
}
