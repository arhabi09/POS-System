import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Trials1797562805000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
CREATE TABLE subscription.subscriptions(tenant_id uuid PRIMARY KEY REFERENCES core.tenants,
 plan text NOT NULL CHECK(plan IN ('Starter','Business','Enterprise')),status text NOT NULL DEFAULT 'trialing',
 trial_ends_at timestamptz NOT NULL DEFAULT now()+interval '14 days');
SELECT shared_kernel.enable_tenant_rls('subscription.subscriptions');`);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
DROP TABLE subscription.subscriptions;`);
  }
}
