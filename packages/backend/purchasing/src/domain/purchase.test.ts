import { randomUUID } from 'node:crypto';
import { it, expect } from 'vitest';
import { cost, document, suggested } from './purchase.js';
const row = { variant: randomUUID(), unit: randomUUID(), quantity: '10', price: '120000' };
function quote(extra: Record<string, unknown> = {}) {
  return cost(
    document.parse({
      id: randomUUID(),
      supplier: randomUUID(),
      type: 'direct',
      number: 'INV',
      location: 'store',
      lines: [row, { ...row, quantity: '5', price: '150000' }],
      freight: '200000',
      ...extra,
    }),
    ['1', '1'],
  );
}
it('membagi biaya sampai rupiah terakhir dan memakai kuantitas saat neto nol', () => {
  expect(quote().lines.map((x) => x.fee)).toEqual(['123077', '76923']);
  expect(quote({ discount: { kind: 'percent', value: '100' } }).lines.map((x) => x.fee)).toEqual([
    '133333',
    '66667',
  ]);
  expect(quote({ basis: 'quantity' }).lines.map((x) => x.fee)).toEqual(['133333', '66667']);
  expect(
    quote({
      basis: 'weight',
      lines: [
        { ...row, weight: '4' },
        { ...row, weight: '6' },
      ],
    }).lines.map((x) => x.fee),
  ).toEqual(['80000', '120000']);
  expect(() => quote({ basis: 'weight' })).toThrow();
  expect(() => quote({ basis: 'manual' })).toThrow();
  expect(
    quote({
      basis: 'manual',
      lines: [
        { ...row, manual: '1000' },
        { ...row, manual: '199000' },
      ],
    }).total,
  ).toBe('2600000');
});
it('menghitung bonus, diskon dan penerimaan sebagian dalam satuan dasar', () => {
  expect(quote({ lines: [{ ...row, bonus: '1' }], freight: '0' }).lines[0]?.effective).toBe(
    '109090.909091',
  );
  expect(
    quote({
      lines: [{ ...row, received: '6', discount: { kind: 'percent', value: '10' } }],
      discount: { kind: 'amount', value: '80000' },
    }).lines[0]?.receiptAmount,
  ).toBe('720000');
  expect(() => quote({ lines: [{ ...row, received: '11' }] })).toThrow();
});
it('mengurangi pasokan terkonfirmasi dan tidak menyarankan jumlah negatif', () => {
  expect(suggested('150', '30', '40')).toBe('80');
  expect(suggested('150', '150', '40')).toBe('0');
});
