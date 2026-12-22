import { expect, it } from 'vitest';
import { countedPayload, countedTotal, endedShift, needsApproval, shiftName } from './logic';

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
