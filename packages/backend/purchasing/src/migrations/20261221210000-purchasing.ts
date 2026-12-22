import type { MigrationInterface, QueryRunner } from 'typeorm';
const tables = [
  'suppliers',
  'operations',
  'invoices',
  'items',
  'matches',
  'funds',
  'returns',
  'replacements',
];
export class Purchasing1797836409000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
CREATE TABLE purchasing.suppliers(
 tenant_id uuid,id uuid,code text NOT NULL,profile jsonb NOT NULL,PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,code));
CREATE TABLE purchasing.operations(
 tenant_id uuid,id uuid,outlet_id uuid NOT NULL,actor uuid NOT NULL,journal_id uuid NOT NULL DEFAULT uuidv7(),supplier uuid,command jsonb NOT NULL,business_date date NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,supplier) REFERENCES purchasing.suppliers,FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships,FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets);
CREATE INDEX purchases_outlet ON purchasing.operations(tenant_id,outlet_id,created);
CREATE TABLE purchasing.invoices(
 tenant_id uuid,id uuid,supplier uuid NOT NULL,number text NOT NULL,amount bigint NOT NULL CHECK(amount>=0),due date NOT NULL,
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,supplier,number),FOREIGN KEY(tenant_id,id) REFERENCES purchasing.operations,FOREIGN KEY(tenant_id,supplier) REFERENCES purchasing.suppliers);
CREATE UNIQUE INDEX unique_shipment ON purchasing.operations(tenant_id,supplier,upper(btrim(CASE WHEN command->>'type'='receipt' THEN command->>'number' ELSE command->>'delivery' END))) WHERE command->>'type'='receipt' OR (command->>'type' IN ('direct','replacement') AND command->>'delivery'<>'');
CREATE TABLE purchasing.items(
 tenant_id uuid,id uuid,source uuid NOT NULL,position int NOT NULL,side text NOT NULL CHECK(side IN('invoice','receipt')),variant uuid NOT NULL,location text NOT NULL,quantity numeric(19,6) NOT NULL CHECK(quantity>0),damaged numeric(19,6) NOT NULL,amount bigint NOT NULL,fee bigint NOT NULL,
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,source,side,position),FOREIGN KEY(tenant_id,source) REFERENCES purchasing.operations,FOREIGN KEY(tenant_id,variant) REFERENCES catalog.product_variants);
CREATE TABLE purchasing.matches(
 tenant_id uuid,source uuid,receipt uuid,invoice uuid,quantity numeric(19,6) NOT NULL CHECK(quantity>0),temporary bigint NOT NULL,final bigint NOT NULL,adjustment numeric(19,4) NOT NULL,
 PRIMARY KEY(tenant_id,source,receipt,invoice),FOREIGN KEY(tenant_id,source) REFERENCES purchasing.operations,FOREIGN KEY(tenant_id,receipt) REFERENCES purchasing.items,FOREIGN KEY(tenant_id,invoice) REFERENCES purchasing.items);
CREATE TABLE purchasing.funds(
 tenant_id uuid,source uuid,position int,invoice uuid,kind text NOT NULL CHECK(kind IN ('deposit','credit','paid')),amount bigint NOT NULL,
 PRIMARY KEY(tenant_id,source,position),FOREIGN KEY(tenant_id,source) REFERENCES purchasing.operations,FOREIGN KEY(tenant_id,invoice) REFERENCES purchasing.invoices,CHECK((kind='paid')=(invoice IS NOT NULL)));
CREATE TABLE purchasing.returns(
 tenant_id uuid,id uuid,receipt uuid NOT NULL,quantity numeric(19,6) NOT NULL CHECK(quantity>0),damaged boolean NOT NULL,amount bigint NOT NULL,stock_value numeric(19,4) NOT NULL,variant uuid,expected numeric(19,6),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,id) REFERENCES purchasing.operations,FOREIGN KEY(tenant_id,receipt) REFERENCES purchasing.items,FOREIGN KEY(tenant_id,variant) REFERENCES catalog.product_variants);
CREATE TABLE purchasing.replacements(tenant_id uuid,id uuid,source uuid NOT NULL,PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,source),FOREIGN KEY(tenant_id,id) REFERENCES purchasing.operations,FOREIGN KEY(tenant_id,source) REFERENCES purchasing.returns);
`);
    for (const table of tables)
      await r.query(
        `SELECT shared_kernel.enable_tenant_rls('purchasing.${table}');REVOKE DELETE,UPDATE ON purchasing.${table} FROM pos_app`,
      );
    await r.query('GRANT UPDATE ON purchasing.suppliers TO pos_app');
  }
  async down(r: QueryRunner) {
    for (const table of [...tables].reverse()) await r.query('DROP TABLE purchasing.' + table);
  }
}
