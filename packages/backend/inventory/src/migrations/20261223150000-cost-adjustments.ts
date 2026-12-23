import type { MigrationInterface, QueryRunner } from 'typeorm';
/**
 * Koreksi HPP (INV-05). Mutasi lama tidak diubah; `valued_movements` menjumlahkan nilai asli dan
 * koreksinya. `source` menghubungkan retur ke mutasi jual, serta bahan dan hasil ke batch produksi.
 */
export class CostAdjustments1798030000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`ALTER TABLE inventory.stock_movements ADD COLUMN source uuid;
 CREATE INDEX movements_source ON inventory.stock_movements(tenant_id,source) WHERE source IS NOT NULL;
 CREATE TABLE inventory.cost_adjustments(tenant_id uuid,id uuid,movement uuid NOT NULL,business_date date NOT NULL,
 amount numeric(19,4) NOT NULL CHECK(amount<>0),reason text NOT NULL,actor uuid NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,movement) REFERENCES inventory.stock_movements,FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
 CREATE INDEX adjustments_movement ON inventory.cost_adjustments(tenant_id,movement);
 SELECT shared_kernel.enable_tenant_rls('inventory.cost_adjustments');
 REVOKE UPDATE,DELETE ON inventory.cost_adjustments FROM pos_app;
 CREATE VIEW inventory.valued_movements WITH (security_invoker=true) AS
 SELECT m.tenant_id,m.id,m.warehouse_id,m.variant_id,m.location,m.kind,m.reference,m.source,m.actor,m.reason,m.created,m.business_date,
 m.before_qty,m.delta,m.reserved,m.damaged,m.transit,m.amount+coalesce(a.amount,0) amount,coalesce(a.amount,0) correction
 FROM inventory.stock_movements m LEFT JOIN LATERAL (SELECT sum(c.amount) amount FROM inventory.cost_adjustments c WHERE c.tenant_id=m.tenant_id AND c.movement=m.id) a ON true;
 GRANT SELECT ON inventory.valued_movements TO pos_app,pos_readonly;`);
  }
  async down(r: QueryRunner) {
    await r.query(`DROP VIEW inventory.valued_movements;DROP TABLE inventory.cost_adjustments;
 ALTER TABLE inventory.stock_movements DROP COLUMN source`);
  }
}
