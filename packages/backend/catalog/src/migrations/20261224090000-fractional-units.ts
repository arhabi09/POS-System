import type { MigrationInterface, QueryRunner } from 'typeorm';
/** Izin jumlah pecahan per satuan. Null berarti belum diatur dan mengikuti kode satuannya. */
export class FractionalUnits1798050000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query('ALTER TABLE catalog.units ADD COLUMN fractional boolean');
  }
  async down(r: QueryRunner) {
    await r.query('ALTER TABLE catalog.units DROP COLUMN fractional');
  }
}
