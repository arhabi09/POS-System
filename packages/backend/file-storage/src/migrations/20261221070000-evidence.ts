import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PaymentEvidence1797836400000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 CREATE TABLE file_storage.files(
 tenant_id uuid,id uuid,owner_id uuid NOT NULL,module text NOT NULL CHECK(module='payment'),
 name text, content_type text NOT NULL,size integer NOT NULL CHECK(size BETWEEN 1 AND 10485760),
 checksum text,object_key text NOT NULL UNIQUE,status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','ready','rejected')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,owner_id) REFERENCES core.tenant_memberships,
 CHECK(status<>'ready' OR checksum IS NOT NULL));
 SELECT shared_kernel.enable_tenant_rls('file_storage.files');
 REVOKE UPDATE,DELETE ON file_storage.files FROM pos_app;
 GRANT UPDATE(status,checksum) ON file_storage.files TO pos_app;`);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE file_storage.files');
  }
}
