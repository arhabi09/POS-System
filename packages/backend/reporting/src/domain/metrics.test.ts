import { it, expect } from 'vitest';
import { metrics, velocity, type Fact } from './metrics.js';
const f: Fact = {
  day: '2026-12-01',
  hour: '12:00',
  order_id: 'A',
  sku: 'A',
  cashier: 'Dina',
  item: '1',
  receipt: 'S',
  name: 'Kopi',
  qty: 1,
  gross: 2000000,
  net: 2000000,
  cost: 1000000,
  movements: 'M',
  refund: false,
};
it('membagi total laba dengan total omzet dan menghitung satu pesanan', () => {
  const m = metrics([f, { ...f, item: '2', gross: 1025000, net: 1025000, cost: 920000 }]);
  expect(m).toMatchObject({ count: 1, sales: 3025000, profit: 1105000, margin: '36,53%' });
  expect(metrics([]).margin).toBe('—');
  expect(metrics([f, { ...f, net: -2000000, cost: -1000000, refund: true }])).toMatchObject({
    sales: 0,
    count: 1,
    profit: 0,
    margin: '—',
  });
});
it('memisahkan stok baru dari stok mati pada batas hari', () => {
  expect(velocity(89, 89, 90, 0)).toBe('Baru');
  expect(velocity(90, 90, 90, 0)).toBe('Mati');
  expect(velocity(150, 32, 90, 0)).toBe('Belum aktif');
  expect(velocity(150, 32, 30, 0)).toBe('Mati');
});
