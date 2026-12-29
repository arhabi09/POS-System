import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PublicPlans1798502400000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 ALTER TABLE subscription.subscriptions DROP CONSTRAINT subscriptions_plan_check,
 ADD CONSTRAINT subscriptions_plan_check CHECK(plan IN ('Lite','Starter','Business','Enterprise'));
 UPDATE subscription.prices SET body=body || jsonb_build_object(
 'version','public-1','monthly',(body->'monthly') || '{"Lite":49000,"Starter":99000,"Business":199000,"Enterprise":null}'::jsonb,
 'limits',(body->'limits') || '{"Lite":{"outlets":1,"staff":3,"devices":1,"products":1000},"Starter":{"outlets":1,"staff":5,"devices":2,"products":10000},"Business":{"outlets":3,"staff":20,"devices":6,"products":null}}'::jsonb);
 `);
  }
  async down(r: QueryRunner) {
    await r.query(`
 CREATE POLICY plans_rollback ON subscription.subscriptions FOR SELECT TO CURRENT_USER USING(true);
 CREATE POLICY invoices_rollback ON subscription.invoices FOR SELECT TO CURRENT_USER USING(true);
 DO $$ BEGIN IF EXISTS(SELECT FROM subscription.subscriptions WHERE status='free' OR upcoming->>'plan'='Lite') OR EXISTS(SELECT FROM subscription.invoices WHERE status='open' AND body->'choice'->>'plan'='Lite') THEN RAISE EXCEPTION 'Selesaikan Free dan pesanan Lite dahulu'; END IF; END $$;
 DROP POLICY plans_rollback ON subscription.subscriptions;
 DROP POLICY invoices_rollback ON subscription.invoices;
 ALTER TABLE subscription.subscriptions DROP CONSTRAINT subscriptions_plan_check,
 ADD CONSTRAINT subscriptions_plan_check CHECK(plan IN ('Starter','Business','Enterprise'));
 UPDATE subscription.prices SET body=body || jsonb_build_object('version','sim-1','monthly',(body->'monthly')-'Lite','limits',((body->'limits')-'Lite') || '{"Starter":{"outlets":1,"staff":3,"devices":1,"products":500},"Business":{"outlets":3,"staff":15,"devices":5,"products":null}}'::jsonb);
 `);
  }
}
