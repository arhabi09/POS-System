import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Receivables1797562826000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`ALTER TABLE sales.approvals DROP CONSTRAINT approval_action;
 ALTER TABLE sales.approvals ADD CONSTRAINT approval_action CHECK(action IN ('void','refund','price','handover','stock','credit'));
 CREATE TABLE sales.receivables(tenant_id uuid,order_id uuid,customer_id uuid,amount numeric(19,4) NOT NULL CHECK(amount>0),
 due_date date,kind text NOT NULL CHECK(kind IN ('tempo','kasbon','digital')),approval uuid,
 CHECK(kind='digital' OR (customer_id IS NOT NULL AND due_date IS NOT NULL)),
 PRIMARY KEY(tenant_id,order_id),FOREIGN KEY(tenant_id,order_id) REFERENCES sales.orders,
 FOREIGN KEY(tenant_id,customer_id) REFERENCES customer.customers,FOREIGN KEY(tenant_id,approval) REFERENCES sales.approvals);
 CREATE INDEX idx_receivables_customer ON sales.receivables(tenant_id,customer_id,due_date);
 CREATE TABLE sales.cash_collections(tenant_id uuid,id uuid,actor uuid NOT NULL,outlet_id uuid NOT NULL,payload jsonb NOT NULL,PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships,FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets);
 CREATE TABLE sales.collections(tenant_id uuid,id uuid,order_id uuid,amount numeric(19,4) NOT NULL CHECK(amount<>0),
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(tenant_id,id,order_id),
 FOREIGN KEY(tenant_id,order_id) REFERENCES sales.receivables);
 CREATE INDEX idx_collections_order ON sales.collections(tenant_id,order_id);`);
    for (const table of ['receivables', 'collections', 'cash_collections'])
      await r.query('SELECT shared_kernel.enable_tenant_rls($1::regclass)', ['sales.' + table]);
    await r.query(
      'REVOKE UPDATE,DELETE ON sales.receivables,sales.collections,sales.cash_collections FROM pos_app',
    );
  }
  async down(r: QueryRunner) {
    await r.query(`DROP TABLE sales.cash_collections,sales.collections,sales.receivables;
 ALTER TABLE sales.approvals DROP CONSTRAINT approval_action;
 ALTER TABLE sales.approvals ADD CONSTRAINT approval_action CHECK(action IN ('void','refund','price','handover','stock'))`);
  }
}
