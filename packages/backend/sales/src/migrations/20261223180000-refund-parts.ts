import type { MigrationInterface, QueryRunner } from 'typeorm';
/** Layanan dan pajak tiap baris retur. Baris lama memakai pembulatan yang dulu dijurnal. */
export class RefundParts1798040000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`ALTER TABLE sales.refund_items ADD COLUMN service numeric(19,4),ADD COLUMN tax numeric(19,4);
 CREATE VIEW sales.refund_lines WITH (security_invoker=true) AS
 SELECT x.*,x.amount-x.service-x.tax net FROM (SELECT ri.tenant_id,ri.refund_id,ri.item_id,ri.quantity,ri.amount,
 coalesce(ri.service,round(i.service*ri.quantity/i.quantity)) service,coalesce(ri.tax,round(i.tax*ri.quantity/i.quantity)) tax
 FROM sales.refund_items ri JOIN sales.order_items i ON i.tenant_id=ri.tenant_id AND i.id=ri.item_id) x;
 GRANT SELECT ON sales.refund_lines TO pos_app,pos_readonly;`);
  }
  async down(r: QueryRunner) {
    await r.query(
      'DROP VIEW sales.refund_lines;ALTER TABLE sales.refund_items DROP COLUMN service,DROP COLUMN tax',
    );
  }
}
