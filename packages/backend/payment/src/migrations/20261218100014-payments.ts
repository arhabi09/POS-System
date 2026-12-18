import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Payments1797562814000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE payment.payments(tenant_id uuid,id uuid,order_id uuid NOT NULL,method text NOT NULL CHECK(method IN ('cash')),
 amount numeric(19,4) NOT NULL CHECK(amount>=0),tendered numeric(19,4) NOT NULL,change numeric(19,4) NOT NULL CHECK(change>=0 AND tendered=amount+change),
 business_date date NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,order_id,method),
 FOREIGN KEY(tenant_id,order_id) REFERENCES sales.orders)`);
    await r.query("SELECT shared_kernel.enable_tenant_rls('payment.payments')");
    await r.query('REVOKE UPDATE,DELETE ON payment.payments FROM pos_app');
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE payment.payments');
  }
}
