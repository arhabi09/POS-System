import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Workspaces1797562802000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`

CREATE TABLE core.tenants(
 id uuid PRIMARY KEY,name text NOT NULL,business_type text NOT NULL CHECK(business_type IN ('retail','fnb','hybrid')),
 timezone text NOT NULL DEFAULT 'Asia/Jakarta',currency text NOT NULL DEFAULT 'IDR',
 status text NOT NULL DEFAULT 'onboarding',created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE core.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.tenants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON core.tenants USING(id=nullif(current_setting('app.tenant_id',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON core.tenants TO pos_app;
GRANT SELECT ON core.tenants TO pos_readonly;
CREATE TABLE core.tenant_settings(tenant_id uuid PRIMARY KEY REFERENCES core.tenants,
 negative_stock_mode text DEFAULT 'block',costing_method text DEFAULT 'moving_average',decimal_places int DEFAULT 0,
 fiscal_year_start_month int DEFAULT 1,date_format text DEFAULT 'DD/MM/YYYY',locale text DEFAULT 'id-ID');
CREATE TABLE core.outlets(tenant_id uuid REFERENCES core.tenants,id uuid DEFAULT uuidv7(),name text NOT NULL,
 is_primary boolean DEFAULT true,PRIMARY KEY(tenant_id,id));
CREATE TABLE core.warehouses(tenant_id uuid,id uuid DEFAULT uuidv7(),outlet_id uuid NOT NULL,name text NOT NULL,
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,outlet_id),FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets);
CREATE TABLE core.tenant_memberships(tenant_id uuid REFERENCES core.tenants,id uuid DEFAULT uuidv7(),user_id uuid NOT NULL REFERENCES identity.users,
 display_name text NOT NULL,is_primary_owner boolean NOT NULL DEFAULT false,is_owner boolean NOT NULL DEFAULT false,
 status text NOT NULL DEFAULT 'active',permissions_version int NOT NULL DEFAULT 1,joined_at timestamptz DEFAULT now(),
 PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,user_id),CHECK(NOT is_primary_owner OR (is_owner AND status='active')));
CREATE UNIQUE INDEX primary_owner ON core.tenant_memberships(tenant_id) WHERE is_primary_owner;
CREATE INDEX ON core.tenant_memberships(user_id);
CREATE TABLE core.member_outlet_access(tenant_id uuid,membership_id uuid,outlet_id uuid,PRIMARY KEY(tenant_id,membership_id,outlet_id),
 FOREIGN KEY(tenant_id,membership_id) REFERENCES core.tenant_memberships,FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets);
CREATE TABLE core.tenant_invitations(tenant_id uuid,token_hash text,email text NOT NULL,role text NOT NULL,outlet_id uuid NOT NULL,
 expires_at timestamptz DEFAULT now()+interval '72 hours',accepted_at timestamptz, PRIMARY KEY(tenant_id,token_hash),
 FOREIGN KEY(tenant_id,outlet_id) REFERENCES core.outlets);
CREATE TABLE core.directory(user_id uuid REFERENCES identity.users,workspace_id uuid REFERENCES core.tenants,request_id uuid NOT NULL,
 PRIMARY KEY(user_id,workspace_id),UNIQUE(user_id,request_id));
ALTER TABLE core.directory ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.directory FORCE ROW LEVEL SECURITY;
CREATE POLICY own_directory ON core.directory USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
GRANT SELECT,INSERT ON core.directory TO pos_app;
SELECT shared_kernel.enable_tenant_rls('core.tenant_settings');
SELECT shared_kernel.enable_tenant_rls('core.outlets');
SELECT shared_kernel.enable_tenant_rls('core.warehouses');
SELECT shared_kernel.enable_tenant_rls('core.tenant_memberships');
SELECT shared_kernel.enable_tenant_rls('core.member_outlet_access');
SELECT shared_kernel.enable_tenant_rls('core.tenant_invitations');
`);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
DROP TABLE core.directory,core.tenant_invitations,core.member_outlet_access,core.tenant_memberships,core.warehouses,core.outlets,core.tenant_settings,core.tenants;`);
  }
}
