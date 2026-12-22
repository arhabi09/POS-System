import type { MigrationInterface, QueryRunner } from 'typeorm';
/** Persetujuan selisih kas per shift. Jurnalnya memakai ID baris ini sebagai sumber. */
export class Settlements1798010000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE sales.shift_settlements(tenant_id uuid,id uuid,shift_id uuid NOT NULL,amount numeric(19,4) NOT NULL CHECK(amount<>0),
 reason text NOT NULL CHECK(char_length(reason) BETWEEN 1 AND 250),actor uuid NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,shift_id) REFERENCES sales.shifts,FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
 CREATE INDEX shift_settlements_shift ON sales.shift_settlements(tenant_id,shift_id);`);
    await r.query("SELECT shared_kernel.enable_tenant_rls('sales.shift_settlements')");
    await r.query('REVOKE UPDATE,DELETE ON sales.shift_settlements FROM pos_app');
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE sales.shift_settlements');
  }
}
