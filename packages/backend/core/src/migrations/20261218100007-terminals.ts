import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Registers1797562807000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 ALTER TABLE core.tenant_memberships ALTER COLUMN user_id DROP NOT NULL,
 ADD CONSTRAINT local_staff_only CHECK(user_id IS NOT NULL OR NOT is_owner);
 CREATE TABLE core.registers(tenant_id uuid,outlet_id uuid,id uuid DEFAULT uuidv7(),name text NOT NULL,
 PRIMARY KEY(tenant_id,outlet_id,id), UNIQUE(tenant_id,outlet_id,name),
 FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets);
 SELECT shared_kernel.enable_tenant_rls('core.registers');`);
  }
  async down(r: QueryRunner) {
    await r.query(`ALTER TABLE core.tenant_memberships ALTER COLUMN user_id SET NOT NULL,
 DROP CONSTRAINT local_staff_only; DROP TABLE core.registers;`);
  }
}
