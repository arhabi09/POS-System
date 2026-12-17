import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Writable } from 'node:stream';

import { createApp, type CreateAppOptions } from '../app.factory.js';
import { loadEnv } from '../config/env.js';

export function testEnv(overrides: Record<string, string> = {}) {
  return loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgres://test',
    REDIS_URL: 'redis://test',
    ...overrides,
  });
}

/** Stream memori untuk menangkap baris log pino sebagai objek. */
export class LogCapture extends Writable {
  readonly chunks: string[] = [];

  override _write(chunk: Buffer, _encoding: BufferEncoding, callback: () => void): void {
    this.chunks.push(chunk.toString('utf8'));
    callback();
  }

  get raw(): string {
    return this.chunks.join('');
  }

  get lines(): Record<string, unknown>[] {
    return this.raw
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  }
}

/** Membuat app siap `inject()` dengan modul uji; tanpa HealthModule dan tanpa database. */
export async function createTestApp(
  options: CreateAppOptions = {},
): Promise<{ app: NestFastifyApplication; logs: LogCapture }> {
  const logs = new LogCapture();
  const app = await createApp(testEnv(), { logStream: logs, ...options });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return { app, logs };
}
