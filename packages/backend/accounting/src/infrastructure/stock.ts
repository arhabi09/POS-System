import type { EntityManager } from 'typeorm';
// One positive amount shared by both legs. A movement can only be posted once.
export async function postStockJournal(db: EntityManager, id: string) {
  const [posted] = await db.query<{ movement: string }[]>(
    `INSERT INTO accounting.stock_journals(tenant_id,movement,business_date,debit,credit,amount)
 SELECT tenant_id,id,business_date,
 CASE WHEN amount>0 THEN '1104' WHEN kind='sale' THEN '5101' ELSE '6101' END,
 CASE WHEN kind='opening' THEN '3101' WHEN amount<0 THEN '1104' WHEN kind='return' THEN '5101' ELSE '6101' END,abs(amount)
 FROM inventory.stock_movements m WHERE id=$1 AND amount<>0 AND NOT EXISTS(
 SELECT 1 FROM accounting.closed_periods WHERE m.business_date BETWEEN starts AND ends)
 RETURNING movement`,
    [id],
  );
  return !!posted;
}
