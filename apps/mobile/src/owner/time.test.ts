import { expect, it } from 'vitest';
import { receiptTime } from './time';
it('mempertahankan waktu struk dari PostgreSQL dan ISO pada zona berbeda', () => {
  const expected = '2026-12-30T02:27:05.123Z';
  expect(receiptTime('2026-12-30 09:27:05.123456+07').toISOString()).toBe(expected);
  expect(receiptTime(expected).toISOString()).toBe(expected);
  expect(receiptTime('2026-12-30 02:27:05+00').toISOString()).toBe('2026-12-30T02:27:05.000Z');
});
