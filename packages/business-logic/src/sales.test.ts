import { describe, it, expect } from 'vitest';

import {
  prepaidFulfillment,
  settleExchange,
  directIncentive,
  incidentalLine,
  promotionalCart,
  type Incentive,
} from './sales';

describe('prepaidFulfillment', () => {
  const lines = [{ lineId: 'a', quantity: '10', total: '100001' }];
  const first = { id: '1', lineId: 'a', quantity: '5', locationId: 'store' };
  const last = { ...first, id: '2' };
  it('releases the advance once across two deliveries and retries', () => {
    expect(prepaidFulfillment(lines, [])).toMatchObject({
      status: 'pending',
      advance: '100001',
      movements: [],
    });
    expect(prepaidFulfillment(lines, [first])).toMatchObject({
      status: 'partially_fulfilled',
      remainingAdvance: '50001',
      remaining: [{ lineId: 'a', quantity: '5' }],
    });
    expect(prepaidFulfillment(lines, [first, first, last])).toMatchObject({
      status: 'fulfilled',
      advance: '100001',
      remainingAdvance: '0',
      movements: [
        { ...first, appliedAdvance: '50000' },
        { ...last, appliedAdvance: '50001' },
      ],
    });
  });
  it('tracks outstanding free goods independently of money', () => {
    expect(
      prepaidFulfillment([...lines, { lineId: 'b', quantity: '0.1', total: '0' }], [first, last]),
    ).toMatchObject({ remainingAdvance: '0', status: 'partially_fulfilled' });
  });
  it('rejects invalid lines, conflicting retries and excess deliveries', () => {
    expect(() => prepaidFulfillment([], [])).toThrow();
    expect(() => prepaidFulfillment([...lines, ...lines], [])).toThrow();
    for (const change of [
      { quantity: '4' },
      { locationId: '' },
      { lineId: 'b', id: '3' },
      { quantity: '5.01', id: '3' },
      { quantity: '0', id: '3' },
    ]) {
      expect(() => prepaidFulfillment(lines, [first, { ...first, ...change }])).toThrow();
    }
  });
});

describe('settleExchange', () => {
  const sale = {
    orderId: 'o',
    returnId: 'r',
    replacementOrderId: 'n',
    reason: 'Ukuran',
    approvalId: 'a',
    online: true,
    paid: '150000',
    previouslyReturned: '50000',
    returnTotal: '100000',
    replacementTotal: '125000',
  };
  it('settles only the difference in either direction', () => {
    expect(settleExchange(sale)).toMatchObject({
      returnId: 'r',
      replacementOrderId: 'n',
      collect: '25000',
      refund: '0',
    });
    expect(settleExchange({ ...sale, replacementTotal: '90000' })).toMatchObject({
      collect: '0',
      refund: '10000',
    });
  });
  it('rejects offline, excess, unapproved and circular returns', () => {
    for (const change of [
      { online: false },
      { returnTotal: '100001' },
      { approvalId: '' },
      { replacementOrderId: 'o' },
    ])
      expect(() => settleExchange({ ...sale, ...change })).toThrow();
  });
});

describe('directIncentive', () => {
  const context = {
    authorized: true,
    atCheckout: true,
    representsOrganization: false,
    paid: '1000000',
  };
  const payout: Incentive = {
    id: 'i',
    orderId: 'o',
    cashierId: 'c',
    recipient: 'Budi',
    reason: 'Bonus',
    proofId: 'p',
    method: 'cash',
    amount: '50000',
  };
  const enabled = { enabled: true };
  it('keeps the transfer intact and records separate cash expense', () => {
    for (const policy of [enabled, { ...enabled, limit: '50000', percent: '5' }])
      expect(directIncentive(policy, context, payout)).toEqual({
        receiptTotal: '1000000',
        expense: payout,
        netFunds: '950000',
      });
  });
  it('requires both approvals when applicable', () => {
    const policy = { ...enabled, requireSupervisor: true };
    const organization = { ...context, representsOrganization: true };
    expect(() =>
      directIncentive(policy, organization, { ...payout, supervisorApprovalId: 's' }),
    ).toThrow();
    expect(() =>
      directIncentive(policy, organization, { ...payout, organizationApprovalId: 'a' }),
    ).toThrow();
    expect(
      directIncentive(policy, organization, {
        ...payout,
        organizationApprovalId: 'a',
        supervisorApprovalId: 's',
      }).expense,
    ).toMatchObject({ organizationApprovalId: 'a', supervisorApprovalId: 's' });
  });
  it('defaults off and enforces independent limits, permission, proof and timing', () => {
    for (const policy of [{}, { ...enabled, limit: '49999' }, { ...enabled, percent: '4.9999' }])
      expect(() => directIncentive(policy, context, payout)).toThrow();
    for (const change of [{ authorized: false }, { atCheckout: false }])
      expect(() => directIncentive(enabled, { ...context, ...change }, payout)).toThrow();
    for (const change of [
      { recipient: ' ' },
      { reason: '' },
      { proofId: '' },
      { amount: '0' },
      { amount: 'NaN' },
    ])
      expect(() => directIncentive(enabled, context, { ...payout, ...change })).toThrow();
  });
});

describe('incidentalLine and promotionalCart', () => {
  const input = {
    id: 'a',
    serviceVariantId: 'svc',
    description: ' Bungkus ',
    price: '10000',
    quantity: '6',
  };
  const line = incidentalLine(true, input);
  const cart = {
    lines: [line],
    discount: line.discount,
    serviceRate: '0',
    taxRate: '0',
    taxIncluded: false,
  };
  const rule = {
    id: 'p',
    lineId: 'a',
    buy: '2',
    free: '1',
    allowLineDiscount: false,
    allowOrderDiscount: false,
  };
  it('requires permission and preserves the description without stock', () => {
    expect(() => incidentalLine(false, input)).toThrow();
    expect(line).toMatchObject({ variantId: 'svc', description: 'Bungkus', trackStock: false });
  });
  it('applies repeated buy two get one groups and skips smaller quantities', () => {
    expect(promotionalCart(cart, [rule])).toMatchObject({
      applied: [{ ...rule, units: '2', saving: '20000' }],
      totals: { total: '40000' },
    });
    expect(
      promotionalCart({ ...cart, lines: [{ ...line, quantity: '2' }] }, [rule]).applied,
    ).toEqual([]);
    expect(promotionalCart(cart, []).totals.total).toBe('60000');
  });
  it('checks stacking separately before computing line and order discounts', () => {
    const discounted = {
      ...cart,
      lines: [{ ...line, discount: { kind: 'percent' as const, value: '10' } }],
      discount: { kind: 'amount' as const, value: '500' },
    };
    expect(() => promotionalCart(discounted, [rule])).toThrow();
    expect(() => promotionalCart(discounted, [{ ...rule, allowLineDiscount: true }])).toThrow();
    expect(
      promotionalCart(discounted, [{ ...rule, allowLineDiscount: true, allowOrderDiscount: true }])
        .totals.total,
    ).toBe('35500');
  });
  it('rejects duplicate and unknown targets', () => {
    expect(() => promotionalCart(cart, [rule, rule])).toThrow();
    expect(() => promotionalCart(cart, [{ ...rule, lineId: 'x' }])).toThrow();
  });
});
