import { statfs } from 'node:fs/promises';
import { cpus, freemem, loadavg, totalmem } from 'node:os';
import type { PlatformServer } from '@pos/contracts';
import { records, workerUp } from '@pos/backend-platform';
import type { Redis } from 'ioredis';
import type { DataSource } from 'typeorm';
import { runCheck } from '../health/checks.js';

async function disk() {
  try {
    const { blocks, bavail, bsize } = await statfs('/');
    return { used: (blocks - bavail) * bsize, total: blocks * bsize };
  } catch {
    return null;
  }
}
/** Kondisi proses API dan mesinnya beserta layanan pendukung. */
export async function serverHealth(
  source: DataSource,
  redis: Redis,
  version: string,
): Promise<PlatformServer> {
  const now = Date.now();
  const [data, storage, cache] = await Promise.all([
    records(source.manager),
    disk(),
    runCheck(async () => {
      await redis.ping();
    }).then(
      () => true,
      () => false,
    ),
  ]);
  return {
    at: new Date(now).toISOString(),
    services: [
      { name: 'api', up: true, detail: version },
      // Permintaan ini sendiri tidak akan sampai di sini bila database mati.
      { name: 'postgres', up: true, detail: null },
      { name: 'redis', up: cache, detail: null },
      {
        name: 'worker',
        up: workerUp(data.workerBeat, now),
        detail: data.workerBeat?.toISOString() ?? null,
      },
    ],
    version,
    startedAt: new Date(now - process.uptime() * 1000).toISOString(),
    memory: { used: totalmem() - freemem(), total: totalmem() },
    disk: storage,
    load: { used: loadavg()[0] ?? 0, total: cpus().length },
    databaseBytes: data.databaseBytes,
    jobs: data.jobs,
    errors: data.errors,
  };
}
