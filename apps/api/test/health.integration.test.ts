import { dataEnvelope, healthResponseSchema } from '@pos/contracts';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer, type StartedRedisContainer } from '@testcontainers/redis';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { resolve } from 'node:path';
import { Wait } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.factory.js';
import { loadEnv } from '../src/config/env.js';
import { HealthModule } from '../src/health/health.module.js';

const initDir = resolve(import.meta.dirname, '../../../infrastructure/docker/postgres/init');
const envelope = dataEnvelope(healthResponseSchema);

describe('GET /v1/health (Postgres dan Redis sungguhan)', () => {
  let postgres: StartedPostgreSqlContainer;
  let redis: StartedRedisContainer;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    [postgres, redis] = await Promise.all([
      new PostgreSqlContainer('postgres:18-alpine')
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
        // Postgres restart setelah init; tunggu sampai siap menerima koneksi untuk kedua kalinya.
        .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/, 2))
        .start(),
      new RedisContainer('redis:8-alpine').start(),
    ]);

    const env = loadEnv({
      NODE_ENV: 'test',
      LOG_LEVEL: 'fatal',
      APP_VERSION: '9.9.9',
      DATABASE_URL: `postgres://pos_app:pos_app_local@${postgres.getHost()}:${String(postgres.getPort())}/pos`,
      REDIS_URL: redis.getConnectionUrl(),
    });
    app = await createApp(env, { extraImports: [HealthModule.register(env)] });
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
    await Promise.allSettled([postgres.stop(), redis.stop()]);
  });

  it('menjawab 200 dengan envelope sukses saat Postgres dan Redis hidup', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/health' });

    expect(res.statusCode).toBe(200);
    const body = envelope.parse(res.json());
    expect(body.data).toEqual({
      status: 'ok',
      checks: { postgres: 'up', redis: 'up' },
      version: '9.9.9',
    });
  });

  it('menjawab 503 degraded dengan redis down setelah container Redis dihentikan', async () => {
    await redis.stop();

    const started = Date.now();
    const res = await app.inject({ method: 'GET', url: '/v1/health' });

    expect(Date.now() - started).toBeLessThan(4_000);
    expect(res.statusCode).toBe(503);
    const body = envelope.parse(res.json());
    expect(body.data.status).toBe('degraded');
    expect(body.data.checks).toEqual({ postgres: 'up', redis: 'down' });
  });
});
