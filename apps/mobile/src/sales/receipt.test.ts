import { describe, expect, it } from 'vitest';
import { formatReceipt, nextQueue } from './receipt';

describe('formatReceipt', () => {
  it('lists lines, discounts, tax, payment and change', () => {
    const text = formatReceipt({
      business: 'Toko Maju',
      outlet: 'Cabang Pusat',
      number: 'O1-K1-261218-0007',
      time: '18/12/2026 10.05',
      lines: [
        {
          name: 'Mineral',
          unit: 'PCS',
          quantity: '2',
          price: '20000',
          total: '36000',
          discount: '4000',
        },
        {
          name: 'Mineral',
          unit: 'DUS',
          quantity: '1',
          price: '200000',
          total: '200000',
          discount: '0',
        },
      ],
      subtotal: '240000',
      discount: '4000',
      service: '0',
      tax: '25960',
      total: '261960',
      tendered: '300000',
      change: '38040',
    });
    expect(text).toContain('Toko Maju');
    expect(text).toContain('O1-K1-261218-0007');
    expect(text).toContain('Mineral PCS 2 x Rp20.000');
    expect(text).toContain('Diskon -Rp4.000');
    expect(text).toContain('Pajak Rp25.960');
    expect(text).toContain('Total Rp261.960');
    expect(text).toContain('Kembalian Rp38.040');
    expect(text).not.toContain('Layanan');
  });
});

describe('nextQueue', () => {
  it('takes the next number after the highest parked cart', () => {
    expect(nextQueue([])).toBe(1);
    expect(nextQueue([3, 1])).toBe(4);
  });
});
