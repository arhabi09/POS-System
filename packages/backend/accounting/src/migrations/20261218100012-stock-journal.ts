import type { MigrationInterface, QueryRunner } from 'typeorm';
export class StockJournal1797562812000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE accounting.closed_periods(tenant_id uuid REFERENCES core.tenants,starts date,ends date NOT NULL CHECK(ends>=starts),PRIMARY KEY(tenant_id,starts));
 CREATE TABLE accounting.stock_journals(tenant_id uuid,movement uuid,posted_at timestamptz NOT NULL DEFAULT now(),business_date date NOT NULL,
 debit text NOT NULL,credit text NOT NULL CHECK(credit<>debit),amount numeric(19,4) NOT NULL CHECK(amount>0),
 PRIMARY KEY(tenant_id,movement),FOREIGN KEY(tenant_id,movement) REFERENCES inventory.stock_movements,
 FOREIGN KEY(tenant_id,debit) REFERENCES accounting.accounts,FOREIGN KEY(tenant_id,credit) REFERENCES accounting.accounts);
 SELECT shared_kernel.enable_tenant_rls('accounting.closed_periods');
 SELECT shared_kernel.enable_tenant_rls('accounting.stock_journals');
 REVOKE DELETE,UPDATE ON accounting.stock_journals FROM pos_app;
 REVOKE INSERT,UPDATE,DELETE ON accounting.closed_periods FROM pos_app;`);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE accounting.stock_journals,accounting.closed_periods');
  }
}
