import type { MigrationInterface, QueryRunner } from 'typeorm';

const tables = [
  'operations',
  'method_versions',
  'reports',
  'decisions',
  'deposit_entries',
  'settlements',
  'refunds',
  'bank_sources',
  'statements',
  'matches',
];
export class PaymentOperations1797836401000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
CREATE TABLE payment.operations(
 tenant_id uuid,id uuid,outlet_id uuid NOT NULL,actor uuid NOT NULL,shift_id uuid,terminal_id uuid,
 business_date date NOT NULL,command jsonb NOT NULL,result text NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id), FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships,
 FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets);
CREATE TABLE payment.method_versions(
 tenant_id uuid,method_id uuid,version integer CHECK(version>0),id uuid NOT NULL, outlet_id uuid NOT NULL,
 terminal_id uuid,channel text NOT NULL CHECK(channel IN ('transfer','wallet','edc')),
 account text NOT NULL,provider text NOT NULL,verification text NOT NULL CHECK(verification IN ('cashier','verifier')),
 enabled boolean NOT NULL,settlement_days integer NOT NULL CHECK(settlement_days>=0),
 PRIMARY KEY(tenant_id,outlet_id,method_id,version),FOREIGN KEY(tenant_id,id) REFERENCES payment.operations);
CREATE TABLE payment.reports(
 tenant_id uuid,id uuid,outlet_id uuid NOT NULL,method_id uuid NOT NULL,version integer NOT NULL,order_id uuid NOT NULL,
 amount numeric(19,4) NOT NULL CHECK(amount>0),reference text NOT NULL,evidence uuid NOT NULL,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,id) REFERENCES payment.operations,
 FOREIGN KEY(tenant_id,outlet_id,method_id,version) REFERENCES payment.method_versions,
 FOREIGN KEY(tenant_id,order_id) REFERENCES sales.orders);
CREATE TABLE payment.decisions(
 tenant_id uuid,id uuid,report_id uuid NOT NULL,accepted boolean NOT NULL,reason text,
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,report_id),FOREIGN KEY(tenant_id,id) REFERENCES payment.operations,
 FOREIGN KEY(tenant_id,report_id) REFERENCES payment.reports,CHECK(accepted OR reason IS NOT NULL));
ALTER TABLE payment.payments DROP CONSTRAINT payments_method_check,DROP CONSTRAINT payments_tenant_id_order_id_method_key,
 ADD COLUMN report_id uuid,ADD COLUMN provider text,ADD COLUMN reference text, ADD COLUMN due_date date,
 ADD FOREIGN KEY(tenant_id,report_id) REFERENCES payment.reports,
 ADD UNIQUE(tenant_id,report_id),ADD UNIQUE(tenant_id,provider,reference),
 ADD CONSTRAINT tender_type CHECK((method='cash' AND report_id IS NULL) OR
 (method IN ('transfer','edc','wallet') AND report_id IS NOT NULL AND amount>0 AND change=0 AND provider IS NOT NULL AND reference IS NOT NULL));
CREATE UNIQUE INDEX one_cash ON payment.payments(tenant_id,order_id) WHERE method='cash';
CREATE TABLE payment.deposit_entries(
 tenant_id uuid,id uuid,customer_id uuid NOT NULL,amount numeric(19,4) NOT NULL CHECK(amount<>0),account text,reference text,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,id) REFERENCES payment.operations, UNIQUE(tenant_id,account,reference));
CREATE INDEX deposit_customer ON payment.deposit_entries(tenant_id,customer_id);
CREATE TABLE payment.settlements(
 tenant_id uuid,id uuid,payment_id uuid NOT NULL,gross numeric(19,4) NOT NULL CHECK(gross>0),
 fee numeric(19,4) NOT NULL CHECK(fee>=0 AND fee<gross),bank text NOT NULL,reference text NOT NULL,settled date NOT NULL,
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,bank,reference,payment_id),FOREIGN KEY(tenant_id,id) REFERENCES payment.operations,
 FOREIGN KEY(tenant_id,payment_id) REFERENCES payment.payments);
CREATE TABLE payment.refunds(
 tenant_id uuid,id uuid,payment_id uuid NOT NULL,amount numeric(19,4) NOT NULL CHECK(amount>0),account text NOT NULL,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,id) REFERENCES payment.operations,
 FOREIGN KEY(tenant_id,payment_id) REFERENCES payment.payments);
CREATE TABLE payment.bank_sources(
 tenant_id uuid,id uuid,bank text NOT NULL,amount numeric(19,4) NOT NULL CHECK(amount>0),reference text NOT NULL,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,id) REFERENCES payment.operations);
CREATE TABLE payment.statements(
 tenant_id uuid,id uuid DEFAULT uuidv7(),outlet_id uuid NOT NULL,bank text NOT NULL,reference text NOT NULL,
 amount numeric(19,4) NOT NULL CHECK(amount>0),posted date NOT NULL,description text NOT NULL,sender text,
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,bank,reference));
CREATE TABLE payment.matches(
 tenant_id uuid,id uuid,statement_id uuid NOT NULL,source_id uuid,amount numeric(19,4) NOT NULL CHECK(amount>0),
 PRIMARY KEY(tenant_id,id,source_id),FOREIGN KEY(tenant_id,id) REFERENCES payment.operations,
 FOREIGN KEY(tenant_id,statement_id) REFERENCES payment.statements,FOREIGN KEY(tenant_id,source_id) REFERENCES payment.bank_sources);
CREATE INDEX matches_statement ON payment.matches(tenant_id,statement_id);
CREATE INDEX matches_source ON payment.matches(tenant_id,source_id);
`);
    for (const name of tables) {
      await r.query('SELECT shared_kernel.enable_tenant_rls($1::regclass)', ['payment.' + name]);
      await r.query('REVOKE UPDATE,DELETE ON payment.' + name + ' FROM pos_app');
    }
  }
  async down(r: QueryRunner) {
    await r.query(
      `ALTER TABLE payment.payments DROP CONSTRAINT tender_type,ADD CONSTRAINT payments_method_check CHECK(method='cash'),
ADD UNIQUE(tenant_id,order_id,method),DROP COLUMN report_id,DROP COLUMN provider,DROP COLUMN reference,DROP COLUMN due_date;
DROP INDEX payment.one_cash;
DROP TABLE ` + tables.map((t) => 'payment.' + t).join(','),
    );
  }
}
