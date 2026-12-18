import { describe, expect, it } from 'vitest';
import {
  axis,
  delta,
  hourly,
  netSales,
  niceMax,
  percent,
  staleDevices,
  untilHour,
} from './metrics';

const day = (orders: [string, string][], refunds = '0') =>
  ({
    shifts: [{ refunds }],
    orders: orders.map(([occurredAt, total]) => ({ occurredAt, total })),
  }) as never;

describe('metrik Beranda', () => {
  it('menghitung penjualan bersih dan perubahan', () => {
    expect(
      netSales(
        day(
          [
            ['2026-12-18T02:00:00Z', '10000'],
            ['2026-12-18T03:00:00Z', '5000'],
          ],
          '2000',
        ),
      ),
    ).toBe(13000);
    expect(delta(110, 100)).toBeCloseTo(10);
    expect(delta(5, 0)).toBeUndefined();
    expect(percent(12.44)).toBe('+12,4%');
    expect(percent(-3.1)).toBe('−3,1%');
  });

  it('mengelompokkan per jam WIB 07–21 dan membaca format Postgres', () => {
    // 02.00Z = 09.00 WIB; 23.30Z kemarin = 06.30 WIB dan 15.00Z = 22.00 WIB di luar grafik
    const sums = hourly(
      day([
        ['2026-12-18T02:00:00Z', '1000'],
        ['2026-12-17T23:30:00Z', '500'],
        ['2026-12-18 22:00:00+07', '200'],
      ]),
    );
    expect(sums).toHaveLength(15);
    expect(sums[2]).toBe(1000);
    expect(sums.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(hourly(day([['2026-12-18 10:15:00.5+07', '700']]))[3]).toBe(700);
  });

  it('membandingkan kemarin sampai jam yang sama', () => {
    const y = day([
      ['2026-12-17T02:00:00Z', '1000'],
      ['2026-12-17T10:00:00Z', '3000'],
    ]);
    expect(untilHour(y, 12)).toEqual({ count: 1, total: 1000 });
  });

  it('membulatkan sumbu dan label', () => {
    expect(niceMax(330000)).toBe(500000);
    expect(niceMax(0)).toBe(100000);
    expect(axis(800000)).toBe('800rb');
    expect(axis(1200000)).toBe('1,2 jt');
  });

  it('memakai status perangkat dari server', () => {
    const list = staleDevices([
      { register: 'A', stale: false, pending: 0, failed: 0 },
      { register: 'B', stale: false, pending: 2, failed: 0 },
      { register: 'C', stale: true, pending: 0, failed: 0 },
    ]);
    expect(list.map((d) => d.register)).toEqual(['B', 'C']);
  });
});
