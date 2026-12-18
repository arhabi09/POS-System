import type { MigrationInterface, QueryRunner } from 'typeorm';
export class SalesReview1797562821000 implements MigrationInterface {
  async up(r: QueryRunner) {
    const [c] = (await r.query(
      "SELECT conname FROM pg_constraint WHERE conrelid='sales.approvals'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%action%'",
    )) as { conname: string }[];
    if (c) await r.query(`ALTER TABLE sales.approvals DROP CONSTRAINT "${c.conname}"`);
    await r.query(`
 ALTER TABLE sales.approvals ADD CONSTRAINT approval_action CHECK(action IN ('void','refund','price','handover','stock'));
 ALTER TABLE sales.settings ADD COLUMN stock_policy text NOT NULL DEFAULT 'block' CHECK(stock_policy IN ('block','allow','allow_with_approval'));
 ALTER TABLE sales.orders ADD COLUMN stock_approval uuid;
 CREATE TABLE sales.reviews(tenant_id uuid,kind text NOT NULL CHECK(kind IN ('order','conflict')),subject uuid,note text NOT NULL,
 reviewed_by uuid NOT NULL,reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(tenant_id,kind,subject),
 FOREIGN KEY(tenant_id,reviewed_by) REFERENCES core.tenant_memberships);`);
    await r.query("SELECT shared_kernel.enable_tenant_rls('sales.reviews')");
    await r.query('REVOKE UPDATE,DELETE ON sales.reviews FROM pos_app');
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE sales.reviews');
    await r.query('ALTER TABLE sales.orders DROP COLUMN stock_approval');
    await r.query('ALTER TABLE sales.settings DROP COLUMN stock_policy');
    await r.query('ALTER TABLE sales.approvals DROP CONSTRAINT approval_action');
    await r.query(
      "ALTER TABLE sales.approvals ADD CHECK(action IN ('void','refund','price','handover'))",
    );
  }
}
