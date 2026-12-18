import type { MigrationInterface, QueryRunner } from 'typeorm';
const tables = ['stock_assets', 'inventory_balances', 'stock_documents', 'stock_movements'];
export class Stock1797562811000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 CREATE TABLE inventory.stock_assets(tenant_id uuid,warehouse_id uuid,variant_id uuid,
 transit numeric(19,6) NOT NULL DEFAULT 0 CHECK(transit>=0),amount numeric(19,4) NOT NULL DEFAULT 0 CHECK(amount>=0),
 PRIMARY KEY(tenant_id,warehouse_id,variant_id),FOREIGN KEY(tenant_id,warehouse_id) REFERENCES core.warehouses,
 FOREIGN KEY(tenant_id,variant_id) REFERENCES catalog.product_variants);
 CREATE TABLE inventory.inventory_balances(tenant_id uuid,warehouse_id uuid,variant_id uuid,location text,
 physical numeric(19,6) NOT NULL DEFAULT 0,reserved numeric(19,6) NOT NULL DEFAULT 0,damaged numeric(19,6) NOT NULL DEFAULT 0,
 minimum numeric(19,6) NOT NULL DEFAULT 0,target numeric(19,6) NOT NULL DEFAULT 0,rack text NOT NULL DEFAULT '',bin text NOT NULL DEFAULT '',
 CHECK(reserved>=0 AND damaged>=0 AND physical>=reserved+damaged AND target>=minimum AND minimum>=0),
 PRIMARY KEY(tenant_id,warehouse_id,variant_id,location),FOREIGN KEY(tenant_id,warehouse_id,location) REFERENCES inventory.locations,
 FOREIGN KEY(tenant_id,warehouse_id,variant_id) REFERENCES inventory.stock_assets);
 CREATE TABLE inventory.stock_documents(tenant_id uuid,id uuid,warehouse_id uuid NOT NULL,variant_id uuid NOT NULL,location text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('request','reserve','count')),status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sent','done','cancelled')),
 quantity numeric(19,6) NOT NULL,remaining numeric(19,6) NOT NULL CHECK(remaining>=0 AND remaining<=quantity),
 expected numeric(19,6) NOT NULL,difference numeric(19,6) NOT NULL,cost numeric(19,6),batch uuid,reason text NOT NULL,actor uuid NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships,
 FOREIGN KEY(tenant_id,warehouse_id,variant_id,location) REFERENCES inventory.inventory_balances);
 CREATE UNIQUE INDEX pending_count ON inventory.stock_documents(tenant_id,warehouse_id,variant_id,location) WHERE kind='count' AND status='pending';
 CREATE INDEX current_documents ON inventory.stock_documents(tenant_id,warehouse_id,variant_id,status);
 CREATE TABLE inventory.stock_movements(tenant_id uuid,id uuid,fingerprint text NOT NULL,warehouse_id uuid NOT NULL,variant_id uuid NOT NULL,location text NOT NULL,
 kind text NOT NULL,reference uuid,actor uuid NOT NULL,reason text NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),business_date date NOT NULL,
 before_qty numeric(19,6) NOT NULL,delta numeric(19,6) NOT NULL,reserved numeric(19,6) NOT NULL,damaged numeric(19,6) NOT NULL,transit numeric(19,6) NOT NULL,
 amount numeric(19,4) NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships,FOREIGN KEY(tenant_id,reference) REFERENCES inventory.stock_documents,
 FOREIGN KEY(tenant_id,warehouse_id,variant_id,location) REFERENCES inventory.inventory_balances);
 CREATE INDEX card_by_variant ON inventory.stock_movements(tenant_id,warehouse_id,variant_id,created);
 CREATE UNIQUE INDEX opening_once ON inventory.stock_movements(tenant_id,warehouse_id,variant_id,location) WHERE kind='opening';`);
    for (const table of tables)
      await r.query('SELECT shared_kernel.enable_tenant_rls($1::regclass)', ['inventory.' + table]);
    await r.query('REVOKE UPDATE,DELETE ON inventory.stock_movements FROM pos_app');
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE ' + tables.map((t) => 'inventory.' + t).join(','));
  }
}
