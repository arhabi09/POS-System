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

  it('never gives a free line part of the discount, service or tax remainder', () => {
    const free = line('free', '5000', '1', { kind: 'percent', value: '100' });
    const r = calculateCart(
      base([line('a', '3333', '1'), line('b', '3333', '1'), line('c', '1', '1'), free], {
        discount: { kind: 'amount', value: '6666' },
        serviceRate: '100',
        taxRate: '100',
      }),
    );
    expect(r.lines[3]).toMatchObject({ orderDiscount: '0', net: '0', total: '0' });
    expect(r.lines.reduce((n, l) => n + Number(l.orderDiscount), 0)).toBe(6666);
    expect(r.lines.every((l) => Number(l.net) >= 0)).toBe(true);
    expect(r.lines.reduce((n, l) => n + Number(l.total), 0)).toBe(Number(r.total));
  });

  it('keeps each line total equal to the paid price when tax is included', () => {
    const r = calculateCart(
      base([line('a', '3333', '1'), line('b', '3333', '1'), line('c', '3333', '1')], {
        taxRate: '11',
        taxIncluded: true,
      }),
    );
    expect(r.lines.map((l) => l.total)).toEqual(['3333', '3333', '3333']);
    expect(r.lines.reduce((n, l) => n + Number(l.tax), 0)).toBe(Number(r.tax));
  });

  it('keeps every line non-negative and every column adding up', () => {
    const wrong: unknown[] = [];
    let seed = 7;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let n = 0; n < 500; n++) {
      const lines = Array.from({ length: 1 + next(6) }, (_, i) =>
        line(
          String(i),
          String(next(4) ? next(30) : next(90000)),
          String(1 + next(3)),
          next(4) ? none : { kind: 'percent', value: '100' },
        ),
      );
      const input = base(lines, {
        serviceRate: String(next(3) * 5),
        taxRate: String(next(3) * 11),
        taxIncluded: next(2) === 1,
      });
      const room = calculateCart(input);
      const max = Number(room.subtotal) - Number(room.lineDiscount);
      const r = calculateCart({
        ...input,
        discount: { kind: 'amount', value: String(next(max + 1)) },
      });
      const adds = (['orderDiscount', 'service', 'tax', 'total'] as const).every(
        (key) =>
          r.lines.every((l) => Number(l[key]) >= 0) &&
          r.lines.reduce((s, l) => s + Number(l[key]), 0) === Number(r[key]),
      );
      const free = r.lines.every((l) => Number(l.net) >= 0 && (l.net !== '0' || l.total === '0'));
      if (!adds || !free) wrong.push({ input, r });
    }
    expect(wrong).toEqual([]);
    // CI menguji semua paket bersamaan dan jauh lebih lambat.
  }, 20_000);
});
