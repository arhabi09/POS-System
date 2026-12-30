import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Mobile1798588800000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 ALTER TABLE identity.devices ADD COLUMN personal boolean NOT NULL DEFAULT false,
 ADD COLUMN provisional boolean NOT NULL DEFAULT false, ADD COLUMN reserved_until timestamptz;
 CREATE TABLE identity.mobile_access(tenant_id uuid,membership_id uuid,sections text[] NOT NULL,
 PRIMARY KEY(tenant_id,membership_id),FOREIGN KEY(tenant_id,membership_id) REFERENCES core.tenant_memberships);
 SELECT shared_kernel.enable_tenant_rls('identity.mobile_access');`);
  }
  async down(r: QueryRunner) {
    await r.query(`DROP TABLE identity.mobile_access;
 UPDATE identity.devices SET revoked_at=now() WHERE provisional AND revoked_at IS NULL;
 ALTER TABLE identity.devices DROP COLUMN reserved_until,DROP COLUMN provisional,DROP COLUMN personal`);
  }
}
