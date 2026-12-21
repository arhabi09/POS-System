import { expect, it } from 'vitest';
import { allocation, bankSchema } from './model';
const base = { bank: 'Bank A', remaining: '100', reference: 'ref' };
const bank = bankSchema.parse({
  receipts: [],
  statements: [{ ...base, id: 'row', posted: '2026-12-21', description: 'Setoran' }],
  sources: [
    { ...base, id: 'a' },
    { ...base, id: 'b' },
    { ...base, bank: 'Bank B', id: 'c' },
  ],
});
it('mengalokasikan beberapa transaksi satu rekening dan menolak alokasi berlebih', () => {
  const form = new FormData();
  form.set('a', '70');
  form.set('b', '30');
  form.set('c', '10');
  expect(allocation(bank, 'row', form)).toEqual([
    { source: 'a', amount: '70' },
    { source: 'b', amount: '30' },
  ]);
  for (const bad of ['31', '-1', '0.5', 'abc']) {
    form.set('b', bad);
    expect(() => allocation(bank, 'row', form)).toThrow();
  }
  expect(() => allocation(bank, 'row', new FormData())).toThrow();
  expect(() => allocation(bank, 'missing', form)).toThrow();
});
