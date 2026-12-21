import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Overpayments1797836406000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE payment.overpayments(
 tenant_id uuid,payment_id uuid,amount numeric(19,4) NOT NULL CHECK(amount>0),
 PRIMARY KEY(tenant_id,payment_id),FOREIGN KEY(tenant_id,payment_id) REFERENCES payment.payments);
 CREATE TABLE payment.resolutions(
 tenant_id uuid,payment_id uuid,id uuid NOT NULL,deposit_id uuid,
 PRIMARY KEY(tenant_id,payment_id),UNIQUE(tenant_id,id),
 FOREIGN KEY(tenant_id,payment_id) REFERENCES payment.overpayments,
 FOREIGN KEY(tenant_id,id) REFERENCES payment.operations,
 FOREIGN KEY(tenant_id,deposit_id) REFERENCES payment.deposit_entries(tenant_id,id));
 SELECT shared_kernel.enable_tenant_rls('payment.overpayments');
 SELECT shared_kernel.enable_tenant_rls('payment.resolutions');
 REVOKE UPDATE, DELETE ON payment.overpayments,payment.resolutions FROM pos_app;`);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE payment.resolutions,payment.overpayments');
  }
}
