import { describe, expect, it } from 'vitest';

import { loadEnv } from './env.js';

const base = { DATABASE_URL: 'postgres://pos_app:pos_app_local@localhost:5432/pos' };

describe('loadEnv', () => {
  it('memakai nilai bawaan untuk SHUTDOWN_TIMEOUT_MS, LOG_LEVEL dan NODE_ENV', () => {
    const env = loadEnv(base);
    expect(env.SHUTDOWN_TIMEOUT_MS).toBe(30_000);
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.NODE_ENV).toBe('development');
  });

  it('mengubah SHUTDOWN_TIMEOUT_MS menjadi angka', () => {
    expect(loadEnv({ ...base, SHUTDOWN_TIMEOUT_MS: '5000' }).SHUTDOWN_TIMEOUT_MS).toBe(5000);
  });

  it('melempar error yang menyebut DATABASE_URL bila hilang', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL/);
  });

  it('menolak SHUTDOWN_TIMEOUT_MS bukan angka', () => {
    expect(() => loadEnv({ ...base, SHUTDOWN_TIMEOUT_MS: 'abc' })).toThrow(/SHUTDOWN_TIMEOUT_MS/);
  });

  it('menolak LOG_LEVEL di luar daftar', () => {
    expect(() => loadEnv({ ...base, LOG_LEVEL: 'verbose' })).toThrow(/LOG_LEVEL/);
  });

  it('tidak membaca MIGRATOR_DATABASE_URL', () => {
    expect(loadEnv({ ...base, MIGRATOR_DATABASE_URL: 'x' })).not.toHaveProperty(
      'MIGRATOR_DATABASE_URL',
    );
  });
});
