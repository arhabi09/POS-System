import type { MigrationInterface, QueryRunner } from 'typeorm';
/** Penjualan yang sudah dibayar boleh membuat stok Toko minus dan ditandai untuk ditinjau. */
export class SaleStock1797562818000 implements MigrationInterface {
  async up(r: QueryRunner) {
    const [c] = (await r.query(
      "SELECT conname FROM pg_constraint WHERE conrelid='inventory.inventory_balances'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%physical >= (reserved + damaged)%'",
    )) as { conname: string }[];
    if (c) await r.query(`ALTER TABLE inventory.inventory_balances DROP CONSTRAINT "${c.conname}"`);
    await r.query(
      'ALTER TABLE inventory.inventory_balances ADD CONSTRAINT balance_limits CHECK(reserved>=0 AND damaged>=0 AND target>=minimum AND minimum>=0)',
    );
  }
  async down(r: QueryRunner) {
    await r.query('ALTER TABLE inventory.inventory_balances DROP CONSTRAINT balance_limits');
    await r.query(
      'ALTER TABLE inventory.inventory_balances ADD CHECK(reserved>=0 AND damaged>=0 AND physical>=reserved+damaged AND target>=minimum AND minimum>=0)',
    );
  }
}
