import type { ExecutionContext } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import { RateLimit, clientKey } from './limits.js';

describe('clientKey', () => {
  it('menghitung IPv4 per alamat dan IPv6 per blok /64', () => {
    expect(clientKey('203.0.113.9')).toBe('203.0.113.9');
    expect(clientKey('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(clientKey('2001:db8:1:2::1')).toBe(clientKey('2001:0db8:0001:0002:aaaa:bbbb:cccc:dddd'));
    expect(clientKey('2001:db8:1:2::1')).not.toBe(clientKey('2001:db8:1:3::1'));
    expect(clientKey('::1')).toBe('0:0:0:0');
  });
});

describe('RateLimit', () => {
  const context = (url: string, authorization?: string) => {
    const header = vi.fn();
    const value = {
      switchToHttp: () => ({
        getRequest: () => ({ url, ip: '203.0.113.9', headers: { authorization } }),
        getResponse: () => ({ header }),
      }),
    } as unknown as ExecutionContext;
    return { value, header };
  };
  const memory = () => {
    const counts = new Map<string, number>();
    return {
      eval: (_script: string, _keys: number, key: string) => {
        counts.set(key, (counts.get(key) ?? 0) + 1);
        return Promise.resolve(counts.get(key));
      },
    } as unknown as Redis;
  };
  it('menolak setelah batas alamat dan memberi waktu tunggu', async () => {
    const guard = new RateLimit(memory(), 2, 100);
    const { value, header } = context('/v1/catalog');
    await guard.canActivate(value);
    await guard.canActivate(value);
    await expect(guard.canActivate(value)).rejects.toMatchObject({ status: 429 });
    expect(header).toHaveBeenCalledWith('retry-after', '60');
  });
  it('menghitung tiap sesi terpisah dan melewati pemeriksaan kesehatan', async () => {
    const guard = new RateLimit(memory(), 100, 1);
    const first = context('/v1/catalog', 'Bearer a').value;
    await guard.canActivate(first);
    await expect(guard.canActivate(first)).rejects.toMatchObject({ status: 429 });
    await expect(guard.canActivate(context('/v1/catalog', 'Bearer b').value)).resolves.toBe(true);
    const none = new RateLimit(memory(), 0, 0);
    await expect(none.canActivate(context('/v1/health/live').value)).resolves.toBe(true);
  });
  it('meneruskan request bila Redis mati agar kasir tetap berjalan', async () => {
    const down = { eval: () => Promise.reject(new Error('mati')) } as unknown as Redis;
    await expect(new RateLimit(down, 1, 1).canActivate(context('/v1/catalog').value)).resolves.toBe(
      true,
    );
  });
});
