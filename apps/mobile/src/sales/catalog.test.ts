import { expect, it } from 'vitest';
import type { SnapshotItem } from '@pos/business-logic';
import { catalogView, findBarcode } from './catalog';

const unit = (code: string, price: string, factor = '1', internal = '') => ({
  unit: `u-${code}`,
  code,
  internal,
  supplier: [] as string[],
  factor,
  price,
  rules: [],
});
const item = (id: string, name: string, category: string, units = [unit('PCS', '2000')]) =>
  ({
    variantId: id,
    name,
    variant: 'Default',
    sku: id.toUpperCase(),
    category,
    units,
  }) as SnapshotItem;
const items = [
  item('kopi', 'Kopi Sachet', 'Minuman', [
    unit('PCS', '2000', '1', '899001'),
    unit('BOX', '18000', '10'),
  ]),
  item('roti', 'Roti Sobek', 'Roti'),
  item('teh', 'Teh Botol', 'Minuman'),
];
const base = { category: null, query: '', outlet: 'o1', date: '2026-12-18' };

it('menyusun kategori, harga satuan dasar dan label stok', () => {
  const view = catalogView(
    items,
    [
      { variant: 'kopi', available: '40' },
      { variant: 'roti', available: '3' },
      { variant: 'teh', available: '0' },
    ],
    base,
  );
  expect(view.categories).toEqual(['Minuman', 'Roti']);
  expect(view.tiles.map((t) => [t.item.variantId, t.offers[0]?.price, t.tone])).toEqual([
    ['kopi', '2000', 'ok'],
    ['roti', '2000', 'low'],
    ['teh', '2000', 'out'],
  ]);
  expect(view.tiles[0]?.offers.map((o) => o.unit)).toEqual(['PCS', 'BOX']);
});

it('menyaring per kategori, kata kunci dan barcode persis', () => {
  expect(
    catalogView(items, [], { ...base, category: 'Roti' }).tiles.map((t) => t.item.name),
  ).toEqual(['Roti Sobek']);
  expect(catalogView(items, [], { ...base, query: 'teh' }).tiles.map((t) => t.item.name)).toEqual([
    'Teh Botol',
  ]);
  expect(
    catalogView(items, [], { ...base, query: '899001' }).tiles.map((t) => t.item.name),
  ).toEqual(['Kopi Sachet']);
  expect(catalogView(items, [], base).tiles[0]?.tone).toBe('none');
});

it('menemukan barcode internal dan pemasok', async () => {
  const { findBarcode } = await import('./catalog');
  const withSupplier = [
    item('susu', 'Susu', 'Minuman', [{ ...unit('PCS', '7000'), supplier: ['8991002'] }]),
    ...items,
  ];
  expect(findBarcode(withSupplier, '8991002')?.item.variantId).toBe('susu');
  expect(findBarcode(withSupplier, ' 899001 ')).toMatchObject({ unit: 0 });
  expect(findBarcode(withSupplier, '')).toBeUndefined();
  expect(catalogView(withSupplier, [], { ...base, query: '8991002' }).tiles).toHaveLength(1);
});

it('mengenali kemasan pemasok per satuan dari snapshot offline tanpa membuang nol awal', () => {
  const pack = item('susu', 'Susu', 'Minuman', [
    unit('PCS', '1000'),
    { ...unit('DUS', '11000', '12'), supplier: ['000123', 'BOX-1'] },
  ]);
  for (const code of ['000123', ' BOX-1 '])
    expect(findBarcode([pack], code)).toEqual({ item: pack, unit: 1 });
  expect(findBarcode([pack], '123')).toBeUndefined();
});
