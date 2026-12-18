import { describe, expect, it } from 'vitest';

import { decimal, fixed, movement, type SaleAction } from './stock.js';

const sale = (quantity: string): SaleAction => ({
  kind: 'sale',
  requestId: '0193b2c0-0000-7000-8000-000000000001',
  variant: '0193b2c0-0000-7000-8000-000000000002',
  location: 'store',
  quantity,
  reason: 'OUT1-KS1-261218-0001',
});
const balance = (physical: string) => ({ physical: fixed(physical), reserved: 0n, damaged: 0n });

describe('sale movement', () => {
  it('takes stock at the moving average', () => {
    const m = movement(sale('2'), balance('10'), fixed('10'), fixed('100000'));
    expect(decimal(m.delta)).toBe('-2');
    expect(decimal(m.amount)).toBe('-20000');
    expect(m.short).toBe(false);
  });
  it('lets store stock go negative and flags it', () => {
    const m = movement(sale('2'), balance('1'), fixed('1'), fixed('10000'));
    expect(decimal(m.delta)).toBe('-2');
    expect(m.short).toBe(true);
    expect(decimal(m.amount)).toBe('-10000');
  });
  it('values a sale without any stock at zero', () => {
    const m = movement(sale('1'), balance('0'), 0n, 0n);
    expect(m.amount).toBe(0n);
    expect(m.short).toBe(true);
  });
});
