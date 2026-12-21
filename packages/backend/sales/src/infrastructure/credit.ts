import { DomainError } from '@pos/backend-shared-kernel';
import type { EntityManager } from 'typeorm';
const outstanding = `r.amount-coalesce((SELECT sum(c.amount) FROM sales.collections c WHERE c.tenant_id=r.tenant_id AND c.order_id=r.order_id),0)`;
export async function debt(db: EntityManager, tid: string, customer: string) {
  const [row] = await db.query<{ balance: string }[]>(
    `SELECT trim_scale(coalesce(sum(${outstanding}),0))::text balance FROM sales.receivables r WHERE r.tenant_id=$1 AND r.customer_id=$2`,
    [tid, customer],
  );
  return row?.balance ?? '0';
}
export async function invoices(db: EntityManager, tid: string, outlet: string) {
  return db.query<
    {
      order: string;
      customer: string | null;
      remaining: string;
      dueDate: string | null;
      receipt: string;
      kind: string;
    }[]
  >(
    `SELECT r.order_id "order",r.customer_id customer,trim_scale(${outstanding})::text remaining,r.due_date::text "dueDate",o.receipt,r.kind FROM sales.receivables r JOIN sales.orders o ON o.tenant_id=r.tenant_id AND o.id=r.order_id WHERE r.tenant_id=$1 AND o.outlet_id=$2 AND ${outstanding}>0 ORDER BY r.due_date,o.occurred_at,r.order_id`,
    [tid, outlet],
  );
}
export async function lockInvoice(db: EntityManager, tid: string, outlet: string, order: string) {
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,4))', [tid + order]);
  const [row] = await db.query<
    { remaining: string; customer: string | null; businessDate: string }[]
  >(
    `SELECT trim_scale(${outstanding})::text remaining,r.customer_id customer,o.business_date::text "businessDate" FROM sales.receivables r JOIN sales.orders o ON o.tenant_id=r.tenant_id AND o.id=r.order_id WHERE r.tenant_id=$1 AND o.outlet_id=$2 AND r.order_id=$3`,
    [tid, outlet, order],
  );
  if (!row) throw new DomainError('INVOICE_NOT_FOUND', 'Tagihan tidak ditemukan.');
  return row;
}
export async function collect(
  db: EntityManager,
  tid: string,
  outlet: string,
  id: string,
  order: string,
  amount: string,
) {
  await lockInvoice(db, tid, outlet, order);
  const rows = await db.query<unknown[]>(
    `INSERT INTO sales.collections(tenant_id,id,order_id,amount) SELECT $1,$2,$3,$4::numeric FROM sales.receivables r WHERE r.tenant_id=$1 AND r.order_id=$3 AND (${outstanding})-$4::numeric BETWEEN 0 AND r.amount RETURNING id`,
    [tid, id, order, amount],
  );
  if (!rows.length) throw new DomainError('INVALID_COLLECTION', 'Alokasi melebihi saldo tagihan.');
}

export async function customerBalances(db: EntityManager, tid: string) {
  const rows = await db.query<{ customer: string; balance: string }[]>(
    `SELECT r.customer_id customer,trim_scale(sum(${outstanding}))::text balance FROM sales.receivables r WHERE r.tenant_id=$1 AND r.customer_id IS NOT NULL GROUP BY r.customer_id`,
    [tid],
  );
  return new Map(rows.map((r) => [r.customer, r.balance]));
}
