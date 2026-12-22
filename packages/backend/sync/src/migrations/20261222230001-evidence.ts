import type { MigrationInterface, QueryRunner } from 'typeorm';
/** Alasan penolakan, agar event yang tidak diposting dapat ditinjau di dashboard. */
export class SyncEvidence1798010000001 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query('ALTER TABLE sync.conflicts ADD COLUMN message text');
  }
  async down(r: QueryRunner) {
    await r.query('ALTER TABLE sync.conflicts DROP COLUMN message');
  }
}
