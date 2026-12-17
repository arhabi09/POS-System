import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { NestFactory } from '@nestjs/core';
import type { INestApplicationContext, LoggerService } from '@nestjs/common';
import type { NestApplicationContextOptions } from '@nestjs/common/interfaces/nest-application-context-options.interface.js';
import { resolve } from 'node:path';
import pg from 'pg';
import { Wait } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadEnv } from '../src/config/env.js';
import { installJobsSchema } from '../src/jobs/install-schema.js';
import { JobRunner } from '../src/jobs/job-runner.js';
import { QUEUES } from '../src/jobs/queues.js';
import { WorkerModule } from '../src/worker.module.js';

const initDir = resolve(import.meta.dirname, '../../../infrastructure/docker/postgres/init');

class CaptureLogger implements LoggerService {
  readonly lines: string[] = [];
  log(message: unknown): void {
    this.lines.push(String(message));
  }
  error(): void {}
  warn(): void {}
}

async function waitFor(check: () => Promise<boolean> | boolean, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('waitFor: kondisi tidak terpenuhi tepat waktu');
}

describe('worker dan schema jobs (Postgres sungguhan)', () => {
  let postgres: StartedPostgreSqlContainer;
  let migratorUrl: string;
  let appUrl: string;
  const apps: INestApplicationContext[] = [];

  async function startWorker(logger?: LoggerService): Promise<INestApplicationContext> {
    const env = loadEnv({ NODE_ENV: 'test', LOG_LEVEL: 'fatal', DATABASE_URL: appUrl });
    // Positif palsu: opsi Nest adalah interface literal biasa, bukan instance kelas.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
    const options: NestApplicationContextOptions = { logger: logger ?? false };
    const app = await NestFactory.createApplicationContext(WorkerModule.register(env), options);
    apps.push(app);
    return app;
  }

  async function jobState(id: string, queue: string): Promise<string | undefined> {
    const client = new pg.Client({ connectionString: migratorUrl });
    await client.connect();
    try {
      const res = await client.query<{ state: string }>(
        'SELECT state FROM jobs.job WHERE id = $1 AND name = $2',
        [id, queue],
      );
      return res.rows[0]?.state;
    } finally {
      await client.end();
    }
  }

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:18-alpine')
      .withDatabase('pos')
      .withUsername('postgres')
      .withPassword('postgres')
      .withEnvironment({
        POS_APP_PASSWORD: 'pos_app_local',
        POS_MIGRATOR_PASSWORD: 'pos_migrator_local',
        POS_READONLY_PASSWORD: 'pos_readonly_local',
        POS_MAINTENANCE_PASSWORD: 'pos_maintenance_local',
      })
      .withBindMounts([{ source: initDir, target: '/docker-entrypoint-initdb.d', mode: 'ro' }])
      .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/, 2))
      .start();
    const hostPort = `${postgres.getHost()}:${String(postgres.getPort())}`;
    migratorUrl = `postgres://pos_migrator:pos_migrator_local@${hostPort}/pos`;
    appUrl = `postgres://pos_app:pos_app_local@${hostPort}/pos`;
    await installJobsSchema(migratorUrl);
  });

  afterAll(async () => {
    await Promise.allSettled(apps.map((app) => app.close()));
    await postgres.stop();
  });

  it('installJobsSchema dua kali berturut-turut tanpa error', async () => {
    await expect(installJobsSchema(migratorUrl)).resolves.toBeUndefined();
    await expect(installJobsSchema(migratorUrl)).resolves.toBeUndefined();
  });

  it('pos_app tidak punya hak CREATE di schema jobs tetapi punya USAGE', async () => {
    const client = new pg.Client({ connectionString: appUrl });
    await client.connect();
    try {
      const res = await client.query<{ usage: boolean; create: boolean }>(
        `SELECT has_schema_privilege('pos_app', 'jobs', 'USAGE') AS usage,
                has_schema_privilege('pos_app', 'jobs', 'CREATE') AS create`,
      );
      expect(res.rows[0]).toEqual({ usage: true, create: false });
      await expect(client.query('CREATE TABLE jobs.intruder (id int)')).rejects.toThrow(
        /permission denied/,
      );
    } finally {
      await client.end();
    }
  });

  it('worker mengirim job ke maintenance dan handler heartbeat dipanggil', async () => {
    const logger = new CaptureLogger();
    const app = await startWorker(logger);
    const id = await app.get(JobRunner).client.send(QUEUES.maintenance, { tenantId: 't1' });

    await waitFor(() => logger.lines.some((line) => line === `heartbeat ${String(id)}`));
    await app.close();
  });

  it('job yang sedang berjalan saat app.close() ditunggu sampai selesai', async () => {
    const app = await startWorker();
    const runner = app.get(JobRunner);
    let started = false;
    let finished = false;
    await runner.register(QUEUES.notifications, async () => {
      started = true;
      await new Promise((r) => setTimeout(r, 500));
      finished = true;
    });
    // Handler didaftarkan setelah start; pastikan sudah terpasang sebelum mengirim.
    const id = await runner.client.send(QUEUES.notifications, { tenantId: 't1' });
    await waitFor(() => started);

    await app.close();

    expect(finished).toBe(true);
    expect(await jobState(String(id), QUEUES.notifications)).toBe('completed');
  });

  it('job yang dikirim saat worker mati diproses setelah worker baru menyala', async () => {
    const sender = await startWorker();
    const id = await sender.get(JobRunner).client.send(QUEUES.imports, { tenantId: 't1' });
    await sender.close();
    expect(await jobState(String(id), QUEUES.imports)).toBe('created');

    const worker = await startWorker();
    let seen = false;
    await worker.get(JobRunner).register(QUEUES.imports, () => {
      seen = true;
      return Promise.resolve();
    });
    await waitFor(() => seen);
    await waitFor(async () => (await jobState(String(id), QUEUES.imports)) === 'completed');
    await worker.close();
  });
});
