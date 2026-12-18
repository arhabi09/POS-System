import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Drawer1797562815000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE cash_management.drawer_movements(tenant_id uuid,id uuid,shift_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('opening','sale','in','out')),amount numeric(19,4) NOT NULL CHECK(amount>=0),reason text NOT NULL,
 actor uuid NOT NULL,business_date date NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,id),
 FOREIGN KEY(tenant_id,shift_id) REFERENCES sales.shifts,FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
 CREATE INDEX drawer_by_shift ON cash_management.drawer_movements(tenant_id,shift_id)`);
    await r.query("SELECT shared_kernel.enable_tenant_rls('cash_management.drawer_movements')");
    await r.query('REVOKE UPDATE,DELETE ON cash_management.drawer_movements FROM pos_app');
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE cash_management.drawer_movements');
  }
}
