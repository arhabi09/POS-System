import { describe, expect, it } from 'vitest';
import { axis, delta, hourly, netSales, niceMax, percent, staleDevices } from './metrics';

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

  it('mengelompokkan per jam WIB 07–21', () => {
    // 02.00Z = 09.00 WIB, 23.30Z kemarin = 06.30 WIB (masuk jam 07), 15.00Z = 22.00 WIB (masuk jam 21)
    const sums = hourly(
      day([
        ['2026-12-18T02:00:00Z', '1000'],
        ['2026-12-17T23:30:00Z', '500'],
        ['2026-12-18T15:00:00Z', '200'],
      ]),
    );
    expect(sums).toHaveLength(15);
    expect(sums[2]).toBe(1000);
    expect(sums[0]).toBe(500);
    expect(sums[14]).toBe(200);
  });

  it('membulatkan sumbu dan label', () => {
    expect(niceMax(330000)).toBe(500000);
    expect(niceMax(0)).toBe(100000);
    expect(axis(800000)).toBe('800rb');
    expect(axis(1200000)).toBe('1,2 jt');
  });

  it('menandai perangkat yang belum sinkron', () => {
    const now = Date.parse('2026-12-18T07:00:00Z');
    const list = staleDevices(
      [
        { register: 'A', pending: 0, failed: 0, lastSync: '2026-12-18T06:50:00Z' },
        { register: 'B', pending: 2, failed: 0, lastSync: '2026-12-18T06:59:00Z' },
        { register: 'C', pending: 0, failed: 0, lastSync: '2026-12-18T06:00:00Z' },
        { register: 'D', pending: 0, failed: 0, lastSync: null },
      ],
      now,
    );
    expect(list.map((d) => d.register)).toEqual(['B', 'C', 'D']);
  });
});
