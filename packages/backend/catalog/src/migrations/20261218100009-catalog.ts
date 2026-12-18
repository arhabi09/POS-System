import type { MigrationInterface, QueryRunner } from 'typeorm';
const tables = [
  'categories',
  'units',
  'products',
  'product_variants',
  'product_units',
  'product_barcodes',
];
export class Catalog1797562809000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 CREATE TABLE catalog.categories(tenant_id uuid REFERENCES core.tenants,id uuid DEFAULT uuidv7(),name varchar(100) NOT NULL,parent_id uuid,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,parent_id) REFERENCES catalog.categories);
 CREATE UNIQUE INDEX category_name ON catalog.categories(tenant_id,lower(name));
 CREATE TABLE catalog.units(tenant_id uuid REFERENCES core.tenants,id uuid DEFAULT uuidv7(),name varchar(100) NOT NULL,code varchar(16) NOT NULL,
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,code));
 CREATE TABLE catalog.products(tenant_id uuid REFERENCES core.tenants,id uuid DEFAULT uuidv7(),version int NOT NULL DEFAULT 1,
 name varchar(255) NOT NULL,description text NOT NULL,category_id uuid,product_type text NOT NULL,
 is_active boolean NOT NULL,is_sellable boolean NOT NULL,is_purchasable boolean NOT NULL,is_stock_tracked boolean NOT NULL,is_recipe_ingredient boolean NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,category_id) REFERENCES catalog.categories);
 CREATE TABLE catalog.product_variants(tenant_id uuid,id uuid DEFAULT uuidv7(),product_id uuid NOT NULL,name varchar(100) NOT NULL,
 sku varchar(100) NOT NULL,is_active boolean NOT NULL,base_unit_id uuid NOT NULL,used_at timestamptz,
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,sku),FOREIGN KEY(tenant_id,product_id) REFERENCES catalog.products,FOREIGN KEY(tenant_id,base_unit_id) REFERENCES catalog.units);
 CREATE INDEX variants_by_product ON catalog.product_variants(tenant_id,product_id);
 CREATE TABLE catalog.product_units(tenant_id uuid,variant_id uuid,unit_id uuid,factor numeric(19,6) NOT NULL CHECK(factor>0),is_active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(tenant_id,variant_id,unit_id),FOREIGN KEY(tenant_id,variant_id) REFERENCES catalog.product_variants,FOREIGN KEY(tenant_id,unit_id) REFERENCES catalog.units);
 CREATE TABLE catalog.product_barcodes(tenant_id uuid,variant_id uuid NOT NULL,unit_id uuid NOT NULL,code varchar(80) NOT NULL,internal boolean NOT NULL,
 PRIMARY KEY(tenant_id,code),FOREIGN KEY(tenant_id,variant_id,unit_id) REFERENCES catalog.product_units);
 CREATE UNIQUE INDEX internal_barcode ON catalog.product_barcodes(tenant_id,variant_id,unit_id) WHERE internal;
 CREATE INDEX barcode_lookup ON catalog.product_barcodes(tenant_id,variant_id,unit_id);`);
    for (const name of tables)
      await r.query('SELECT shared_kernel.enable_tenant_rls($1::regclass)', ['catalog.' + name]);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE ' + tables.map((t) => 'catalog.' + t).join(','));
  }
}
