import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Promotions1797836407000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE sales.promotions(tenant_id uuid,id uuid default uuidv7(),outlet_id uuid NOT NULL,actor uuid NOT NULL,rule jsonb NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),
 primary key(tenant_id,id),foreign key(tenant_id,actor) references core.tenant_memberships,foreign key(tenant_id,outlet_id) references core.outlets);
 CREATE INDEX promo_outlet ON sales.promotions(tenant_id,outlet_id,created);
 SELECT shared_kernel.enable_tenant_rls('sales.promotions');
 REVOKE UPDATE,DELETE ON sales.promotions FROM pos_app;`);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE sales.promotions');
  }
}
