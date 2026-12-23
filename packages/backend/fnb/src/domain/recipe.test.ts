import { it, expect } from 'vitest';
import type { MenuItem, Recipe } from '@pos/contracts';
import { active, expand, finishedGoods, validate } from './recipe.js';
const milk = { variant: 'milk', qty: 150 };
const coffee: Recipe = {
  type: 'recipe',
  id: 'v1',
  station: 'Bar',
  variant: 'coffee',
  mode: 'fresh',
  effective: '2025-01-01',
  materials: [milk, { variant: 'beans', qty: 18 }],
  options: [
    {
      name: 'Oat',
      max: 1,
      group: 'Susu',
      price: 2000,
      required: false,
      changes: [
        { ...milk, qty: -150 },
        { variant: 'oat', qty: 150 },
      ],
    },
  ],
};
const menu: MenuItem[] = ['milk', 'coffee', 'oat', 'beans', 'syrup', 'sugar', 'bundle'].map(
  (variant) => ({
    name: variant,
    variant,
    sku: variant,
    label: 'g',
    unit: 'g',
    units: [],
    sellable: true,
    tracked: true,
    price: 25000,
    available: variant === 'oat' ? 450 : 3000,
    cost: variant === 'beans' ? 200 : 34,
  }),
);
it('memilih versi menurut tanggal dan menghitung ulang kapasitas substitusi', () => {
  const list = [coffee, { ...coffee, id: 'v2', effective: '2026-01-01' }];
  const tree = active(list, '2025-12-31');
  expect(expand(tree, menu, 'coffee', 1)).toMatchObject({
    versions: ['v1'],
    capacity: 20,
    standard: 8700,
  });
  expect(expand(active(list, '2026-01-01'), menu, 'coffee', 1, ['Oat'])).toMatchObject({
    versions: ['v2'],
    extra: 2000,
    capacity: 3,
    limit: 'oat',
  });
  expect(() => expand(tree, menu, 'coffee', 1, ['Oat', 'Oat'])).toThrow();
});
it('tidak mengurai bahan setengah jadi saat menjual paket', () => {
  const batch: Recipe = {
    ...coffee,
    mode: 'batch',
    id: 's1',
    variant: 'syrup',
    materials: [{ variant: 'sugar', qty: 10 }],
  };
  const bundle: Recipe = {
    ...coffee,
    mode: 'bundle',
    id: 'b1',
    variant: 'bundle',
    materials: [{ variant: 'coffee', qty: 2 }, { variant: 'syrup', qty: 25 }, milk],
  };
  expect(
    expand(active([coffee, batch, bundle], '2026-01-01'), menu, 'bundle', 1).ingredients,
  ).toEqual([
    { variant: 'milk', qty: 450 },
    { variant: 'beans', qty: 36 },
    { variant: 'syrup', qty: 25 },
  ]);
  expect(() => {
    validate([bundle, coffee], {
      ...coffee,
      variant: 'beans',
      materials: [{ variant: 'bundle', qty: 1 }],
    });
  }).toThrow('Siklus');
});
it('memisahkan barang jadi dari bahan racikan di dalam paket', () => {
  const bundle: Recipe = {
    ...coffee,
    mode: 'bundle',
    id: 'b1',
    variant: 'bundle',
    materials: [
      { variant: 'coffee', qty: 1 },
      { variant: 'bread', qty: 2 },
      { variant: 'milk', qty: 1 },
    ],
  };
  const tree = active([coffee, bundle], '2026-01-01');
  expect([...finishedGoods(tree, 'bundle', 3)]).toEqual([
    ['bread', 6],
    ['milk', 3],
  ]);
  expect(finishedGoods(tree, 'coffee', 1).size).toBe(0);
});
