import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Access1797562803000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`

CREATE TABLE "authorization".permissions(code text PRIMARY KEY);
GRANT SELECT ON "authorization".permissions TO pos_app;
CREATE TABLE "authorization".grants(tenant_id uuid,membership_id uuid,roles text[] NOT NULL,
 allowed text[] NOT NULL DEFAULT '{}',denied text[] NOT NULL DEFAULT '{}',
 PRIMARY KEY(tenant_id,membership_id),FOREIGN KEY(tenant_id,membership_id) REFERENCES core.tenant_memberships);
SELECT shared_kernel.enable_tenant_rls('"authorization".grants');
`);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
DROP TABLE "authorization".grants,"authorization".permissions;`);
  }
}
