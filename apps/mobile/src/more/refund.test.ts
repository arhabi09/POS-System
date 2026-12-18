import { expect, it } from 'vitest';
import { refundEstimate, refundLines } from './refund';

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
    },
    {
      id: '0190f0a0-0000-7000-8000-000000000003',
      name: 'Roti',
      unit: 'PCS',
      quantity: '1',
      refunded: '0',
      total: '7000',
    },
  ],
};

it('menyusun baris refund dan perkiraan nominal proporsional', () => {
  const lines = refundLines(found, {
    '0190f0a0-0000-7000-8000-000000000002': { quantity: 2, damaged: true },
    '0190f0a0-0000-7000-8000-000000000003': { quantity: 0, damaged: false },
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
