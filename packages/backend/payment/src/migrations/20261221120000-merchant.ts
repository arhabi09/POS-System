import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Merchant1797836402000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`ALTER TABLE payment.reports ALTER COLUMN evidence DROP NOT NULL,ADD COLUMN review_reason text;
 CREATE TABLE payment.owner_pins(tenant_id uuid,actor uuid,pin_hash text NOT NULL,attempts integer NOT NULL DEFAULT 0,locked_until timestamptz,PRIMARY KEY(tenant_id,actor),FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
 ALTER TABLE payment.method_versions DROP CONSTRAINT method_versions_channel_check,
 ADD CONSTRAINT method_versions_channel_check CHECK(channel IN ('transfer','edc','wallet','qris')),
 ADD COLUMN merchant_name text,ADD COLUMN nmid text,ADD COLUMN city text,ADD COLUMN qr_cipher bytea,
 ADD CHECK(channel<>'qris' OR NOT enabled OR (nmid IS NOT NULL AND qr_cipher IS NOT NULL AND merchant_name IS NOT NULL));
 ALTER TABLE payment.payments DROP CONSTRAINT tender_type,ADD CONSTRAINT tender_type CHECK((method='cash' AND report_id IS NULL) OR
 (method IN ('transfer','edc','wallet','qris') AND report_id IS NOT NULL AND amount>0 AND change=0 AND provider IS NOT NULL AND reference IS NOT NULL));
 SELECT shared_kernel.enable_tenant_rls('payment.owner_pins');
 REVOKE UPDATE,DELETE ON payment.owner_pins FROM pos_app;
 GRANT UPDATE(attempts,locked_until) ON payment.owner_pins TO pos_app;`);
  }
  async down(r: QueryRunner) {
    await r.query(`DROP TABLE payment.owner_pins;
 ALTER TABLE payment.reports DROP COLUMN review_reason,ALTER COLUMN evidence SET NOT NULL;
 ALTER TABLE payment.method_versions DROP CONSTRAINT method_versions_channel_check,
 ADD CONSTRAINT method_versions_channel_check CHECK(channel IN ('transfer','edc','wallet')),
 DROP COLUMN merchant_name,DROP COLUMN nmid,DROP COLUMN city,DROP COLUMN qr_cipher;
 ALTER TABLE payment.payments DROP CONSTRAINT tender_type,ADD CONSTRAINT tender_type CHECK((method='cash' AND report_id IS NULL) OR
 (method IN ('transfer','edc','wallet') AND report_id IS NOT NULL AND amount>0 AND change=0 AND provider IS NOT NULL AND reference IS NOT NULL));`);
  }
}
