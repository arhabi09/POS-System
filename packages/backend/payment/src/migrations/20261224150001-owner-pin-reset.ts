import type { MigrationInterface, QueryRunner } from 'typeorm';
/** Pemilik dapat mengganti PIN pembayaran setelah konfirmasi kode email. */
export class OwnerPinReset1798124400001 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query('GRANT UPDATE(pin_hash) ON payment.owner_pins TO pos_app');
  }
  async down(r: QueryRunner) {
    await r.query('REVOKE UPDATE(pin_hash) ON payment.owner_pins FROM pos_app');
  }
}
