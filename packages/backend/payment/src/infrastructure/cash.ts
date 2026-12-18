import type { EntityManager } from 'typeorm';

export type CashPayment = {
  id: string;
  order: string;
  amount: string;
  tendered: string;
  change: string;
  businessDate: string;
};
export async function recordCashPayment(db: EntityManager, tid: string, p: CashPayment) {
  await db.query(
    `INSERT INTO payment.payments(tenant_id,id,order_id,method,amount,tendered,change,business_date)
 VALUES($1,$2,$3,'cash',$4,$5,$6,$7)`,
    [tid, p.id, p.order, p.amount, p.tendered, p.change, p.businessDate],
  );
}
