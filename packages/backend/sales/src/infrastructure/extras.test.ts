import { expect, it } from 'vitest';
import { deliveryPosting } from './extras.js';

const lines = [{ lineId: 'A', quantity: '10', total: '100003', service: '101', tax: '1001' }];
const first = { id: '1', lineId: 'A', quantity: '5', locationId: 'store' };
it('mengakui uang muka per penyerahan dan menghabiskan sisa pembulatan', () => {
  const a = deliveryPosting(lines, [first]);
  expect(a.status).toBe('partially_fulfilled');
  expect(a.remaining).toEqual([{ lineId: 'A', quantity: '5' }]);
  const b = deliveryPosting(lines, [first, { ...first, id: '2' }]);
  expect(b.status).toBe('fulfilled');
  expect(b.remainingAdvance).toBe('0');
  expect(BigInt(a.released) + BigInt(b.released)).toBe(100003n);
  expect(b.lines.map((line) => line.credit)).toEqual(['4101', '4102', '2102']);
});
it('menolak penyerahan melebihi sisa', () => {
  expect(() => deliveryPosting(lines, [first, { ...first, id: '2', quantity: '6' }])).toThrow();
});
