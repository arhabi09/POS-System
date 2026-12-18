import type { MigrationInterface, QueryRunner } from 'typeorm';
const tables = ['approvals', 'voids', 'refunds', 'refund_items', 'handovers'];
export class SalesB1797562819000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 ALTER TABLE sales.settings ADD COLUMN tolerance numeric(19,4) NOT NULL DEFAULT 0 CHECK(tolerance>=0);
 ALTER TABLE sales.shifts ADD COLUMN cashier uuid,ADD COLUMN forced_reason text;
 CREATE TABLE sales.approvals(tenant_id uuid,id uuid DEFAULT uuidv7(),action text NOT NULL CHECK(action IN ('void','refund','price','handover')),
 reference uuid NOT NULL,amount numeric(19,4) NOT NULL,requested_by uuid NOT NULL,approved_by uuid NOT NULL,device_id uuid NOT NULL,
 created timestamptz NOT NULL DEFAULT clock_timestamp(),used_at timestamptz,PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,requested_by) REFERENCES core.tenant_memberships,FOREIGN KEY(tenant_id,approved_by) REFERENCES core.tenant_memberships);
 CREATE TABLE sales.voids(tenant_id uuid,id uuid,shift_id uuid NOT NULL,cashier uuid NOT NULL,approval uuid NOT NULL,total numeric(19,4) NOT NULL,
 reason text NOT NULL,payload jsonb NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,shift_id) REFERENCES sales.shifts,FOREIGN KEY(tenant_id,approval) REFERENCES sales.approvals);
 CREATE TABLE sales.refunds(tenant_id uuid,id uuid DEFAULT uuidv7(),order_id uuid NOT NULL,shift_id uuid NOT NULL,cashier uuid NOT NULL,
 approval uuid NOT NULL UNIQUE,amount numeric(19,4) NOT NULL CHECK(amount>=0),reason text NOT NULL,business_date date NOT NULL,
 created timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,order_id) REFERENCES sales.orders,
 FOREIGN KEY(tenant_id,shift_id) REFERENCES sales.shifts,FOREIGN KEY(tenant_id,approval) REFERENCES sales.approvals);
 CREATE TABLE sales.refund_items(tenant_id uuid,refund_id uuid,item_id uuid,quantity numeric(19,6) NOT NULL CHECK(quantity>0),
 condition text NOT NULL CHECK(condition IN ('resellable','damaged')),amount numeric(19,4) NOT NULL,PRIMARY KEY(tenant_id,refund_id,item_id),
 FOREIGN KEY(tenant_id,refund_id) REFERENCES sales.refunds,FOREIGN KEY(tenant_id,item_id) REFERENCES sales.order_items);
 CREATE TABLE sales.handovers(tenant_id uuid,id uuid,shift_id uuid NOT NULL,from_cashier uuid NOT NULL,to_cashier uuid NOT NULL,
 counted jsonb NOT NULL,counted_total numeric(19,4) NOT NULL,expected numeric(19,4) NOT NULL,approval uuid,
 created timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,shift_id) REFERENCES sales.shifts);`);
    for (const t of tables)
      await r.query('SELECT shared_kernel.enable_tenant_rls($1::regclass)', ['sales.' + t]);
    await r.query(
      'REVOKE UPDATE,DELETE ON sales.voids,sales.refunds,sales.refund_items,sales.handovers FROM pos_app',
    );
  }
  async down(r: QueryRunner) {
    await r.query(
      'DROP TABLE sales.handovers,sales.refund_items,sales.refunds,sales.voids,sales.approvals',
    );
    await r.query('ALTER TABLE sales.shifts DROP COLUMN cashier,DROP COLUMN forced_reason');
    await r.query('ALTER TABLE sales.settings DROP COLUMN tolerance');
  }
}
