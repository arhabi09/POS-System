import type { MigrationInterface, QueryRunner } from 'typeorm';
export class PurchaseFiles1797836410000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(
      "ALTER TABLE file_storage.files DROP CONSTRAINT files_module_check, ADD CONSTRAINT files_module_check CHECK(module IN ('payment','purchasing'))",
    );
  }
  async down(r: QueryRunner) {
    await r.query(
      "ALTER TABLE file_storage.files DROP CONSTRAINT files_module_check, ADD CONSTRAINT files_module_check CHECK(module='payment')",
    );
  }
}
