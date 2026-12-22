import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Billing1797987600000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 ALTER TABLE subscription.subscriptions ADD COLUMN started timestamptz NOT NULL DEFAULT now(),ADD COLUMN ends timestamptz, ADD COLUMN months int NOT NULL DEFAULT 1,ADD COLUMN automatic boolean NOT NULL DEFAULT false,ADD COLUMN packs jsonb NOT NULL DEFAULT '{"outlets":0,"devices":0,"staff":0,"products":0}',ADD COLUMN upcoming jsonb,ADD COLUMN prepaid boolean NOT NULL DEFAULT false,ADD COLUMN contract int CHECK(contract>0);
 REVOKE UPDATE ON subscription.subscriptions FROM pos_app;
 GRANT UPDATE(plan,status,started,ends,months,automatic,packs,upcoming,prepaid) ON subscription.subscriptions TO pos_app;
 CREATE TABLE subscription.prices (id boolean PRIMARY KEY DEFAULT true CHECK(id),body jsonb NOT NULL);
 INSERT INTO subscription.prices(body) VALUES ('{"version":"sim-1","monthly":{"Starter":99000,"Business":199000,"Enterprise":null},"discount":{"1":0,"3":5,"6":10,"12":20},"limits":{"Starter":{"outlets":1,"staff":3,"devices":1,"products":500},"Business":{"outlets":3,"staff":15,"devices":5,"products":null},"Enterprise":{"outlets":null,"staff":null,"devices":null,"products":null}},"rates":{"outlets":75000,"staff":25000,"devices":25000,"products":15000},"size":{"outlets":1,"staff":5,"devices":1,"products":1000}}');
 GRANT SELECT ON subscription.prices TO pos_app;
 CREATE TABLE subscription.promos(code text PRIMARY KEY,percent int NOT NULL CHECK(percent BETWEEN 1 AND 99),valid_from timestamptz NOT NULL,valid_to timestamptz NOT NULL,min_months int NOT NULL DEFAULT 1,plan text,capacity int NOT NULL,used int NOT NULL DEFAULT 0 CHECK(used BETWEEN 0 AND capacity));
 GRANT SELECT,UPDATE(used) ON subscription.promos TO pos_app;
 CREATE TABLE subscription.invoices(tenant_id uuid REFERENCES subscription.subscriptions,id uuid PRIMARY KEY,issued timestamptz NOT NULL DEFAULT clock_timestamp(),body jsonb NOT NULL,status text NOT NULL DEFAULT 'open',paid timestamptz,reference text UNIQUE);
 CREATE UNIQUE INDEX single_open ON subscription.invoices(tenant_id) WHERE status='open';
 CREATE UNIQUE INDEX promo_once ON subscription.invoices(tenant_id,(body->>'voucher')) WHERE status!='void' AND body->>'voucher'<>'';
 SELECT shared_kernel.enable_tenant_rls('subscription.invoices');
 REVOKE UPDATE,DELETE ON subscription.invoices FROM pos_app;
 GRANT UPDATE(status,paid,reference) ON subscription.invoices TO pos_app;
 CREATE TABLE subscription.events(tenant_id uuid REFERENCES subscription.subscriptions,event text PRIMARY KEY,created timestamptz NOT NULL DEFAULT clock_timestamp(),body jsonb NOT NULL);
 SELECT shared_kernel.enable_tenant_rls('subscription.events');
 REVOKE UPDATE,DELETE ON subscription.events FROM pos_app;
 CREATE TABLE subscription.reminders(tenant_id uuid REFERENCES subscription.subscriptions,deadline timestamptz,days int,PRIMARY KEY(tenant_id,deadline,days));
 SELECT shared_kernel.enable_tenant_rls('subscription.reminders');
 CREATE TABLE subscription.calendar(workspace uuid PRIMARY KEY REFERENCES subscription.subscriptions);
 CREATE POLICY billing_backfill ON subscription.subscriptions FOR SELECT TO CURRENT_USER USING(true);
 INSERT INTO subscription.calendar SELECT tenant_id FROM subscription.subscriptions;
 DROP POLICY billing_backfill ON subscription.subscriptions;
 GRANT SELECT,INSERT ON subscription.calendar TO pos_app;
 `);
  }
  async down(r: QueryRunner) {
    await r.query(`DROP TABLE subscription.calendar,subscription.events,subscription.reminders,subscription.invoices,subscription.promos,subscription.prices;
 ALTER TABLE subscription.subscriptions DROP COLUMN started,DROP COLUMN ends,DROP COLUMN months,DROP COLUMN automatic,DROP COLUMN packs,DROP COLUMN upcoming,DROP COLUMN prepaid,DROP COLUMN contract; GRANT UPDATE ON subscription.subscriptions TO pos_app`);
  }
}
