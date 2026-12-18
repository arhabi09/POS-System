import type { MigrationInterface, QueryRunner } from 'typeorm';

const schemas = [
  'core',
  'identity',
  'authorization',
  'subscription',
  'catalog',
  'pricing',
  'inventory',
  'purchasing',
  'sales',
  'fnb',
  'production',
  'payment',
  'cash_management',
  'accounting',
  'fixed_assets',
  'customer',
  'audit',
  'sync',
  'reporting',
  'notification',
  'file_storage',
];

export class Foundation1797557400000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    for (const schema of schemas) {
      await runner.query(`CREATE SCHEMA "${schema}"`);
      await runner.query(`GRANT USAGE ON SCHEMA "${schema}" TO pos_app, pos_readonly`);
    }
    await runner.query('GRANT USAGE ON SCHEMA shared_kernel TO pos_app, pos_readonly');
    for (const extension of ['pgcrypto', 'pg_trgm']) {
      await runner.query(`CREATE EXTENSION "${extension}" WITH SCHEMA shared_kernel`);
    }
    // Grant hanya setelah policy aktif. Tabel global membutuhkan grant eksplisit.
    await runner.query(`
    CREATE FUNCTION shared_kernel.enable_tenant_rls(target regclass) RETURNS void
    LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
    BEGIN
      EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', target);
      EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', target);
      EXECUTE format($policy$
        CREATE POLICY tenant_isolation ON %s
        USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
        WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      $policy$, target);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO pos_app', target);
      EXECUTE format('GRANT SELECT ON %s TO pos_readonly', target);
    END $$`);
    await runner.query(
      'REVOKE ALL ON FUNCTION shared_kernel.enable_tenant_rls(regclass) FROM PUBLIC',
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP FUNCTION shared_kernel.enable_tenant_rls(regclass)');
    await runner.query('DROP EXTENSION pgcrypto, pg_trgm');
    await runner.query('REVOKE USAGE ON SCHEMA shared_kernel FROM pos_app, pos_readonly');
    for (const schema of schemas) await runner.query(`DROP SCHEMA "${schema}" RESTRICT`);
  }
}
