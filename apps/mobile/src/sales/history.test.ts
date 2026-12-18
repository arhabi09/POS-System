import { expect, it } from 'vitest';
import { eventLabel, filterHistory, syncState, type HistoryRow } from './history';

const row = (receipt: string, state: HistoryRow['state']): HistoryRow => ({
  receipt,
  total: '1000',
  printout: null,
  created: '2026-12-18T01:00:00Z',
  state,
});

it('memetakan status outbox ke status kasir', () => {
  expect(syncState('synced')).toBe('sent');
  expect(syncState('pending')).toBe('device');
  expect(syncState('retry')).toBe('device');
  expect(syncState(null)).toBe('device');
  expect(syncState('rejected')).toBe('failed');
  expect(syncState('conflict')).toBe('conflict');
});

it('menyaring riwayat per status dan nomor struk', () => {
  const rows = [
    row('TOKO-01-0001', 'sent'),
    row('TOKO-01-0002', 'failed'),
    row('TOKO-01-0003', 'device'),
  ];
  expect(filterHistory(rows, 'failed', '').map((r) => r.receipt)).toEqual(['TOKO-01-0002']);
  expect(filterHistory(rows, 'all', 'toko-01-0003').map((r) => r.receipt)).toEqual([
    'TOKO-01-0003',
  ]);
  expect(filterHistory(rows, 'conflict', '')).toEqual([]);
});

it('memberi label event dari nomor struk atau jenisnya', () => {
  expect(eventLabel('sales.order.completed', { receipt: 'TOKO-1' })).toBe('TOKO-1');
  expect(eventLabel('cash.moved', {})).toBe('Kas masuk/keluar');
  expect(eventLabel('x.y', {})).toBe('x.y');
});
