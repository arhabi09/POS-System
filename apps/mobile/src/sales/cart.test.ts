import { describe, expect, it } from 'vitest';
import type { Offer } from '@pos/contracts';
import { cartReducer, emptyCart, toCartInput } from './cart';

const offer = (over: Partial<Offer> = {}): Offer => ({
  name: 'Mineral',
  variant: 'Default',
  sku: 'AIR01',
  unit: 'PCS',
  price: '20000',
  total: '20000',
  baseQuantity: '1',
  baseUnit: 'PCS',
  min: '1',
  variantId: '0193b2c0-0000-7000-8000-000000000001',
  unitId: '0193b2c0-0000-7000-8000-000000000002',
  fractional: false,
  ...over,
});
const add = (o: Offer, id = 'l1') => ({ type: 'add', offer: o, id }) as const;

describe('cartReducer', () => {
  it('preserves fractional price and quantity when adding one more item', () => {
    const o = offer({ price: '1500.5001' });
    const first = cartReducer(emptyCart, add(o));
    const weighed = cartReducer(first, {
      type: 'quantity',
      id: 'l1',
      quantity: '0.125',
      price: o.price,
    });
    expect(cartReducer(weighed, add(o)).lines[0]).toMatchObject({
      price: '1500.5001',
      quantity: '1.125',
    });
  });
  it('adds a weighed item with its typed quantity and tier price', () => {
    const o = offer({ fractional: true });
    const s = cartReducer(emptyCart, { ...add(o), quantity: '0.5', price: '18000' });
    expect(s.lines[0]).toMatchObject({ quantity: '0.5', price: '18000', factor: '1' });
    expect(s.lines[0]?.fractional).toBe(true);
  });
  it('keeps an incidental service and its agreed price separate from catalog offers', () => {
    const original = cartReducer(emptyCart, add(offer())).lines[0];
    if (!original) throw new Error('Missing catalog item');
    const service = { ...original, id: 'job', incidental: 'Pasang', price: '45000' };
    let cart = cartReducer(emptyCart, { type: 'incidental', line: service });
    cart = cartReducer(cart, add(offer()));
    cart = cartReducer(cart, { type: 'override', id: 'job', price: '100', approval: '123' });
    expect(cart.lines).toEqual([service, original]);
  });
  it('adds the same variant and unit to one line', () => {
    let s = cartReducer(emptyCart, add(offer(), 'l1'));
    s = cartReducer(s, add(offer(), 'l2'));
    expect(s.lines).toHaveLength(1);
    expect(s.lines[0]?.quantity).toBe('2');
  });
  it('derives the unit factor from the quoted base quantity', () => {
    const s = cartReducer(
      emptyCart,
      add(
        offer({
          unit: 'DUS',
          unitId: '0193b2c0-0000-7000-8000-000000000003',
          baseQuantity: '12',
          price: '200000',
          total: '200000',
        }),
      ),
    );
    expect(s.lines[0]?.factor).toBe('12');
  });
  it('replaces the price when the quantity reaches a wholesale tier', () => {
    let s = cartReducer(emptyCart, add(offer()));
    s = cartReducer(s, { type: 'quantity', id: 'l1', quantity: '10', price: '18000' });
    expect(s.lines[0]).toMatchObject({ quantity: '10', price: '18000' });
    s = cartReducer(s, { type: 'quantity', id: 'l1', quantity: '9', price: '20000' });
    expect(s.lines[0]?.price).toBe('20000');
  });
  it('refuses a line discount above the cashier limit', () => {
    const s = cartReducer(emptyCart, add(offer()));
    const next = cartReducer(s, {
      type: 'discount',
      id: 'l1',
      discount: { kind: 'percent', value: '15' },
      max: '10',
    });
    expect(next).toBe(s);
    const ok = cartReducer(s, {
      type: 'discount',
      id: 'l1',
      discount: { kind: 'amount', value: '2000' },
      max: '10',
    });
    expect(ok.lines[0]?.discount).toEqual({ kind: 'amount', value: '2000' });
  });
  it('applies an approved price override and restores a parked cart', () => {
    let s = cartReducer(emptyCart, add(offer()));
    s = cartReducer(s, { type: 'override', id: 'l1', price: '15000', approval: 'a1' });
    expect(s.lines[0]).toMatchObject({ price: '15000', override: { approval: 'a1' } });
    const restored = cartReducer(emptyCart, { type: 'restore', cart: s });
    expect(restored).toEqual(s);
  });
  it('builds the shared calculation input', () => {
    const s = cartReducer(emptyCart, add(offer()));
    expect(toCartInput(s, { serviceRate: '5', taxRate: '11', taxIncluded: false })).toMatchObject({
      lines: [{ id: 'l1', price: '20000', quantity: '1' }],
      serviceRate: '5',
    });
  });
});
