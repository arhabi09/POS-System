import type { MigrationInterface, QueryRunner } from 'typeorm';
const tables = [
  'checkout_operations',
  'prepaid',
  'deliveries',
  'exchanges',
  'incentive_policies',
  'incentives',
];
export class SalesExtras1797836405000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
CREATE TABLE sales.checkout_operations(
 tenant_id uuid,id uuid,actor uuid NOT NULL,outlet_id uuid NOT NULL,request jsonb NOT NULL,result jsonb NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships,FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets);
CREATE TABLE sales.prepaid(
 tenant_id uuid,order_id uuid,advance numeric(19,4) NOT NULL CHECK(advance>0),
 PRIMARY KEY(tenant_id,order_id),FOREIGN KEY(tenant_id,order_id) REFERENCES sales.orders);
CREATE TABLE sales.deliveries(
 tenant_id uuid,id uuid,order_id uuid NOT NULL,item_id uuid NOT NULL,shift_id uuid NOT NULL,actor uuid NOT NULL,location text NOT NULL CHECK(location='store'),
 sequence bigint GENERATED ALWAYS AS IDENTITY,quantity numeric(19,6) NOT NULL CHECK(quantity>0),released numeric(19,4) NOT NULL CHECK(released>=0),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,order_id) REFERENCES sales.prepaid,FOREIGN KEY(tenant_id,item_id) REFERENCES sales.order_items,
 FOREIGN KEY(tenant_id,shift_id) REFERENCES sales.shifts,FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
CREATE INDEX delivery_order ON sales.deliveries(tenant_id,order_id,sequence);
CREATE TABLE sales.exchanges(
 tenant_id uuid,refund_id uuid,replacement_id uuid NOT NULL,collect numeric(19,4) NOT NULL CHECK(collect>=0),refund numeric(19,4) NOT NULL CHECK(refund>=0),
 PRIMARY KEY(tenant_id,refund_id),UNIQUE(tenant_id,replacement_id),CHECK(collect=0 OR refund=0),
 FOREIGN KEY(tenant_id,refund_id) REFERENCES sales.refunds,FOREIGN KEY(tenant_id,replacement_id) REFERENCES sales.orders);
CREATE TABLE sales.incentive_policies(
 tenant_id uuid,id uuid DEFAULT uuidv7(),outlet_id uuid NOT NULL,actor uuid NOT NULL,policy jsonb NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets,FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
CREATE TABLE sales.incentives(
 tenant_id uuid,id uuid,order_id uuid NOT NULL,policy_id uuid NOT NULL,amount numeric(19,4) NOT NULL CHECK(amount>0),proof_id uuid NOT NULL,payout jsonb NOT NULL,
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,order_id),UNIQUE(tenant_id,proof_id),
 FOREIGN KEY(tenant_id,order_id) REFERENCES sales.orders,FOREIGN KEY(tenant_id,policy_id) REFERENCES sales.incentive_policies);`);
    for (const name of tables) {
      await r.query('SELECT shared_kernel.enable_tenant_rls($1::regclass)', ['sales.' + name]);
      await r.query('REVOKE UPDATE,DELETE ON sales.' + name + ' FROM pos_app');
    }
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE ' + tables.map((t) => 'sales.' + t).join(','));
  }
}
