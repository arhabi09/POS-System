import { type Promotion } from '@pos/contracts';
import type { EntityManager } from 'typeorm';
import { DomainError } from '@pos/backend-shared-kernel';
export async function promotions(db: EntityManager, outlet: string) {
  const rows = await db.query<{ id: string; rule: Omit<Promotion, 'id'> }[]>(
    `SELECT DISTINCT ON (rule->>'variant',rule->>'unit') id,rule FROM sales.promotions WHERE outlet_id=$1 ORDER BY rule->>'variant',rule->>'unit',created DESC,id DESC`,
    [outlet],
  );
  return rows.map((r) => ({ ...r.rule, id: r.id }));
}
export async function savePromotion(
  db: EntityManager,
  tid: string,
  outlet: string,
  mid: string,
  rule: Omit<Promotion, 'id'>,
) {
  const [item] = await db.query<unknown[]>(
    'SELECT 1 FROM catalog.product_units WHERE variant_id=$1 AND unit_id=$2 AND tenant_id=$3',
    [rule.variant, rule.unit, tid],
  );
  if (!item || rule.start > rule.end)
    throw new DomainError('PROMO_INVALID', 'Periksa satuan dan periode promo.');
  await db.query(
    'INSERT INTO sales.promotions(tenant_id,outlet_id,actor,rule) VALUES($1,$2,$3,$4)',
    [tid, outlet, mid, rule],
  );
  return promotions(db, outlet);
}
