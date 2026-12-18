import { z } from 'zod';

import { quantitySchema } from './catalog';

/** Nominal rupiah bulat, tidak negatif. */
export const rupiahSchema = z.string().regex(/^(0|[1-9]\d{0,14})$/);
const rate = z.string().regex(/^(0|[1-9]\d?|100)(\.\d{1,2})?$/);
const reason = z.string().trim().min(1).max(250);
const date = z.iso.date();
const time = z.iso.datetime();
export const denominations = [
  '100000',
  '50000',
  '20000',
  '10000',
  '5000',
  '2000',
  '1000',
  '500',
  '200',
  '100',
] as const;
export const discountSchema = z.strictObject({
  kind: z.enum(['amount', 'percent']),
  value: z.string().regex(/^(0|[1-9]\d{0,14})(\.\d{1,2})?$/),
});
const lineTotals = z.strictObject({
  id: z.uuid(),
  gross: rupiahSchema,
  lineDiscount: rupiahSchema,
  orderDiscount: rupiahSchema,
  net: rupiahSchema,
  service: rupiahSchema,
  tax: rupiahSchema,
  total: rupiahSchema,
});
export const cartTotalsSchema = z.strictObject({
  lines: z.array(lineTotals).min(1),
  subtotal: rupiahSchema,
  lineDiscount: rupiahSchema,
  orderDiscount: rupiahSchema,
  service: rupiahSchema,
  tax: rupiahSchema,
  total: rupiahSchema,
});
/** `<kode outlet>-<kode terminal>-<YYMMDD>-<urutan 4 digit>` */
export const receiptSchema = z.string().regex(/^[A-Z0-9]{1,8}-[A-Z0-9]{1,8}-\d{6}-\d{4,}$/);
export const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{1,8}$/);

export const shiftOpened = z.strictObject({
  shift: z.uuid(),
  openedAt: time,
  openingCash: rupiahSchema,
});
export const cashMoved = z.strictObject({
  id: z.uuid(),
  shift: z.uuid(),
  direction: z.enum(['in', 'out']),
  amount: rupiahSchema.refine((v) => v !== '0'),
  reason,
});
export const saleLine = z.strictObject({
  id: z.uuid(),
  variant: z.uuid(),
  unit: z.uuid(),
  factor: quantitySchema,
  quantity: quantitySchema,
  price: rupiahSchema,
  discount: discountSchema,
});
export const saleCompleted = z.strictObject({
  id: z.uuid(),
  shift: z.uuid(),
  receipt: receiptSchema,
  cashier: z.uuid(),
  lines: z.array(saleLine).min(1).max(200),
  discount: discountSchema,
  serviceRate: rate,
  taxRate: rate,
  taxIncluded: z.boolean(),
  totals: cartTotalsSchema,
  payment: z.strictObject({ tendered: rupiahSchema, change: rupiahSchema }),
});
export const shiftClosed = z.strictObject({
  shift: z.uuid(),
  counted: z.partialRecord(z.enum(denominations), z.string().regex(/^\d{1,6}$/)),
  countedTotal: rupiahSchema,
  expected: rupiahSchema,
});

const envelope = {
  eventId: z.uuid(),
  deviceSeq: z.number().int().positive(),
  occurredAt: time,
  businessDate: date,
  dependsOn: z.array(z.uuid()).max(10),
  payloadHash: z.string().regex(/^[0-9a-f]{64}$/),
};
export const syncEvent = z.discriminatedUnion('type', [
  z.strictObject({ ...envelope, type: z.literal('shift.opened'), payload: shiftOpened }),
  z.strictObject({ ...envelope, type: z.literal('cash.moved'), payload: cashMoved }),
  z.strictObject({ ...envelope, type: z.literal('sales.order.completed'), payload: saleCompleted }),
  z.strictObject({ ...envelope, type: z.literal('shift.closed'), payload: shiftClosed }),
]);
export const pushRequest = z.strictObject({
  deviceId: z.uuid(),
  schemaVersion: z.literal(1),
  deviceTime: time,
  events: z.array(syncEvent).min(1).max(100),
});
export const pushStatus = z.enum(['accepted', 'duplicate', 'conflict', 'rejected', 'retry']);
export const pushResult = z.object({
  events: z.array(
    z.object({ eventId: z.uuid(), status: pushStatus, message: z.string().optional() }),
  ),
});
export const salesSettingsSchema = z.object({
  serviceRate: rate,
  taxRate: rate,
  taxIncluded: z.boolean(),
  maxDiscount: rate,
  outletCode: codeSchema,
  registerCode: codeSchema,
});
export const salesState = z.object({
  cashier: z.uuid(),
  shift: z.object({ id: z.uuid(), businessDate: date, openingCash: rupiahSchema }).nullable(),
  lastReceipt: z.number().int().nonnegative(),
  settings: salesSettingsSchema,
});
export const salesSettingsInput = z.strictObject({
  outlet: z.uuid(),
  serviceRate: rate,
  taxRate: rate,
  taxIncluded: z.boolean(),
  maxDiscount: rate,
  outletCode: codeSchema,
  registers: z.array(z.strictObject({ id: z.uuid(), code: codeSchema })).max(50),
});
export const salesDaySchema = z.object({
  shifts: z.array(
    z.object({
      id: z.uuid(),
      register: z.string(),
      status: z.enum(['open', 'closed']),
      openedBy: z.string(),
      openingCash: z.string(),
      expected: z.string().nullable(),
      countedTotal: z.string().nullable(),
    }),
  ),
  orders: z.array(
    z.object({
      id: z.uuid(),
      receipt: z.string(),
      cashier: z.string(),
      occurredAt: z.string(),
      total: z.string(),
      flags: z.array(z.string()),
    }),
  ),
  settings: salesSettingsSchema.omit({ registerCode: true }).extend({
    registers: z.array(z.object({ id: z.uuid(), name: z.string(), code: z.string() })),
  }),
});

export type SyncEvent = z.infer<typeof syncEvent>;
export type PushRequest = z.infer<typeof pushRequest>;
export type PushResult = z.infer<typeof pushResult>;
export type PushStatus = z.infer<typeof pushStatus>;
export type SaleCompleted = z.infer<typeof saleCompleted>;
export type SalesState = z.infer<typeof salesState>;
export type SalesDay = z.infer<typeof salesDaySchema>;
