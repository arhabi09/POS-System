import { it, expect } from 'vitest';
import { status, prorate, limits, price } from './billing.js';
import { plans, cycles, type Pricing } from '@pos/contracts';
const amounts = { outlets: 1, devices: 1, staff: 3, products: 500 };
const p: Pricing = {
  version: '1',
  monthly: { Lite: 49000, Starter: 99000, Business: 199000, Enterprise: 500000 },
  limits: { Lite: amounts, Starter: amounts, Business: amounts, Enterprise: amounts },
  rates: { ...amounts, devices: 25000 },
  size: amounts,
  discount: { 1: 0, 3: 5, 6: 10, 12: 20 },
};
it('menghitung harga tiap kombinasi, add-on, prorata dan kontrak', () => {
  for (const plan of plans)
    for (const months of cycles) {
      const c = { plan, months, addons: { devices: 1, staff: 0, outlets: 0, products: 0 } };
      expect(price(c, p)?.total).toBe(
        ((Number(p.monthly[plan]) * (100 - p.discount[months])) / 100 + 25000) * months,
      );
      expect(limits(c, p).devices).toBe(2);
    }
  expect(prorate(100000, 0, 30, 15)).toBe(50000);
});
it('menerapkan tenggang hanya untuk periode berbayar yang belum dibatalkan', () => {
  expect(status(true, false, 10, 10)).toBe('expired');
  expect(status(false, true, 10, 9)).toBe('cancelled');
  expect(status(false, true, 10, 10)).toBe('expired');
  expect(status(false, false, 10, 10)).toBe('past_due');
  expect(status(false, false, 10, 10 + 7 * 86400000)).toBe('suspended');
});
