import { expect, it } from 'vitest';
import { decimal, fixed } from './stock.js';
import { replay, type Entry } from './recost.js';

const entry = (
  id: string,
  change: string,
  amount: string,
  source: string | null = null,
): Entry => ({
  id,
  change: fixed(change),
  amount: fixed(amount),
  source,
  kind: source ? 'return' : change.startsWith('-') ? 'sale' : 'purchase',
});
const run = (entries: Entry[], quantity = '0', value = '0', fixedCosts: [string, string][] = []) =>
  Object.fromEntries(
    [
      ...replay(
        entries,
        { quantity: fixed(quantity), value: fixed(value) },
        new Map(fixedCosts.map(([id, v]) => [id, fixed(v)])),
      ),
    ].map(([id, v]) => [id, decimal(v)]),
  );

it('tidak mengubah apa pun bila urutan mutasi sama dengan saat dicatat', () => {
  // 3 unit senilai 10000 menghasilkan rata-rata yang tidak bulat.
  expect(
    run([entry('a', '-1', '-3333.3333'), entry('b', '-1', '-3333.3334')], '3', '10000'),
  ).toEqual({});
});
it('memakai rata-rata baru untuk penjualan setelah penerimaan mundur', () => {
  // 10 @10000 lalu 10 @14000 menjadi rata-rata 12000.
  expect(run([entry('in', '10', '140000'), entry('s', '-5', '-50000')], '10', '100000')).toEqual({
    s: '-60000',
  });
});
it('membebankan penerimaan berikutnya ke penjualan saat stok minus, terlama dulu', () => {
  const entries = [
    entry('a', '-3', '-1000'),
    entry('b', '-1', '0'),
    entry('in', '2', '4000'),
    entry('later', '5', '15000'),
    entry('c', '-1', '-3000'),
  ];
  // Satu unit tersedia; dua unit a dan satu unit b menunggu.
  expect(run(entries, '1', '1000')).toEqual({ a: '-5000', b: '-3000' });
});
it('mengikutkan retur ke HPP penjualan asalnya', () => {
  const entries = [
    entry('in', '10', '140000'),
    entry('s', '-4', '-40000'),
    entry('r', '1', '10000', 's'),
  ];
  expect(run(entries, '10', '100000')).toEqual({ s: '-48000', r: '12000' });
});
it('menyelesaikan retur dari penjualan yang masih minus', () => {
  const entries = [entry('s', '-2', '0'), entry('r', '1', '0', 's'), entry('in', '1', '1000')];
  expect(run(entries)).toEqual({ s: '-2000', r: '1000' });
});
it('memakai nilai produksi yang dihitung ulang dan membatasi koreksi harga', () => {
  const entries = [
    entry('p', '10', '1000'),
    entry('s', '-5', '-500'),
    { ...entry('k', '0', '-600'), kind: 'purchase_cost' },
  ];
  expect(run(entries, '0', '0', [['p', '1100']])).toEqual({ p: '1100', s: '-550', k: '-550' });
});
it('tidak membebankan kekurangan periode terkunci ke penjualan periode terbuka', () => {
  // Dua unit minus dari periode terkunci tertutup lebih dulu dengan biaya penerimaan.
  expect(run([entry('s', '-1', '0'), entry('in', '10', '20000')], '-2')).toEqual({ s: '-2000' });
});
