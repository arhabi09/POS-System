import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../config/env.js';
import { errorKind } from '../http/app-exception.filter.js';
import { errorSink } from './error-sink.js';
import { allowlist } from './guard.js';

describe('allowlist konsol', () => {
  it('membuka semua alamat hanya bila daftar kosong', () => {
    expect(allowlist(undefined)('198.51.100.1')).toBe(true);
    expect(allowlist([])('198.51.100.1')).toBe(true);
  });
  it('mencocokkan IP, CIDR, IPv6 dan IPv4 yang dibungkus IPv6', () => {
    const allowed = allowlist(['203.0.113.4', '10.0.0.0/8', '2001:db8::/32']);
    for (const ip of ['203.0.113.4', '10.9.8.7', '2001:db8::1', '::ffff:10.1.1.1'])
      expect(allowed(ip)).toBe(true);
    for (const ip of ['203.0.113.5', '11.0.0.1', '2001:db9::1', '::ffff:11.1.1.1'])
      expect(allowed(ip)).toBe(false);
  });
  it('menolak daftar yang salah tulis saat API dimulai', () => {
    const env = { DATABASE_URL: 'x', REDIS_URL: 'x' };
    expect(() => loadEnv({ ...env, ADMIN_ALLOWED_IPS: 'kantor' })).toThrow(/ADMIN_ALLOWED_IPS/);
  });
});

describe('catatan error', () => {
  it('memakai kode atau nama kelas dan membuang teks bebas', () => {
    expect(errorKind(Object.assign(new Error('rahasia'), { code: '23505' }))).toBe('23505');
    expect(errorKind(new TypeError('rahasia'))).toBe('TypeError');
    expect(errorKind({ code: 'gagal untuk 0812-xxx', name: 'dua kata' })).toBe('Error');
    expect(errorKind(null)).toBe('Error');
  });
  it('membatasi pencatatan bersamaan dan diam saat database belum tersambung', () => {
    const query = vi.fn(() => new Promise(() => undefined));
    const event = { method: 'GET', route: '/', kind: 'Error', request: '1' };
    const source = (isInitialized: boolean) =>
      ({ isInitialized, manager: { query } }) as unknown as DataSource;
    errorSink(source(false), vi.fn())(event);
    expect(query).not.toHaveBeenCalled();
    const sink = errorSink(source(true), vi.fn());
    for (let i = 0; i < 9; i += 1) sink(event);
    expect(query).toHaveBeenCalledTimes(5);
  });
});
