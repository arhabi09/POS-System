import { expect, it } from 'vitest';
import { quantityLabel, readQuantity } from './quantity';

const rice = (q: string) => (Number(q) >= 10 ? '14000' : '15000');
const typed = (text: string, fractional = true) =>
  readQuantity({ mode: 'quantity', text }, fractional, rice);
const paid = (text: string, fractional = true) =>
  readQuantity({ mode: 'amount', text }, fractional, rice);

it('menerima koma atau titik untuk satuan pecahan', () => {
  expect([typed('0,5'), typed('0.37'), typed('1'), typed('2,500')]).toEqual([
    '0.5',
    '0.37',
    '1',
    '2.5',
  ]);
  for (const bad of ['', '0', '0,000', '-1', '1,2345678', '1.000,5', 'abc', '1e3', ',5'])
    expect(typed(bad)).toBeUndefined();
});
it('menolak pecahan dan nominal untuk satuan utuh', () => {
  expect(typed('3', false)).toBe('3');
  expect(typed('0,5', false)).toBeUndefined();
  expect(paid('10000', false)).toBeUndefined();
});
it('mengubah nominal menjadi jumlah yang totalnya tepat', () => {
  expect(paid('7500')).toBe('0.5');
  expect(paid('10000')).toBe('0.666667');
  expect(Math.round(Number(paid('10000')) * 15000)).toBe(10000);
  // Nominal besar melewati ambang grosir dan memakai harganya.
  expect(paid('280000')).toBe('20');
  expect(readQuantity({ mode: 'amount', text: '1000' }, true, () => '0')).toBeUndefined();
});
it('menampilkan jumlah dengan koma sampai gram', () => {
  expect([quantityLabel('0.666667'), quantityLabel('2'), quantityLabel('0.666667', 6)]).toEqual([
    '0,667',
    '2',
    '0,666667',
  ]);
});
