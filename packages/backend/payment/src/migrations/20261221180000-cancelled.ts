import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Cancelled1797836408000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`ALTER TABLE payment.reports ALTER COLUMN order_id DROP NOT NULL,
 ADD CONSTRAINT cancelled_report CHECK ((order_id IS NULL) = (review_reason IS NOT DISTINCT FROM 'cancelled') AND (order_id IS NOT NULL OR evidence IS NOT NULL));
 ALTER TABLE payment.payments ALTER COLUMN order_id DROP NOT NULL,
 ADD CONSTRAINT cancelled_payment CHECK (order_id IS NOT NULL OR method='qris');`);
  }
  async down(r: QueryRunner) {
    await r.query(`ALTER TABLE payment.payments ALTER COLUMN order_id SET NOT NULL, DROP CONSTRAINT cancelled_payment;
 ALTER TABLE payment.reports ALTER COLUMN order_id SET NOT NULL, DROP CONSTRAINT cancelled_report;`);
  }
}
