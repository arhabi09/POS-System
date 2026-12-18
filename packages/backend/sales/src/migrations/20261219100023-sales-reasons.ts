import type { MigrationInterface, QueryRunner } from 'typeorm';
/** Alasan selisih kas saat tutup shift dan serah terima (opsional, maks 250 karakter). */
export class SalesReasons1797562823000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 ALTER TABLE sales.shifts ADD COLUMN close_reason text CHECK(char_length(close_reason) BETWEEN 1 AND 250);
 ALTER TABLE sales.handovers ADD COLUMN reason text CHECK(char_length(reason) BETWEEN 1 AND 250);`);
  }
  async down(r: QueryRunner) {
    await r.query('ALTER TABLE sales.handovers DROP COLUMN reason');
    await r.query('ALTER TABLE sales.shifts DROP COLUMN close_reason');
  }
}
