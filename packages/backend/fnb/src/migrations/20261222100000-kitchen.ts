import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Kitchen1797976800000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 CREATE TABLE fnb.actions(tenant_id uuid,id uuid,outlet_id uuid NOT NULL,actor uuid NOT NULL,command jsonb NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets,FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
 CREATE INDEX kitchen_by_outlet ON fnb.actions(tenant_id,outlet_id,created);
 CREATE TABLE fnb.bills(tenant_id uuid,id uuid,outlet_id uuid NOT NULL,body jsonb NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets);
 CREATE UNIQUE INDEX occupied ON fnb.bills(tenant_id,outlet_id,(body->>'table')) WHERE body->>'status'='open' AND body->>'channel'='Makan';
 CREATE TABLE fnb.consumption(tenant_id uuid,movement uuid,item uuid NOT NULL,versions uuid[] NOT NULL,PRIMARY KEY(tenant_id,movement));
 CREATE INDEX recipe_item ON fnb.consumption(tenant_id,item);
 CREATE TABLE production.results(tenant_id uuid,id uuid,outlet_id uuid NOT NULL,body jsonb NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,id) REFERENCES fnb.actions);`);
    for (const t of ['fnb.actions', 'fnb.bills', 'fnb.consumption', 'production.results'])
      await r.query(
        `SELECT shared_kernel.enable_tenant_rls('${t}');REVOKE UPDATE,DELETE ON ${t} FROM pos_app`,
      );
    await r.query('GRANT UPDATE(body) ON fnb.bills TO pos_app');
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE production.results,fnb.consumption,fnb.bills,fnb.actions');
  }
}
