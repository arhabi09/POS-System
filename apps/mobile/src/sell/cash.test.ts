import { expect, it } from 'vitest';
import { quickCash, splitQr } from './cash';

it('menawarkan uang pas dan pembulatan ke atas tanpa duplikat', () => {
  expect(quickCash(176500).map((q) => q.value)).toEqual([176500, 180000, 200000]);
  expect(quickCash(2000).map((q) => q.value)).toEqual([2000, 10000, 50000, 100000]);
  expect(quickCash(100000).map((q) => q.value)).toEqual([100000]);
  expect(quickCash(2000)[0]?.exact).toBe(true);
});
it('menghitung bagian QRIS dan hanya memasukkan uang bersih ke laci', () => {
  expect(splitQr('100000', '60000', '50000')).toEqual({
    cash: '40000',
    change: '10000',
    tendered: '50000',
  });
  expect(splitQr('100000', '60000', '39999')).toBeNull();
  expect(splitQr('100000', '100000', '')).toMatchObject({ cash: '0', change: '0' });
  expect(splitQr('100000', '100000', '5000')).toBeNull();
  expect(splitQr('100000', '110000', '0')).toBeNull();
  expect(splitQr('100000', '0', '100000')).toBeNull();
});
