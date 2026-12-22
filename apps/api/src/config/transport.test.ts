import { it, expect } from 'vitest';
import { loadEnv } from './env.js';
it('requires verified database transport in production', () => {
  const env = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://db/pos',
    REDIS_URL: 'rediss://cache',
  };
  expect(() => loadEnv(env)).toThrow(/DATABASE_URL/);
  const secure = { ...env, DATABASE_URL: env.DATABASE_URL + '?sslmode=verify-full' };
  expect(loadEnv(secure).DATABASE_URL).toBe(secure.DATABASE_URL);
  expect(() => loadEnv({ ...secure, REDIS_URL: 'redis://cache' })).toThrow(/REDIS_URL/);
});
