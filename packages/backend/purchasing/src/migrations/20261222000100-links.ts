import type { MigrationInterface, QueryRunner } from 'typeorm';
export class PurchaseMovements1797836411000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE purchasing.movement_links(tenant_id uuid,movement uuid,operation uuid NOT NULL,PRIMARY KEY(tenant_id,movement),
 FOREIGN KEY(tenant_id,movement) REFERENCES inventory.stock_movements,FOREIGN KEY(tenant_id,operation) REFERENCES purchasing.operations);
 SELECT shared_kernel.enable_tenant_rls('purchasing.movement_links');
 REVOKE UPDATE,DELETE ON purchasing.movement_links FROM pos_app`);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE purchasing.movement_links');
  }
}
