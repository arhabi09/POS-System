import type { Pack } from '@pos/contracts';
import type { EntityManager } from 'typeorm';

/** Dipakai bersama perangkat dan server agar harga grosir sama. */
export { quote } from '@pos/business-logic';
export async function savePrices(
  db: EntityManager,
  tid: string,
  actor: string | { member: string },
  variant: string,
  pack: Pack,
  reason: string,
) {
  await db.query(
    `WITH old AS MATERIALIZED (SELECT jsonb_build_object('price',trim_scale(price)::text,'rules',rules) value FROM pricing.product_prices WHERE variant_id=$2 AND unit_id=$3),
 changed AS (INSERT INTO pricing.product_prices AS p(tenant_id,variant_id,unit_id,price,rules) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(tenant_id,variant_id,unit_id) DO UPDATE SET price=excluded.price,rules=excluded.rules
 WHERE p.price<>excluded.price OR p.rules<>excluded.rules RETURNING price,rules)
 INSERT INTO pricing.product_price_histories(tenant_id,variant_id,unit_id,previous,current_price,changed_by,reason,changed_member)
 SELECT $1,$2,$3,(SELECT value FROM old),jsonb_build_object('price',trim_scale(price)::text,'rules',rules),$6,$7,$8 FROM changed`,
    [
      tid,
      variant,
      pack.unit,
      pack.price,
      JSON.stringify(pack.rules),
      typeof actor === 'string' ? actor : null,
      reason,
      typeof actor === 'string' ? null : actor.member,
    ],
  );
}
export async function priceHistory(db: EntityManager, id: string) {
  return db.query<unknown[]>(
    `SELECT h.variant_id AS variant,h.unit_id AS unit,h.previous,h.current_price AS current,h.changed_at AS date,h.reason,m.display_name actor
 FROM pricing.product_price_histories h JOIN catalog.product_variants v ON v.id=h.variant_id
 LEFT JOIN core.tenant_memberships m ON m.tenant_id=h.tenant_id AND (m.user_id=h.changed_by OR m.id=h.changed_member) WHERE v.product_id=$1 ORDER BY h.changed_at DESC LIMIT 100`,
    [id],
  );
}
