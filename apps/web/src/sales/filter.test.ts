import { describe, expect, it } from 'vitest';
import { filterOrders, shiftDifference, tabCounts, unsettled } from './filter';

const o = (receipt: string, cashier: string, total: string, flags: string[] = []) =>
  ({ id: receipt, receipt, cashier, total, flags, occurredAt: '2026-12-18T02:00:00Z' }) as never;
const orders = [
  o('TOKO-01-0001', 'Dina', '86000'),
  o('TOKO-01-0002', 'Andi', '12000', ['price_review']),
];

describe('transaksi', () => {
  it('menyaring per tab, kasir dan kata kunci', () => {
    expect(
      filterOrders(orders, 'review', '', '').map((x: { receipt: string }) => x.receipt),
    ).toEqual(['TOKO-01-0002']);
    expect(filterOrders(orders, 'done', '', '')).toHaveLength(1);
    expect(filterOrders(orders, 'all', 'Dina', '')).toHaveLength(1);
    expect(filterOrders(orders, 'all', '', '0002')).toHaveLength(1);
    expect(filterOrders(orders, 'all', '', 'Rp86.000')).toHaveLength(1);
    expect(tabCounts(orders)).toEqual({ all: 2, done: 1, review: 1 });
  });

  it('menghitung selisih kas shift', () => {
    expect(shiftDifference({ expected: '100000', countedTotal: '95000' })).toBe(-5000);
    expect(shiftDifference({ expected: null, countedTotal: null })).toBeNull();
  });
  it('membedakan selisih terbuka, disetujui dan shift tanpa hitungan', () => {
    const s = { status: 'closed', expected: '280000', countedTotal: '275000', settled: '0' };
    expect(unsettled(s)).toBe(-5000);
    expect(unsettled({ ...s, settled: '-5000' })).toBe(0);
    expect(unsettled({ ...s, countedTotal: null })).toBeNull();
    expect(unsettled({ ...s, status: 'open', countedTotal: null })).toBe(0);
  });
});
