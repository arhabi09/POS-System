import type { PlatformDevice, PlatformServer, PlatformShop } from '@pos/contracts';
import { describe, expect, it } from 'vitest';
import { attention, deviceHealth, paginate, workerUp } from './health.js';

const now = Date.parse('2026-12-24T12:00:00Z');
const ago = (minutes: number) => new Date(now - minutes * 60_000);
const usage = { used: 1, limit: 1 };
const shop = (over: Partial<PlatformShop> = {}): PlatformShop => ({
  id: 'a',
  name: 'Toko',
  businessType: 'retail',
  createdAt: ago(9).toISOString(),
  plan: 'Starter',
  state: 'active',
  deadline: new Date(now + 30 * 86_400_000).toISOString(),
  usage: { outlets: usage, staff: usage, devices: usage, products: usage },
  lastActive: null,
  pending: 0,
  failed: 0,
  conflicts: 0,
  invoiceSince: null,
  ...over,
});
const device = (over: Partial<PlatformDevice> = {}): PlatformDevice => ({
  id: 'd',
  shop: 'a',
  shopName: 'Toko',
  outlet: 'Utama',
  register: 'T1',
  registeredAt: '',
  appVersion: null,
  pending: 0,
  failed: 0,
  conflicts: 0,
  lastSync: null,
  reportedAt: null,
  clockSkew: false,
  health: 'online',
  ...over,
});
const server = (over: Partial<PlatformServer> = {}): PlatformServer => ({
  at: '',
  services: [{ name: 'worker', up: true, detail: null }],
  version: '1',
  startedAt: '',
  memory: { used: 1, total: 10 },
  disk: { used: 1, total: 10 },
  load: { used: 0, total: 2 },
  databaseBytes: 0,
  jobs: [],
  errors: [],
  ...over,
});

describe('kondisi perangkat dan worker', () => {
  it('membedakan toko tutup dari perangkat yang hilang', () => {
    expect(deviceHealth(null, now)).toBe('never');
    expect(deviceHealth(ago(14), now)).toBe('online');
    expect(deviceHealth(ago(15), now)).toBe('offline');
    expect(deviceHealth(ago(24 * 60), now)).toBe('late');
  });
  it('menganggap worker mati setelah tiga menit tanpa detak', () => {
    expect(workerUp(null, now)).toBe(false);
    expect(workerUp(ago(2), now)).toBe(true);
    expect(workerUp(ago(3), now)).toBe(false);
  });
});

describe('perlu perhatian', () => {
  it('kosong saat semuanya sehat', () => {
    expect(attention([shop()], [device()], server(), now)).toEqual([]);
  });
  it('mendahulukan yang mendesak', () => {
    const list = attention(
      [
        shop({ state: 'past_due' }),
        shop({ state: 'trialing', deadline: new Date(now + 86_400_000).toISOString() }),
      ],
      [device({ health: 'late' }), device({ failed: 2 })],
      server({
        services: [{ name: 'worker', up: false, detail: null }],
        disk: { used: 96, total: 100 },
        jobs: [{ queue: 'files', waiting: 0, failed: 2, lastFailed: null }],
        errors: [
          {
            method: 'GET',
            route: '/',
            kind: 'E',
            count: 3,
            lastAt: ago(5).toISOString(),
            lastRequest: '',
          },
          {
            method: 'GET',
            route: '/',
            kind: 'E',
            count: 9,
            lastAt: ago(2880).toISOString(),
            lastRequest: '',
          },
        ],
      }),
      now,
    );
    expect(list.map((item) => [item.kind, item.count])).toEqual([
      ['service_down', 1],
      ['disk', 96],
      ['errors', 3],
      ['jobs', 2],
      ['sync_failed', 1],
      ['devices_late', 1],
      ['past_due', 1],
      ['trial_ending', 1],
    ]);
  });
  it('mengabaikan perangkat dari langganan yang sudah berakhir', () => {
    expect(
      attention([shop({ state: 'expired' })], [device({ health: 'late' })], server(), now),
    ).toEqual([]);
  });
});

it('menahan nomor halaman dalam jangkauan', () => {
  expect(paginate([1, 2, 3], 9, 2)).toEqual({ items: [3], total: 3, page: 2, pages: 2 });
  expect(paginate([], 1, 2)).toEqual({ items: [], total: 0, page: 1, pages: 1 });
});
