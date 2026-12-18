import { migrate } from './migrate.js';
const url = process.env.MIGRATOR_DATABASE_URL;
if (!url) throw new Error('MIGRATOR_DATABASE_URL wajib diisi.');
await migrate(url, process.argv[2] ?? '', process.env.NODE_ENV);
