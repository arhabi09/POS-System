import type { MigrationInterface, QueryRunner } from 'typeorm';
/**
 * HPP yang benar-benar dibalik per baris retur, agar semua laporan memakai angka jurnal yang sama.
 * Baris lama bernilai null dan dihitung dari mutasi jual langsung, seperti saat dibukukan.
 */
export class RefundCost1798020000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`ALTER TABLE sales.refund_items ADD COLUMN cost numeric(19,4) CHECK(cost>=0),
 DROP CONSTRAINT refund_items_condition_check,
 ADD CONSTRAINT refund_items_condition_check CHECK(condition IN ('resellable','damaged','consumed'))`);
  }
  async down(r: QueryRunner) {
    await r.query(`ALTER TABLE sales.refund_items DROP COLUMN cost,
 DROP CONSTRAINT refund_items_condition_check,
 ADD CONSTRAINT refund_items_condition_check CHECK(condition IN ('resellable','damaged'))`);
  }
}
