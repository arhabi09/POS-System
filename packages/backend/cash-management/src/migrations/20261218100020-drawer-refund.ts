import type { MigrationInterface, QueryRunner } from 'typeorm';
export class DrawerRefund1797562820000 implements MigrationInterface {
  async up(r: QueryRunner) {
    const [c] = (await r.query(
      "SELECT conname FROM pg_constraint WHERE conrelid='cash_management.drawer_movements'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%kind%'",
    )) as { conname: string }[];
    if (c)
      await r.query(`ALTER TABLE cash_management.drawer_movements DROP CONSTRAINT "${c.conname}"`);
    await r.query(
      "ALTER TABLE cash_management.drawer_movements ADD CONSTRAINT drawer_kind CHECK(kind IN ('opening','sale','in','out','refund'))",
    );
  }
  async down(r: QueryRunner) {
    await r.query('ALTER TABLE cash_management.drawer_movements DROP CONSTRAINT drawer_kind');
    await r.query(
      "ALTER TABLE cash_management.drawer_movements ADD CHECK(kind IN ('opening','sale','in','out'))",
    );
  }
}
