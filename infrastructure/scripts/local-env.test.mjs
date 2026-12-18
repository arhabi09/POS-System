import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { test } from 'node:test';
import { parseEnv } from 'node:util';

test('konfigurasi awal mengikuti Compose dan mempertahankan perubahan lokal', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'pos-env-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const read = (file) => readFileSync(join(cwd, file), 'utf8');
  const run = (env = {}) =>
    execFileSync(process.execPath, [resolve('infrastructure/scripts/local-env.mjs')], { cwd, env });
  for (const dir of ['', 'apps/api', 'apps/worker']) {
    mkdirSync(join(cwd, dir), { recursive: true });
    copyFileSync(join(dir, '.env.example'), join(cwd, dir, '.env.example'));
  }
  run();
  for (const file of ['apps/api/.env', 'apps/worker/.env'])
    assert.equal(read(file), read(file + '.example'));
  writeFileSync(join(cwd, 'apps/worker/.env'), 'keep');
  rmSync(join(cwd, 'apps/api/.env'));
  writeFileSync(join(cwd, '.env'), 'POSTGRES_PORT=5444\nREDIS_PORT=6380\nPOS_APP_PASSWORD="a@#/%"');
  run({ POSTGRES_PORT: '5555', MAILPIT_SMTP_PORT: '2525' });
  const api = parseEnv(read('apps/api/.env'));
  assert.equal(api.DATABASE_URL, 'postgres://pos_app:a%40%23%2F%25@localhost:5555/pos');
  assert.equal(api.SMTP_URL, 'smtp://127.0.0.1:2525');
  assert.equal(api.REDIS_URL, 'redis://localhost:6380');
  assert.equal(api.MIGRATOR_DATABASE_URL, undefined);
  assert.equal(read('apps/worker/.env'), 'keep');
});
