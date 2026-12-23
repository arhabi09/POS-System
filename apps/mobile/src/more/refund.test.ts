import { expect, it } from 'vitest';
import { conditionsOf, lineRefund, refundEstimate, refundLines } from './refund';

const found = {
  id: '0190f0a0-0000-7000-8000-000000000001',
  receipt: 'TOKO-01-261218-0001',
  total: '13000',
  items: [
    {
      id: '0190f0a0-0000-7000-8000-000000000002',
      name: 'Kopi',
      unit: 'PCS',
      quantity: '3',
      refunded: '1',
      total: '6000',
      prepared: false,
    },
    {
      id: '0190f0a0-0000-7000-8000-000000000003',
      name: 'Roti',
      unit: 'PCS',
      quantity: '1',
      refunded: '0',
      total: '7000',
      prepared: false,
    },
  ],
};

it('menyusun baris refund dan perkiraan nominal proporsional', () => {
  const lines = refundLines(found, {
    '0190f0a0-0000-7000-8000-000000000002': { quantity: 2, condition: 'damaged' },
    '0190f0a0-0000-7000-8000-000000000003': { quantity: 0 },
  });
  expect(lines).toEqual([
    { item: '0190f0a0-0000-7000-8000-000000000002', quantity: '2', condition: 'damaged' },
  ]);
  expect(refundEstimate(found, lines)).toBe(4000);
  expect(refundLines(found, {})).toEqual([]);
});

it('menjaga jumlah pecahan tetap valid untuk API', async () => {
  const { qtyText, refundable } = await import('./refund');
  expect(refundable({ quantity: '1.1', refunded: '0.3' })).toBe(0.8);
  expect(qtyText(0.8000000000000002)).toBe('0.8');
  expect(qtyText(2)).toBe('2');
  expect(qtyText(1e-7)).toBe('0');
  expect(refundable({ quantity: '1', refunded: '2' })).toBe(0);
});

it('racikan dianggap sudah dibuat kecuali kasir memilih sebaliknya', () => {
  const [coffee, bread] = found.items;
  if (!coffee || !bread) throw Error();
  const receipt = { ...found, items: [{ ...coffee, prepared: true }, bread] };
  const conditions = (condition?: 'resellable') =>
    refundLines(receipt, {
      [coffee.id]: { quantity: 1, condition },
      [bread.id]: { quantity: 1 },
    }).map((l) => l.condition);
  expect(conditions()).toEqual(['consumed', 'resellable']);
  expect(conditions('resellable')).toEqual(['resellable', 'resellable']);
  expect(conditionsOf({ prepared: true })).not.toContain('damaged');
});

it('memakai pembulatan server, termasuk sisa pada retur terakhir', () => {
  const [coffee] = found.items;
  if (!coffee) throw Error();
  const amount = (refunded: string, returned?: string) =>
    lineRefund({ ...coffee, quantity: '3', total: '100', refunded, returned }, '1');
  expect([amount('0', '0'), amount('1', '33'), amount('2', '67')]).toEqual([33, 34, 33]);
  // Server lama belum mengirim nominal yang sudah diretur.
  expect(amount('2')).toBe(33);
});
