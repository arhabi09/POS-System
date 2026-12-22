import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Reports1797984000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 CREATE TABLE reporting.records(tenant_id uuid,id uuid default uuidv7(),outlet_id uuid NOT NULL,actor uuid NOT NULL,kind text NOT NULL CHECK(kind IN ('run','filter','remove','threshold','export')),created timestamptz NOT NULL DEFAULT clock_timestamp(),body jsonb NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets,FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
 CREATE INDEX personal_reports ON reporting.records(tenant_id,outlet_id,actor,kind,created DESC);
 SELECT shared_kernel.enable_tenant_rls('reporting.records');
 REVOKE UPDATE,DELETE ON reporting.records FROM pos_app;`);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE reporting.records');
  }
}
