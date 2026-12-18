import { expect, it } from 'vitest';
import { quickCash } from './cash';

it('menawarkan uang pas dan pembulatan ke atas tanpa duplikat', () => {
  expect(quickCash(176500).map((q) => q.value)).toEqual([176500, 180000, 200000]);
  expect(quickCash(2000).map((q) => q.value)).toEqual([2000, 10000, 50000, 100000]);
  expect(quickCash(100000).map((q) => q.value)).toEqual([100000]);
  expect(quickCash(2000)[0]?.exact).toBe(true);
});
