import { describe, expect, it } from 'vitest';

import {
  baseQuantity,
  addQuantity,
  stockShortage,
  quantityForAmount,
  quote,
  searchItems,
  type SnapshotItem,
} from './pricing';

const rule = (min: string, price: string, extra = {}) => ({
  min,
  price,
  outlet: null as string | null,
  group: 'all',
  start: null as string | null,
  end: null as string | null,
  ...extra,
});
const pcs = {
  unit: 'u-pcs',
  code: 'PCS',
  factor: '1',
  internal: '2000000000017',
  supplier: ['0000123'],
  price: '20000',
  rules: [
    rule('10', '18000'),
    rule('10', '17000', { outlet: 'o-2' }),
    rule('5', '15000', { start: '2027-01-01' }),
  ],
};
const box = {
  ...pcs,
  unit: 'u-dus',
  code: 'DUS',
  factor: '12',
  internal: '',
  supplier: ['0099'],
  price: '200000',
  rules: [],
};
const items: SnapshotItem[] = [
  {
    variantId: 'v1',
    name: 'Mineral',
    variant: 'Default',
    sku: 'AIR01',
    category: 'Minuman',
    units: [pcs, box],
  },
  {
    variantId: 'v2',
    name: 'Kopi',
    variant: 'Default',
    sku: 'KOP01',
    category: 'Minuman',
    units: [{ ...pcs, unit: 'u-k', internal: '', supplier: [], price: '15000', rules: [] }],
  },
];

describe('quote', () => {
  it('applies the wholesale tier at its threshold and drops it below', () => {
    expect(quote(pcs, { quantity: '10', outlet: 'o-1', group: 'all' }, '2026-12-18').price).toBe(
      '18000',
    );
    expect(quote(pcs, { quantity: '9', outlet: 'o-1', group: 'all' }, '2026-12-18').price).toBe(
      '20000',
    );
  });
  it('prefers an outlet rule and ignores rules outside their dates', () => {
    expect(quote(pcs, { quantity: '10', outlet: 'o-2', group: 'all' }, '2026-12-18').price).toBe(
      '17000',
    );
    expect(quote(pcs, { quantity: '6', outlet: 'o-1', group: 'all' }, '2026-12-18').price).toBe(
      '20000',
    );
  });
  it('converts to base units', () => {
    expect(quote(box, { quantity: '2', outlet: 'o-1', group: 'all' }, '2026-12-18')).toMatchObject({
      total: '400000',
      baseQuantity: '24',
    });
  });
});

describe('searchItems', () => {
  it('returns only the exact barcode match when one exists', () => {
    const r = searchItems(items, '0099', '1', 'o-1', '2026-12-18');
    expect(r.map((o) => [o.variantId, o.unit])).toEqual([['v1', 'DUS']]);
  });
  it('matches name, sku and category', () => {
    expect(searchItems(items, 'kop', '1', 'o-1', '2026-12-18')).toHaveLength(1);
    expect(searchItems(items, 'minuman', '1', 'o-1', '2026-12-18')).toHaveLength(3);
  });
});

it('uses the same six decimal quantity for catalog, stock checks and sales', () => {
  expect(baseQuantity('0.000001', '0.5')).toBe('0.000001');
  expect(stockShortage(addQuantity('0.1', '0.2'), '0.3')).toBe('0');
  expect(stockShortage('1.25', '-0.15')).toBe('1.25');
});

describe('quantityForAmount', () => {
  const tier = (q: string) => (Number(q) >= 10 ? '14000' : '15000');
  it('turns an amount into a quantity whose rounded total is the amount', () => {
    for (const amount of ['500', '7500', '10000', '12345', '99999']) {
      const quantity = quantityForAmount(amount, () => '15000') ?? '0';
      expect(Math.round(Number(quantity) * 15000)).toBe(Number(amount));
    }
  });
  it('settles on the tier price that applies to the resulting quantity', () => {
    expect(quantityForAmount('140000', tier)).toBe('9.333333');
    expect(quantityForAmount('150000', tier)).toBe('10.714286');
  });
  it('gives nothing for a free item, a too small amount or prices that never settle', () => {
    expect(quantityForAmount('1000', () => '0')).toBeUndefined();
    expect(quantityForAmount('1', () => '9000000')).toBeUndefined();
    expect(quantityForAmount('10000', (q) => (Number(q) >= 1 ? '20000' : '10000'))).toBeUndefined();
  });
});
