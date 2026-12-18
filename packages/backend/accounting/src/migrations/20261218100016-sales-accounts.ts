import type { MigrationInterface, QueryRunner } from 'typeorm';
export class SalesAccounts1797562816000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE accounting.event_journals(tenant_id uuid,source uuid,line int,business_date date NOT NULL,debit text NOT NULL,credit text NOT NULL,
 amount numeric(19,4) NOT NULL CHECK(amount>0),kind text NOT NULL,posted_at timestamptz NOT NULL DEFAULT now(),CHECK(debit<>credit),
 PRIMARY KEY(tenant_id,source,line),FOREIGN KEY(tenant_id,debit) REFERENCES accounting.accounts,FOREIGN KEY(tenant_id,credit) REFERENCES accounting.accounts)`);
    await r.query("SELECT shared_kernel.enable_tenant_rls('accounting.event_journals')");
    await r.query('REVOKE UPDATE,DELETE ON accounting.event_journals FROM pos_app');
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE accounting.event_journals');
  }
}
