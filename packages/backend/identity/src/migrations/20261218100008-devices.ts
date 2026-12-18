import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Devices1797562808000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 CREATE TABLE identity.devices(tenant_id uuid,id uuid DEFAULT uuidv7(),outlet_id uuid NOT NULL,register_id uuid NOT NULL,
 public_key text NOT NULL, registered_by uuid NOT NULL REFERENCES identity.users,revoked_at timestamptz,
 PRIMARY KEY(tenant_id,id), FOREIGN KEY(tenant_id,outlet_id,register_id) REFERENCES core.registers);
 CREATE UNIQUE INDEX registered_device ON identity.devices(tenant_id,public_key) WHERE revoked_at IS NULL;
 CREATE UNIQUE INDEX registered_terminal ON identity.devices(tenant_id,register_id) WHERE revoked_at IS NULL;
 CREATE TABLE identity.employee_pins(tenant_id uuid,membership_id uuid,code text NOT NULL,pin_hash text NOT NULL,
 attempts integer NOT NULL DEFAULT 0, locked_until timestamptz,PRIMARY KEY(tenant_id,membership_id),
 UNIQUE(tenant_id,code),FOREIGN KEY(tenant_id,membership_id) REFERENCES core.tenant_memberships);
 CREATE TABLE identity.device_sessions(tenant_id uuid,id uuid DEFAULT uuidv7(),device_id uuid NOT NULL,
 membership_id uuid NOT NULL,validated_at timestamptz NOT NULL DEFAULT now(),ended_at timestamptz,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,device_id) REFERENCES identity.devices,
 FOREIGN KEY(tenant_id,membership_id) REFERENCES core.tenant_memberships);
 CREATE UNIQUE INDEX current_cashier ON identity.device_sessions(tenant_id,device_id) WHERE ended_at IS NULL;
 SELECT shared_kernel.enable_tenant_rls('identity.devices');
 SELECT shared_kernel.enable_tenant_rls('identity.employee_pins');
 REVOKE SELECT ON identity.employee_pins FROM pos_readonly;
 SELECT shared_kernel.enable_tenant_rls('identity.device_sessions');`);
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE identity.device_sessions,identity.employee_pins,identity.devices');
  }
}
