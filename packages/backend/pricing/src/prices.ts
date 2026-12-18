import type { Pack, QuoteInput } from '@pos/contracts';
import type { EntityManager } from 'typeorm';

const scale = 1000000n;
function fixed(s: string) {
  const [whole = '0', frac = ''] = s.split('.');
  return BigInt(whole) * scale + BigInt(frac.padEnd(6, '0'));
}
function decimal(n: bigint, digits: number) {
  const text = n.toString().padStart(digits + 1, '0');
  const fraction = text.slice(-digits).replace(/0+$/, '');
  return text.slice(0, -digits) + (fraction ? '.' + fraction : '');
}
export function quote(pack: Pack, input: QuoteInput, date: string) {
  const quantity = fixed(input.quantity);
  const best = pack.rules
    .filter(
      (r) =>
        (!r.outlet || r.outlet === input.outlet) &&
        (r.group === 'all' || r.group === input.group) &&
        (!r.start || r.start <= date) &&
        (!r.end || r.end >= date) &&
        fixed(r.min) <= quantity,
    )
    .sort(
      (a, b) =>
        Number(!!b.outlet) - Number(!!a.outlet) ||
        Number(b.group !== 'all') - Number(a.group !== 'all') ||
        Number(fixed(b.min) - fixed(a.min)),
    )[0];
  const price = best?.price ?? pack.price;
  return {
    price,
    min: best?.min ?? '1',
    total: decimal((fixed(price) * quantity + 50000000n) / 100000000n, 4),
    baseQuantity: decimal((fixed(pack.factor) * quantity + 500000n) / scale, 6),
  };
}
export async function savePrices(
  db: EntityManager,
  tid: string,
  uid: string,
  variant: string,
  pack: Pack,
  reason: string,
) {
  await db.query(
    `WITH old AS MATERIALIZED (SELECT jsonb_build_object('price',trim_scale(price)::text,'rules',rules) value FROM pricing.product_prices WHERE variant_id=$2 AND unit_id=$3),
 changed AS (INSERT INTO pricing.product_prices AS p(tenant_id,variant_id,unit_id,price,rules) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(tenant_id,variant_id,unit_id) DO UPDATE SET price=excluded.price,rules=excluded.rules
 WHERE p.price<>excluded.price OR p.rules<>excluded.rules RETURNING price,rules)
 INSERT INTO pricing.product_price_histories(tenant_id,variant_id,unit_id,previous,current_price,changed_by,reason)
 SELECT $1,$2,$3,(SELECT value FROM old),jsonb_build_object('price',trim_scale(price)::text,'rules',rules),$6,$7 FROM changed`,
    [tid, variant, pack.unit, pack.price, JSON.stringify(pack.rules), uid, reason],
  );
}
export async function priceHistory(db: EntityManager, id: string) {
  return db.query<unknown[]>(
    `SELECT h.variant_id AS variant,h.unit_id AS unit,h.previous,h.current_price AS current,h.changed_at AS date,h.reason,m.display_name actor
 FROM pricing.product_price_histories h JOIN catalog.product_variants v ON v.id=h.variant_id
 LEFT JOIN core.tenant_memberships m ON m.user_id=h.changed_by WHERE v.product_id=$1 ORDER BY h.changed_at DESC LIMIT 100`,
    [id],
  );
}
