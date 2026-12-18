import type { MigrationInterface, QueryRunner } from 'typeorm';
export class DeviceStatus1797562822000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 CREATE TABLE sync.device_status(tenant_id uuid REFERENCES core.tenants,device_id uuid,membership_id uuid,pending int NOT NULL,failed int NOT NULL,
 last_sync timestamptz,device_time timestamptz NOT NULL,app_version text NOT NULL,reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,device_id));
 CREATE TABLE sync.conflicts(tenant_id uuid REFERENCES core.tenants,id uuid DEFAULT uuidv7(),event_id uuid NOT NULL,device_id uuid NOT NULL,
 type text NOT NULL,payload_hash text NOT NULL,payload jsonb NOT NULL,received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,event_id,payload_hash));`);
    for (const t of ['device_status', 'conflicts'])
      await r.query('SELECT shared_kernel.enable_tenant_rls($1::regclass)', ['sync.' + t]);
    await r.query('REVOKE UPDATE,DELETE ON sync.conflicts FROM pos_app');
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE sync.conflicts,sync.device_status');
  }
}
