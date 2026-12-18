import { describe, expect, it } from 'vitest';

import { deviceStatus, pushRequest, refundRequest, salesSettingsSchema, syncEvent } from './sales';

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
  it('parses a voided cart and a shift handover', () => {
    const voided = {
      ...sale,
      type: 'sales.cart.voided',
      payload: {
        id: id(4),
        shift: id(5),
        lines: sale.payload.lines,
        total: '20000',
        reason: 'Batal',
        approval: id(6),
      },
    };
    expect(syncEvent.parse(voided).type).toBe('sales.cart.voided');
    const handover = {
      ...sale,
      type: 'shift.handover',
      payload: {
        shift: id(5),
        to: 'K02',
        counted: { '1000': '2' },
        countedTotal: '2000',
        expected: '2000',
      },
    };
    expect(syncEvent.parse(handover).type).toBe('shift.handover');
  });
  it('requires an approval for a price override', () => {
    const line = { ...sale.payload.lines[0], override: { price: '15000' } };
    expect(() =>
      syncEvent.parse({ ...sale, payload: { ...sale.payload, lines: [line] } }),
    ).toThrow();
  });
  it('parses a refund request', () => {
    expect(
      refundRequest.parse({
        order: id(1),
        lines: [{ item: id(2), quantity: '1', condition: 'damaged' }],
        reason: 'Cacat',
        approval: id(3),
      }).lines,
    ).toHaveLength(1);
  });
  it('parses a device status report', () => {
    expect(
      deviceStatus.parse({
        pending: 2,
        failed: 0,
        lastSync: sale.occurredAt,
        deviceTime: sale.occurredAt,
        appVersion: '1.0.0',
      }).pending,
    ).toBe(2);
  });
  it('accepts a stock policy and a stock approval on a sale', () => {
    expect(salesSettingsSchema.shape.stockPolicy.parse('allow_with_approval')).toBe(
      'allow_with_approval',
    );
    expect(
      syncEvent.parse({ ...sale, payload: { ...sale.payload, stockApproval: id(7) } }).type,
    ).toBe('sales.order.completed');
  });
  it('defaults the stock policy for state cached before it existed', () => {
    expect(
      salesSettingsSchema.parse({
        serviceRate: '0',
        taxRate: '0',
        taxIncluded: false,
        maxDiscount: '0',
        tolerance: '0',
        outletCode: 'O1',
        registerCode: 'K1',
      }).stockPolicy,
    ).toBe('block');
  });
  it('limits a push to 100 events', () => {
    const events = Array.from({ length: 101 }, () => sale);
    expect(() =>
      pushRequest.parse({ deviceId: id(1), schemaVersion: 1, deviceTime: sale.occurredAt, events }),
    ).toThrow();
  });
});
