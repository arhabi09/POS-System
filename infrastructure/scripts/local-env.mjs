import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { parseEnv } from 'node:util';

// Ikuti urutan prioritas Compose untuk konfigurasi lokal.
const read = (path) => readFileSync(path, 'utf8');
const config = {
  ...parseEnv(read('.env.example')),
  ...(existsSync('.env') ? parseEnv(read('.env')) : {}),
  ...process.env,
};
function database(role, password) {
  return `postgres://${role}:${encodeURIComponent(password)}@localhost:${config.POSTGRES_PORT}/${encodeURIComponent(config.POSTGRES_DB)}`;
}
const urls = {
  DATABASE_URL: database('pos_app', config.POS_APP_PASSWORD),
  MIGRATOR_DATABASE_URL: database('pos_migrator', config.POS_MIGRATOR_PASSWORD),
  SMTP_URL: `smtp://127.0.0.1:${config.MAILPIT_SMTP_PORT}`,
  REDIS_URL: `redis://localhost:${config.REDIS_PORT}`,
};
for (const app of ['api', 'worker']) {
  const file = `apps/${app}/.env`;
  const contents = read(file + '.example').replace(
    /^(DATABASE_URL|MIGRATOR_DATABASE_URL|REDIS_URL|SMTP_URL)=.*$/gm,
    (_, key) => key + '=' + urls[key],
  );
  try {
    writeFileSync(file, contents, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}
