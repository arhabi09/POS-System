import type { MigrationInterface, QueryRunner } from 'typeorm';
export class AccountsTemplate1797562806000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
CREATE TABLE accounting.accounts(tenant_id uuid REFERENCES core.tenants,code text,name text NOT NULL,PRIMARY KEY(tenant_id,code));
SELECT shared_kernel.enable_tenant_rls('accounting.accounts');`);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
DROP TABLE accounting.accounts;`);
  }
}
