import { describe, expect, it } from 'vitest';

import { pushRequest, syncEvent } from './sales';

const id = (n: number) => `0193b2c0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const totals = {
  lines: [
    {
      id: id(9),
      gross: '20000',
      lineDiscount: '0',
      orderDiscount: '0',
      net: '20000',
      service: '0',
      tax: '0',
      total: '20000',
    },
  ],
  subtotal: '20000',
  lineDiscount: '0',
  orderDiscount: '0',
  service: '0',
  tax: '0',
  total: '20000',
};
const sale = {
  eventId: id(1),
  deviceSeq: 2,
  type: 'sales.order.completed',
  occurredAt: '2026-12-18T03:00:00.000Z',
  businessDate: '2026-12-18',
  dependsOn: [id(3)],
  payloadHash: 'a'.repeat(64),
  payload: {
    id: id(4),
    shift: id(5),
    receipt: 'OUT1-KS1-261218-0001',
    cashier: id(6),
    lines: [
      {
        id: id(9),
        variant: id(7),
        unit: id(8),
        factor: '12',
        quantity: '1',
        price: '20000',
        discount: { kind: 'amount', value: '0' },
      },
    ],
    discount: { kind: 'percent', value: '0' },
    serviceRate: '0',
    taxRate: '0',
    taxIncluded: false,
    totals,
    payment: { tendered: '50000', change: '30000' },
  },
};

describe('sales sync contracts', () => {
  it('parses a completed sale', () => {
    expect(syncEvent.parse(sale).type).toBe('sales.order.completed');
  });
  it('rejects an unknown event type', () => {
    expect(() => syncEvent.parse({ ...sale, type: 'sales.order.lost' })).toThrow();
  });
  it('rejects a malformed receipt number', () => {
    expect(() =>
      syncEvent.parse({ ...sale, payload: { ...sale.payload, receipt: 'X-1' } }),
    ).toThrow();
  });
  it('accepts a cash count with only some denominations', () => {
    const close = {
      ...sale,
      type: 'shift.closed',
      payload: {
        shift: id(5),
        counted: { '100000': '5' },
        countedTotal: '500000',
        expected: '500000',
      },
    };
    expect(syncEvent.parse(close).type).toBe('shift.closed');
  });
  it('limits a push to 100 events', () => {
    const events = Array.from({ length: 101 }, () => sale);
    expect(() =>
      pushRequest.parse({ deviceId: id(1), schemaVersion: 1, deviceTime: sale.occurredAt, events }),
    ).toThrow();
  });
});
