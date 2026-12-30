import type { MigrationInterface, QueryRunner } from 'typeorm';
export class MobileReasons1798592400000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 CREATE TABLE identity.mobile_reasons(tenant_id uuid,approval uuid,reason text NOT NULL,PRIMARY KEY(tenant_id,approval),FOREIGN KEY(tenant_id,approval) REFERENCES sales.approvals);
 SELECT shared_kernel.enable_tenant_rls('identity.mobile_reasons');`);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE identity.mobile_reasons');
  }
}
