import { it, expect } from 'vitest';
import { loadEnv } from './env.js';
it('requires verified database transport in production', () => {
  const env = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://db/pos',
    REDIS_URL: 'rediss://cache',
    TRUST_PROXY: '172.20.0.0/16',
    MFA_ENCRYPTION_KEY: 'a'.repeat(64),
  };
  expect(() => loadEnv(env)).toThrow(/DATABASE_URL/);
  const secure = { ...env, DATABASE_URL: env.DATABASE_URL + '?sslmode=verify-full' };
  expect(loadEnv(secure).DATABASE_URL).toBe(secure.DATABASE_URL);
  expect(() => loadEnv({ ...secure, REDIS_URL: 'redis://cache' })).toThrow(/REDIS_URL/);
  expect(() => loadEnv({ ...secure, TRUST_PROXY: undefined })).toThrow(/TRUST_PROXY/);
  expect(() => loadEnv({ ...secure, MFA_ENCRYPTION_KEY: undefined })).toThrow(/MFA_ENCRYPTION_KEY/);
});
it('hanya menerima alamat proxy yang jelas', () => {
  const base = { DATABASE_URL: 'postgres://x', REDIS_URL: 'redis://x' };
  const read = (TRUST_PROXY: string) => loadEnv({ ...base, TRUST_PROXY }).TRUST_PROXY;
  expect(read('none')).toEqual([]);
  expect(read('10.0.0.2, 2400:cb00::/32')).toEqual(['10.0.0.2', '2400:cb00::/32']);
  for (const value of ['true', '*', '10.0.0.0/0', '10.0.0.0/33', ''])
    expect(() => read(value)).toThrow(/TRUST_PROXY/);
});
