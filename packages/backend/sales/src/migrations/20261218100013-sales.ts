import type { MigrationInterface, QueryRunner } from 'typeorm';
const tables = ['settings', 'register_codes', 'shifts', 'orders', 'order_items'];
export class Sales1797562813000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 CREATE TABLE sales.settings(tenant_id uuid,outlet_id uuid,code text NOT NULL CHECK(code ~ '^[A-Z0-9]{1,8}$'),
 service_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK(service_rate BETWEEN 0 AND 100),tax_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK(tax_rate BETWEEN 0 AND 100),
 tax_included boolean NOT NULL DEFAULT false,max_discount numeric(5,2) NOT NULL DEFAULT 0 CHECK(max_discount BETWEEN 0 AND 100),
 PRIMARY KEY(tenant_id,outlet_id),UNIQUE(tenant_id,code),FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets);
 CREATE TABLE sales.register_codes(tenant_id uuid,outlet_id uuid,register_id uuid,code text NOT NULL CHECK(code ~ '^[A-Z0-9]{1,8}$'),
 PRIMARY KEY(tenant_id,register_id),UNIQUE(tenant_id,outlet_id,code),FOREIGN KEY(tenant_id,outlet_id,register_id) REFERENCES core.registers);
 CREATE TABLE sales.shifts(tenant_id uuid,id uuid,outlet_id uuid NOT NULL,register_id uuid NOT NULL,device_id uuid NOT NULL,business_date date NOT NULL,
 opened_by uuid NOT NULL,opened_at timestamptz NOT NULL,opening_cash numeric(19,4) NOT NULL CHECK(opening_cash>=0),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),closed_by uuid,closed_at timestamptz,counted jsonb,counted_total numeric(19,4),expected numeric(19,4),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,outlet_id,register_id) REFERENCES core.registers,
 FOREIGN KEY(tenant_id,opened_by) REFERENCES core.tenant_memberships,FOREIGN KEY(tenant_id,closed_by) REFERENCES core.tenant_memberships);
 CREATE UNIQUE INDEX one_open_shift ON sales.shifts(tenant_id,register_id) WHERE status='open';
 CREATE TABLE sales.orders(tenant_id uuid,id uuid,shift_id uuid NOT NULL,outlet_id uuid NOT NULL,receipt text NOT NULL,cashier uuid NOT NULL,
 business_date date NOT NULL,occurred_at timestamptz NOT NULL,subtotal numeric(19,4) NOT NULL,line_discount numeric(19,4) NOT NULL,
 order_discount numeric(19,4) NOT NULL,service numeric(19,4) NOT NULL,tax numeric(19,4) NOT NULL,total numeric(19,4) NOT NULL CHECK(total>=0),
 flags text[] NOT NULL DEFAULT '{}',payload jsonb NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,receipt),FOREIGN KEY(tenant_id,shift_id) REFERENCES sales.shifts,
 FOREIGN KEY(tenant_id,cashier) REFERENCES core.tenant_memberships);
 CREATE INDEX orders_by_day ON sales.orders(tenant_id,outlet_id,business_date);
 CREATE TABLE sales.order_items(tenant_id uuid,order_id uuid,id uuid,variant_id uuid NOT NULL,unit_id uuid NOT NULL,factor numeric(19,6) NOT NULL,
 quantity numeric(19,6) NOT NULL,price numeric(19,4) NOT NULL,discount jsonb NOT NULL,net numeric(19,4) NOT NULL,service numeric(19,4) NOT NULL,
 tax numeric(19,4) NOT NULL,total numeric(19,4) NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,order_id) REFERENCES sales.orders,
 FOREIGN KEY(tenant_id,variant_id) REFERENCES catalog.product_variants);`);
    for (const t of tables)
      await r.query('SELECT shared_kernel.enable_tenant_rls($1::regclass)', ['sales.' + t]);
    await r.query('REVOKE UPDATE,DELETE ON sales.orders,sales.order_items FROM pos_app');
  }
  async down(r: QueryRunner) {
    await r.query(
      'DROP TABLE ' +
        [...tables]
          .reverse()
          .map((t) => 'sales.' + t)
          .join(','),
    );
  }
}
