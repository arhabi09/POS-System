import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Push1797562817000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE sync.idempotency_keys(tenant_id uuid REFERENCES core.tenants,event_id uuid,device_id uuid NOT NULL,type text NOT NULL,
 payload_hash text NOT NULL,status text NOT NULL CHECK(status IN ('accepted','conflict')),message text,payload jsonb NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,event_id))`);
    await r.query("SELECT shared_kernel.enable_tenant_rls('sync.idempotency_keys')");
    await r.query('REVOKE UPDATE,DELETE ON sync.idempotency_keys FROM pos_app');
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE sync.idempotency_keys');
  }
}
