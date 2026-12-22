import type { EntityManager } from 'typeorm';
import { periodOpen, mapping } from './posting.js';
export async function postStockJournal(db: EntityManager, id: string) {
  const [m] = await db.query<
    {
      tenant_id: string;
      outlet_id: string;
      kind: string;
      date: string;
      amount: string;
      debit: string;
      credit: string;
    }[]
  >(
    `SELECT m.tenant_id,w.outlet_id,m.kind,m.business_date::text date,abs(amount)::text amount,
 CASE WHEN amount>0 THEN '1104' WHEN kind='sale' THEN '5101' ELSE '6101' END debit,
 CASE WHEN kind='opening' THEN '3101' WHEN amount<0 THEN '1104' WHEN kind='return' THEN '5101' ELSE '6101' END credit
 FROM inventory.stock_movements m JOIN core.warehouses w ON w.tenant_id=m.tenant_id AND w.id=m.warehouse_id WHERE m.id=$1 AND amount<>0`,
    [id],
  );
  if (!m || !(await periodOpen(db, m.tenant_id, m.date))) return false;
  const map = await mapping(db, m.outlet_id, 'stock.' + m.kind);
  await db.query(
    'INSERT INTO accounting.stock_journals(tenant_id,movement,business_date,debit,credit,amount,version) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING',
    [m.tenant_id, id, m.date, map.code(m.debit), map.code(m.credit), m.amount, map.version],
  );
  return true;
}
