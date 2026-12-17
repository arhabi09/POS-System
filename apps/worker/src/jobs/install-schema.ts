import { PgBoss } from 'pg-boss';

import { QUEUES } from './queues.js';

export const JOBS_SCHEMA = 'jobs';

function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

/**
 * Membuat schema `jobs` (milik pengguna migrator), menjalankan migrasi pg-boss, membuat antrean
 * tetap, lalu memberi `appRole` hak DML saja. Role aplikasi tidak pernah mendapat hak DDL.
 * Idempoten: aman dijalankan berulang.
 */
export async function installJobsSchema(migratorUrl: string, appRole = 'pos_app'): Promise<void> {
  const boss = new PgBoss({
    connectionString: migratorUrl,
    schema: JOBS_SCHEMA,
    migrate: true,
    createSchema: true,
    // Installer hanya memasang struktur; tidak menjalankan pemeliharaan atau penjadwalan.
    supervise: false,
    schedule: false,
  });
  boss.on('error', () => undefined);
  await boss.start();
  try {
    for (const queue of Object.values(QUEUES)) {
      await boss.createQueue(queue);
    }
    const schema = quoteIdent(JOBS_SCHEMA);
    const role = quoteIdent(appRole);
    const db = boss.getDb();
    for (const sql of [
      `GRANT USAGE ON SCHEMA ${schema} TO ${role}`,
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${schema} TO ${role}`,
      `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${schema} TO ${role}`,
      `ALTER DEFAULT PRIVILEGES IN SCHEMA ${schema} GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${role}`,
      `ALTER DEFAULT PRIVILEGES IN SCHEMA ${schema} GRANT USAGE, SELECT ON SEQUENCES TO ${role}`,
    ]) {
      await db.executeSql(sql);
    }
  } finally {
    await boss.stop({ graceful: true, timeout: 5000 });
  }
}
