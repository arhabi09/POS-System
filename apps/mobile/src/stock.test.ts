import { expect, it } from 'vitest';
import { stockAction, type Inventory } from '@pos/contracts';
import { amount, cancelStock, receiveStock, requestStock, storeTransfers } from './stock';

const variant = '11111111-1111-4111-8111-111111111111';
const doc = (id: string, extra: Partial<Inventory['documents'][number]>) => ({
  id,
  variant,
  location: 'warehouse' as const,
  kind: 'request' as const,
  status: 'sent' as const,
  quantity: '5',
  remaining: '2',
  difference: '0',
  expected: '0',
  reason: 'Rak kosong',
  actor: 'Kasir',
  mid: '22222222-2222-4222-8222-222222222222',
  batch: null,
  created: '2026-12-18T08:00:00Z',
  ...extra,
});
const inventory: Inventory = {
  items: [],
  documents: [
    doc('33333333-3333-4333-8333-333333333333', {}),
    doc('44444444-4444-4444-8444-444444444444', { kind: 'reserve' }),
    doc('55555555-5555-4555-8555-555555555555', { location: 'store' }),
  ],
};
const id = '66666666-6666-4666-8666-666666666666';

it('hanya menampilkan kiriman Gudang ke Toko untuk varian terpilih', () => {
  expect(storeTransfers(inventory, variant).map((d) => d.id)).toEqual([
    '33333333-3333-4333-8333-333333333333',
  ]);
  expect(storeTransfers(inventory, id)).toEqual([]);
});

it('menerima jumlah desimal dengan koma dan menolak nol', () => {
  expect(amount(' 1,5 ')).toBe('1.5');
  expect(amount('0')).toBeUndefined();
  expect(amount('abc')).toBeUndefined();
});

it('menyusun aksi yang lolos kontrak API', () => {
  const [transfer] = storeTransfers(inventory, variant);
  if (!transfer) throw new Error('missing transfer');
  for (const action of [
    requestStock(id, variant, '5', 'Stok rak habis'),
    receiveStock(id, transfer, '2'),
    cancelStock(id, transfer),
  ])
    expect(stockAction.parse(action)).toEqual(action);
  expect(receiveStock(id, transfer, '2')).toMatchObject({
    location: 'store',
    reference: transfer.id,
  });
});
