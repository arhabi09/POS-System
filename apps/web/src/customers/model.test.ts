import { it, expect } from 'vitest';
import { matches, totals } from './model';
const customer = {
  name: 'Pak Joko',
  id: 'id',
  duplicate: false,
  phone: '6281233442290',
  limit: '500000',
  balance: '600000',
  invoices: [
    {
      kind: 'kasbon' as const,
      order: 'id',
      receipt: '1',
      remaining: '400000',
      dueDate: '2026-12-21',
    },
    {
      kind: 'tempo' as const,
      order: 'id2',
      receipt: '2',
      remaining: '200000',
      dueDate: '2026-12-20',
    },
  ],
};
it('jatuh tempo hari ini belum lewat', () => {
  expect(totals(customer, '2026-12-21')).toMatchObject({
    tempo: 200000n,
    kasbon: 400000n,
    late: 200000n,
  });
});
it('mencari nama dan nomor lokal', () => {
  expect(matches(customer, 'joko')).toBe(true);
  expect(matches(customer, '0812-3344')).toBe(true);
  expect(matches(customer, '+62 812')).toBe(true);
});
