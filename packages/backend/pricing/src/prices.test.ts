import { it, expect } from 'vitest';
import { quote } from './prices.js';
const input = { quantity: '10', query: 'sku', group: 'all' as const };
const bulk = {
  min: '10',
  price: '18000',
  group: 'all' as const,
  outlet: null,
  start: null,
  end: null,
};
const pack = {
  unit: 'pcs',
  factor: '12',
  price: '20000',
  internal: '',
  supplier: [],
  rules: [bulk],
};
it('memilih ambang tertinggi dan menghitung ulang saat kuantitas turun', () => {
  expect(quote(pack, input, '2026-12-18')).toMatchObject({
    total: '180000',
    baseQuantity: '120',
    price: '18000',
  });
  expect(quote(pack, { ...input, quantity: '9.999999' }, '2026-12-18').total).toBe('199999.98');
  expect(
    quote({ ...pack, price: '900719925474099.0001' }, { ...input, quantity: '1' }, '2026-12-18')
      .total,
  ).toBe('900719925474099.0001');
});
it('memilih outlet sebelum grup dan mengabaikan harga kedaluwarsa', () => {
  const p = {
    ...pack,
    rules: [
      bulk,
      { ...bulk, price: '17000', group: 'member' as const },
      { ...bulk, price: '16000', outlet: 'abc', end: '2026-12-18' },
    ],
  };
  const who = { ...input, group: 'member' as const, outlet: 'abc' };
  expect(quote(p, who, '2026-12-18').price).toBe('16000');
  expect(quote(p, who, '2026-12-19').price).toBe('17000');
});
