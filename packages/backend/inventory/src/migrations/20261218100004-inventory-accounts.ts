import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Locations1797562804000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
CREATE TABLE inventory.locations(tenant_id uuid,warehouse_id uuid,code text,name text NOT NULL,
 PRIMARY KEY(tenant_id,warehouse_id,code),FOREIGN KEY(tenant_id,warehouse_id) REFERENCES core.warehouses);
SELECT shared_kernel.enable_tenant_rls('inventory.locations');`);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
DROP TABLE inventory.locations;`);
  }
}
