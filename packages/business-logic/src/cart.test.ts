import { describe, expect, it } from 'vitest';

import { calculateCart, type CartInput } from './cart';
import { InvalidAmountError } from './money';

const none = { kind: 'amount', value: '0' } as const;
const base = (lines: CartInput['lines'], extra: Partial<CartInput> = {}): CartInput => ({
  lines,
  discount: none,
  serviceRate: '0',
  taxRate: '0',
  taxIncluded: false,
  ...extra,
});
const line = (
  id: string,
  price: string,
  quantity: string,
  discount = none as CartInput['lines'][number]['discount'],
) => ({
  id,
  price,
  quantity,
  discount,
});

describe('calculateCart', () => {
  it('applies a percent line discount', () => {
    const r = calculateCart(base([line('a', '20000', '3', { kind: 'percent', value: '10' })]));
    expect(r.lines[0]).toMatchObject({ gross: '60000', lineDiscount: '6000', net: '54000' });
    expect(r.total).toBe('54000');
  });

  it('allocates an order discount proportionally with the remainder on the last line', () => {
    const r = calculateCart(
      base([line('a', '10000', '1'), line('b', '10000', '1'), line('c', '10000', '1')], {
        discount: { kind: 'amount', value: '1' },
      }),
    );
    expect(r.lines.map((l) => l.orderDiscount)).toEqual(['0', '0', '1']);
    expect(r.total).toBe('29999');
  });

  it('never allocates a negative share of an order discount', () => {
    const r = calculateCart(
      base(
        [
          line('a', '1000', '1'),
          line('b', '1000', '1'),
          line('c', '1000', '1'),
          line('d', '1000', '1'),
        ],
        { discount: { kind: 'amount', value: '2' } },
      ),
    );
    expect(r.lines.every((l) => Number(l.orderDiscount) >= 0)).toBe(true);
    expect(r.lines.reduce((n, l) => n + Number(l.orderDiscount), 0)).toBe(2);
  });

  it('adds service then tax on top', () => {
    const r = calculateCart(base([line('a', '100000', '1')], { serviceRate: '5', taxRate: '11' }));
    expect(r).toMatchObject({ service: '5000', tax: '11550', total: '116550' });
  });

  it('extracts included tax from the net price', () => {
    const r = calculateCart(base([line('a', '111000', '1')], { taxRate: '11', taxIncluded: true }));
    expect(r).toMatchObject({ tax: '11000', total: '111000' });
  });

  it('allocates tax over lines so line totals add up', () => {
    const r = calculateCart(
      base([line('a', '3333', '1'), line('b', '3333', '1'), line('c', '3334', '1')], {
        taxRate: '11',
      }),
    );
    const sum = r.lines.reduce((n, l) => n + Number(l.total), 0);
    expect(String(sum)).toBe(r.total);
    expect(r.tax).toBe('1100');
  });

  it('rejects a discount larger than the subtotal', () => {
    expect(() =>
      calculateCart(
        base([line('a', '1000', '1')], { discount: { kind: 'amount', value: '1001' } }),
      ),
    ).toThrow(InvalidAmountError);
  });
});
