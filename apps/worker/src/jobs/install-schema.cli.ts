import { installJobsSchema } from './install-schema.js';

const migratorUrl = process.env.MIGRATOR_DATABASE_URL;
if (!migratorUrl) {
  process.stderr.write('MIGRATOR_DATABASE_URL wajib diisi untuk memasang schema jobs.\n');
  process.exit(1);
}

await installJobsSchema(migratorUrl);
process.stdout.write('Schema jobs terpasang.\n');
