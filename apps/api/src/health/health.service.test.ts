import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CHECK_TIMEOUT_MS } from './checks.js';
import { HealthService } from './health.service.js';

const ok = () => Promise.resolve();

describe('HealthService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('melaporkan ok bila semua cek berhasil', async () => {
    const service = new HealthService({ postgres: ok, redis: ok }, '1.2.3');

    await expect(service.check()).resolves.toEqual({
      status: 'ok',
      checks: { postgres: 'up', redis: 'up' },
      version: '1.2.3',
    });
  });

  it('melaporkan degraded dan down bila satu cek melempar', async () => {
    const service = new HealthService(
      { postgres: ok, redis: () => Promise.reject(new Error('ECONNREFUSED')) },
      '1.2.3',
    );

    await expect(service.check()).resolves.toEqual({
      status: 'degraded',
      checks: { postgres: 'up', redis: 'down' },
      version: '1.2.3',
    });
  });

  it('menandai cek yang tidak selesai sebagai down dalam batas waktu 2 detik', async () => {
    const hangs = () => new Promise<void>((resolve) => setTimeout(resolve, 5_000));
    const service = new HealthService({ postgres: hangs, redis: ok }, '1.2.3');

    const pending = service.check();
    await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT_MS);

    await expect(pending).resolves.toMatchObject({
      status: 'degraded',
      checks: { postgres: 'down', redis: 'up' },
    });
    expect(CHECK_TIMEOUT_MS).toBe(2_000);
  });

  it('menjalankan cek secara paralel', async () => {
    const slow = () => new Promise<void>((resolve) => setTimeout(resolve, 1_500));
    const service = new HealthService({ a: slow, b: slow }, '1.2.3');

    const pending = service.check();
    await vi.advanceTimersByTimeAsync(1_500);

    await expect(pending).resolves.toMatchObject({ status: 'ok' });
  });
});
