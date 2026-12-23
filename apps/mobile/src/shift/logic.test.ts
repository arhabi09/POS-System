import { expect, it } from 'vitest';
import {
  countedPayload,
  countedTotal,
  countReason,
  endedShift,
  needsApproval,
  shiftName,
  shiftRecap,
} from './logic';

it('menamai shift dari jam buka WIB', () => {
  expect(shiftName('2026-12-17T00:02:00Z', 'id')).toBe('Pagi'); // 07.02 WIB
  expect(shiftName('2026-12-17T06:00:00Z', 'id')).toBe('Siang'); // 13.00 WIB
  expect(shiftName('2026-12-17T09:30:00Z', 'id')).toBe('Sore'); // 16.30 WIB
  expect(shiftName('2026-12-17T13:00:00Z', 'en')).toBe('Night'); // 20.00 WIB
});

it('menghitung total pecahan dan kebutuhan persetujuan', () => {
  const count = { '100000': '8', '20000': '9', '500': '0' };
  expect(countedTotal(count)).toBe(980000);
  expect(countedPayload(count)).toEqual({ '100000': '8', '20000': '9' });
  expect(needsApproval(2085000, 2140000, '20000')).toBe(true);
  expect(needsApproval(2130000, 2140000, '20000')).toBe(false);
  expect(needsApproval(1, 0, undefined)).toBe(true);
});

it('mengenali shift yang ditutup server hanya setelah semua event terkirim', () => {
  const local = { id: 'a' };
  expect(endedShift(local, 0, null)).toBe('a');
  expect(endedShift(local, 0, { id: 'b' })).toBe('a');
  expect(endedShift(local, 0, { id: 'a' })).toBeUndefined();
  expect(endedShift(local, 1, null)).toBeUndefined();
  expect(endedShift(null, 0, null)).toBeUndefined();
});

it('menghitung kas dari server dan perangkat tepat sekali', () => {
  const recap = shiftRecap(
    '200000',
    [
      { id: 'jual', kind: 'sale', amount: '90000' },
      { id: 'meja', kind: 'sale', amount: '50000' },
      { id: 'campur', kind: 'sale', amount: '10000' },
      { id: 'campur', kind: 'edc', amount: '15000' },
      { id: 'setor', kind: 'out', amount: '40000' },
      { id: 'retur', kind: 'refund', amount: '5000' },
      { id: 'retur', kind: 'returned', amount: '5000' },
    ],
    [
      { id: 'jual', kind: 'sale', amount: '90000' },
      { id: 'campur', kind: 'sale', amount: '10000' },
      { id: 'campur', kind: 'transfer', amount: '15000' },
      { id: 'tertunda', kind: 'sale', amount: '20000' },
      { id: 'qr', kind: 'qris', amount: '30000' },
      { id: 'bon', kind: 'credit', amount: '70000' },
      { id: 'receh', kind: 'in', amount: '1000' },
      { id: 'batal', kind: 'void', amount: '12000' },
    ],
  );
  expect(recap.expected).toBe(326000);
  expect(recap.cash).toEqual({ count: 4, total: 170000 });
  expect(recap.qris.total).toBe(30000);
  expect(recap.other).toEqual({ count: 1, total: 15000 });
  expect(recap.credit.total).toBe(70000);
  expect(recap.moved).toEqual({ in: 1000, out: 40000 });
  expect(recap.voids).toEqual({ count: 1, total: 12000 });
  expect(recap.refunds).toEqual({ count: 1, total: 5000 });
});

it('menghitung skenario offline PRD tanpa data server', () => {
  const recap = shiftRecap(
    '200000',
    [],
    [
      { id: 'a', kind: 'sale', amount: '90000' },
      { id: 'b', kind: 'out', amount: '10000' },
    ],
  );
  expect(recap.expected).toBe(280000);
});

it('mencatat hitungan pertama saat kasir menghitung ulang', () => {
  expect(countReason(' Receh kurang ', 275000, 275000)).toBe('Receh kurang');
  expect(countReason('', 275000, 275000)).toBe('');
  expect(countReason('Salah hitung', 270000, 280000)).toBe(
    'Dihitung ulang, hitungan pertama Rp270.000. Salah hitung',
  );
  expect(countReason('x'.repeat(250), 1, 2)).toHaveLength(250);
});
