import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Prices1797562810000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE pricing.product_prices(tenant_id uuid,variant_id uuid,unit_id uuid,price numeric(19,4) NOT NULL CHECK(price>=0),rules jsonb NOT NULL,
 PRIMARY KEY(tenant_id,variant_id,unit_id),FOREIGN KEY(tenant_id,variant_id,unit_id) REFERENCES catalog.product_units);
 CREATE TABLE pricing.product_price_histories(tenant_id uuid,id uuid DEFAULT uuidv7(),variant_id uuid NOT NULL,unit_id uuid NOT NULL,
 previous jsonb,current_price jsonb NOT NULL,changed_by uuid NOT NULL REFERENCES identity.users,changed_at timestamptz NOT NULL DEFAULT now(),reason text NOT NULL,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,variant_id,unit_id) REFERENCES pricing.product_prices);
 SELECT shared_kernel.enable_tenant_rls('pricing.product_prices');
 SELECT shared_kernel.enable_tenant_rls('pricing.product_price_histories');
 REVOKE UPDATE,DELETE ON pricing.product_price_histories FROM pos_app;`);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE pricing.product_price_histories,pricing.product_prices');
  }
}
