import type { MigrationInterface, QueryRunner } from 'typeorm';
/** Satu sumber HPP retur: nilai saat retur ditambah koreksi mutasinya. Baris lama memakai mutasi jual. */
export class RefundMovements1798030000001 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`ALTER TABLE sales.refund_items ADD COLUMN movements uuid[] NOT NULL DEFAULT '{}';
 CREATE VIEW sales.refund_costs WITH (security_invoker=true) AS
 SELECT ri.tenant_id,ri.refund_id,ri.item_id,CASE WHEN ri.cost IS NULL
 THEN coalesce((SELECT abs(m.amount) FROM inventory.stock_movements m WHERE m.tenant_id=ri.tenant_id AND m.id=ri.item_id AND m.kind='sale')*ri.quantity/i.quantity,0)
 ELSE ri.cost+coalesce((SELECT sum(a.amount) FROM inventory.cost_adjustments a WHERE a.tenant_id=ri.tenant_id AND a.movement=ANY(ri.movements)),0) END cost
 FROM sales.refund_items ri JOIN sales.order_items i ON i.tenant_id=ri.tenant_id AND i.id=ri.item_id;
 GRANT SELECT ON sales.refund_costs TO pos_app,pos_readonly;`);
  }
  async down(r: QueryRunner) {
    await r.query(
      'DROP VIEW sales.refund_costs;ALTER TABLE sales.refund_items DROP COLUMN movements',
    );
  }
}
