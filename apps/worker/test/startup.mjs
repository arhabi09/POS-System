// Dijalankan di CI setelah pnpm dev pada database khusus pengujian.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { PgBoss } from 'pg-boss';

async function waitFor(name, probe) {
  const deadline = Date.now() + 120_000;
  let lastError;
  while (Date.now() < deadline) {
    try {
      await probe();
      process.stdout.write(name + ' siap\n');
      return;
    } catch (error) {
      lastError = error;
    }
    await delay(1500);
  }
  throw new Error('Batas waktu terlewati untuk ' + name, { cause: lastError });
}
async function get(port, path) {
  const response = await fetch(`http://localhost:${port}${path}`, {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200);
  return response;
}

const boss = new PgBoss({
  connectionString: process.env.DATABASE_URL,
  schema: 'jobs',
  migrate: false,
  createSchema: false,
  schedule: false,
  supervise: false,
});
await boss.start();
try {
  const id = await boss.send('maintenance', { tenantId: crypto.randomUUID() });
  assert.ok(id);
  await Promise.all([
    waitFor('worker', async () => {
      const job = await boss.getJobById('maintenance', id);
      assert.equal(job?.state, 'completed');
    }),
    waitFor('API', async () => {
      const response = await get(3000, '/v1/health');
      const { data, requestId } = await response.json();
      assert.ok(requestId);
      assert.equal(response.headers.get('x-request-id'), requestId);
      assert.equal(data.status, 'ok');
      assert.deepEqual(data.checks, { postgres: 'up', redis: 'up' });
    }),
    waitFor('web', async () => {
      assert.match(await (await get(5173, '/')).text(), /src\/main.tsx/);
      assert.match(await (await get(5173, '/src/main.tsx')).text(), /RouterProvider/);
    }),
    waitFor('konsol platform', async () => {
      assert.match(await (await get(5174, '/')).text(), /src\/main.tsx/);
    }),
    waitFor('Metro Android', async () => {
      assert.equal(await (await get(8081, '/status')).text(), 'packager-status:running');
    }),
  ]);
} finally {
  await boss.stop();
}
