import type { MigrationInterface, QueryRunner } from 'typeorm';

const tables = ['cash_policies', 'cash_requests', 'cash_decisions', 'daily_closings'];
export class CashControls1797562825000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
CREATE TABLE cash_management.cash_policies(
 tenant_id uuid,outlet_id uuid,policy jsonb NOT NULL,actor uuid NOT NULL,updated_at timestamptz DEFAULT now(),
 PRIMARY KEY(tenant_id,outlet_id),FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets,
 FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
CREATE TABLE cash_management.cash_requests(
 tenant_id uuid,id uuid,outlet_id uuid NOT NULL,shift_id uuid NOT NULL,business_date date NOT NULL,
 kind text NOT NULL CHECK(kind IN ('expense','deposit')),amount numeric(19,4) NOT NULL CHECK(amount>0),
 reason text NOT NULL,category text,recipient text,proof bytea,actor uuid NOT NULL,created_at timestamptz DEFAULT now(),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets,
 FOREIGN KEY(tenant_id,shift_id) REFERENCES sales.shifts,FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
CREATE INDEX cash_requests_by_day ON cash_management.cash_requests(tenant_id,outlet_id,business_date);
CREATE TABLE cash_management.cash_decisions(
 tenant_id uuid,request_id uuid,actor uuid NOT NULL,accepted boolean NOT NULL,reason text NOT NULL,
 movement_id uuid,created_at timestamptz DEFAULT now(),CHECK(accepted=(movement_id IS NOT NULL)),
 PRIMARY KEY(tenant_id,request_id),UNIQUE(tenant_id,movement_id),
 FOREIGN KEY(tenant_id,request_id) REFERENCES cash_management.cash_requests,
 FOREIGN KEY(tenant_id,movement_id) REFERENCES cash_management.drawer_movements,
 FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
CREATE TABLE cash_management.daily_closings(
 tenant_id uuid,id uuid DEFAULT uuidv7(),outlet_id uuid NOT NULL,business_date date NOT NULL,
 actor uuid NOT NULL,report jsonb NOT NULL,created_at timestamptz DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets,
 FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
CREATE INDEX closings_by_day ON cash_management.daily_closings(tenant_id,outlet_id,business_date,created_at);`);
    for (const table of tables)
      await r.query('SELECT shared_kernel.enable_tenant_rls($1::regclass)', [
        'cash_management.' + table,
      ]);
    await r.query(
      'REVOKE UPDATE,DELETE ON cash_management.cash_requests,cash_management.cash_decisions,cash_management.daily_closings FROM pos_app',
    );
  }
  async down(r: QueryRunner) {
    await r.query(
      'DROP TABLE ' +
        [...tables]
          .reverse()
          .map((t) => 'cash_management.' + t)
          .join(','),
    );
  }
}
