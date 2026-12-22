import type { MigrationInterface, QueryRunner } from 'typeorm';
const tables = ['actions', 'rules', 'periods', 'occurrences', 'late_receipts'];
export class Ledger1797973200000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
ALTER TABLE accounting.accounts ADD COLUMN active boolean NOT NULL DEFAULT true, ADD COLUMN heading boolean NOT NULL DEFAULT false, ADD COLUMN cash boolean NOT NULL DEFAULT false;
ALTER TABLE accounting.event_journals ADD COLUMN outlet_id uuid,ADD COLUMN original_debit text,ADD COLUMN original_credit text,ADD COLUMN version int NOT NULL DEFAULT 0,ADD FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets;
ALTER TABLE accounting.stock_journals ADD COLUMN version int NOT NULL DEFAULT 0;
CREATE TABLE accounting.actions(tenant_id uuid,id uuid,actor uuid NOT NULL,outlet_id uuid NOT NULL,command jsonb NOT NULL,created timestamptz DEFAULT clock_timestamp(), PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships,FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets);
CREATE UNIQUE INDEX decision_once ON accounting.actions(tenant_id,(command->>'target')) WHERE command->>'type'='decision';
CREATE UNIQUE INDEX reverse_once ON accounting.actions(tenant_id,(command->>'target')) WHERE command->>'type'='reverse';
CREATE UNIQUE INDEX initial_once ON accounting.actions(tenant_id,outlet_id) WHERE command->>'type'='opening';
CREATE TABLE accounting.rules(tenant_id uuid,outlet_id uuid,version int,source uuid NOT NULL,kind text NOT NULL,original text NOT NULL,target text NOT NULL,PRIMARY KEY(tenant_id,outlet_id,version),FOREIGN KEY(tenant_id,source) REFERENCES accounting.actions,FOREIGN KEY(tenant_id,original) REFERENCES accounting.accounts,FOREIGN KEY(tenant_id,target) REFERENCES accounting.accounts);
CREATE TABLE accounting.periods(tenant_id uuid REFERENCES core.tenants,starts date,status text NOT NULL CHECK(status IN('soft','locked','open')),source uuid NOT NULL, PRIMARY KEY(tenant_id,starts),FOREIGN KEY(tenant_id,source) REFERENCES accounting.actions);
CREATE TABLE accounting.occurrences(tenant_id uuid,plan uuid,due date,source uuid NOT NULL DEFAULT uuidv7(),PRIMARY KEY(tenant_id,plan,due),FOREIGN KEY(tenant_id,plan) REFERENCES accounting.actions);
CREATE TABLE accounting.late_receipts(tenant_id uuid,id uuid,outlet_id uuid NOT NULL,day date NOT NULL,payload jsonb NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets);
CREATE INDEX ledger_by_date ON accounting.event_journals(tenant_id,business_date,outlet_id);
CREATE INDEX stock_by_date ON accounting.stock_journals(tenant_id,business_date);`);
    for (const t of tables)
      await r.query(
        `SELECT shared_kernel.enable_tenant_rls('accounting.${t}');REVOKE DELETE,UPDATE ON accounting.${t} FROM pos_app`,
      );
    await r.query(
      'GRANT UPDATE(status,source) ON accounting.periods TO pos_app;REVOKE DELETE,UPDATE ON accounting.accounts FROM pos_app; GRANT UPDATE(active) ON accounting.accounts TO pos_app',
    );
  }
  async down(r: QueryRunner) {
    for (const t of [...tables].reverse()) await r.query('DROP TABLE accounting.' + t);
    await r.query(`DROP INDEX accounting.ledger_by_date,accounting.stock_by_date;
ALTER TABLE accounting.event_journals DROP COLUMN outlet_id,DROP COLUMN original_debit,DROP COLUMN original_credit,DROP COLUMN version;
ALTER TABLE accounting.stock_journals DROP COLUMN version;
ALTER TABLE accounting.accounts DROP COLUMN active,DROP COLUMN heading,DROP COLUMN cash;
GRANT DELETE,UPDATE ON accounting.accounts TO pos_app`);
  }
}
