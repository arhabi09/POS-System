import { describe, expect, it } from 'vitest';

import { loadEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgres://pos_app:pos_app_local@localhost:5432/pos',
  REDIS_URL: 'redis://localhost:6379',
};

describe('loadEnv', () => {
  it('memakai nilai bawaan untuk PORT, LOG_LEVEL, NODE_ENV dan APP_VERSION', () => {
    const env = loadEnv(base);
    expect(env.PORT).toBe(3000);
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.NODE_ENV).toBe('development');
    expect(env.APP_VERSION).toBe('0.0.0');
  });

  it('mengubah PORT menjadi angka', () => {
    expect(loadEnv({ ...base, PORT: '4100' }).PORT).toBe(4100);
  });

  it('melempar error yang menyebut DATABASE_URL bila hilang', () => {
    expect(() => loadEnv({ REDIS_URL: base.REDIS_URL })).toThrow(/DATABASE_URL/);
  });

  it('melempar error yang menyebut REDIS_URL bila hilang', () => {
    expect(() => loadEnv({ DATABASE_URL: base.DATABASE_URL })).toThrow(/REDIS_URL/);
  });

  it('menolak PORT bukan angka', () => {
    expect(() => loadEnv({ ...base, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('menolak LOG_LEVEL di luar daftar', () => {
    expect(() => loadEnv({ ...base, LOG_LEVEL: 'verbose' })).toThrow(/LOG_LEVEL/);
  });
});
