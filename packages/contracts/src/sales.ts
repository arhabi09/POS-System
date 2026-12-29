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
/** Aplikasi lama dapat mengirim bagian baris minus. Server memakai pembagiannya sendiri. */
const shareSchema = z.string().regex(/^-?(0|[1-9]\d{0,14})$/);
const lineTotals = z.strictObject({
  id: z.uuid(),
  gross: rupiahSchema,
  lineDiscount: rupiahSchema,
  orderDiscount: shareSchema,
  net: shareSchema,
  service: shareSchema,
  tax: shareSchema,
  total: shareSchema,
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
const units = z.string().regex(/^[1-9]\d{0,4}$/);
export const promotionInput = z.strictObject({
  variant: z.uuid(),
  unit: z.uuid(),
  buy: units,
  free: units,
  allowLineDiscount: z.boolean(),
  allowOrderDiscount: z.boolean(),
  start: z.iso.date(),
  end: z.iso.date(),
  enabled: z.boolean(),
});
export const promotionSchema = promotionInput.extend({ id: z.uuid() });
export type Promotion = z.infer<typeof promotionSchema>;
export const saleLine = z.strictObject({
  id: z.uuid(),
  variant: z.uuid(),
  unit: z.uuid(),
  factor: quantitySchema,
  quantity: quantitySchema,
  price: z.string().regex(/^(0|[1-9]\d{0,14})(\.\d{1,4})?$/),
  discount: discountSchema,
  /** Harga diganti kasir dengan persetujuan; `price` adalah harga yang dipakai. */
  incidental: z.string().trim().min(1).max(160).optional(),
  promotion: z.uuid().optional(),
  override: z.strictObject({ approval: z.uuid() }).optional(),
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
  credit: z
    .discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('kasbon'),
        customer: z.uuid(),
        dueDate: date,
        offline: z.boolean(),
        approval: z.uuid().optional(),
      }),
      z.strictObject({ kind: z.literal('tempo'), customer: z.uuid(), dueDate: date }),
      z.strictObject({
        kind: z.literal('digital'),
        transfer: z
          .strictObject({
            id: z.uuid(),
            method: z.uuid(),
            version: z.int().positive(),
            reference: z
              .string()
              .trim()
              .min(1)
              .max(100)
              .regex(/^[^\p{Cc}]+$/u),
            confirmed: z.boolean(),
            evidence: z.uuid().optional(),
          })
          .optional(),
        customer: z.uuid().optional(),
        report: z
          .strictObject({
            id: z.uuid(),
            method: z.uuid(),
            version: z.int().positive(),
            reference: z
              .string()
              .trim()
              .min(1)
              .max(100)
              .regex(/^[^\p{Cc}]+$/u),
            issuedAt: time,
            expiresAt: time,
            confirmed: z.boolean(),
          })
          .optional(),
      }),
    ])
    .optional(),
  payment: z.strictObject({ tendered: rupiahSchema, change: rupiahSchema }),
  /** Persetujuan supervisor untuk menjual melebihi stok Toko (kebijakan allow_with_approval). */
  stockApproval: z.uuid().optional(),
});
export const shiftClosed = z.strictObject({
  shift: z.uuid(),
  counted: z.partialRecord(z.enum(denominations), z.string().regex(/^\d{1,6}$/)),
  countedTotal: rupiahSchema,
  expected: rupiahSchema,
  /** Alasan selisih kas, opsional. */
  reason: reason.optional(),
});

export const cartVoided = z.strictObject({
  id: z.uuid(),
  shift: z.uuid(),
  lines: z.array(saleLine).min(1).max(200),
  total: rupiahSchema,
  reason,
  approval: z.uuid(),
});
export const shiftHandover = z.strictObject({
  shift: z.uuid(),
  to: z.string().trim().min(1).max(32),
  counted: z.partialRecord(z.enum(denominations), z.string().regex(/^\d{1,6}$/)),
  countedTotal: rupiahSchema,
  expected: rupiahSchema,
  approval: z.uuid().optional(),
  /** Alasan selisih kas, opsional. */
  reason: reason.optional(),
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
  z.strictObject({ ...envelope, type: z.literal('sales.cart.voided'), payload: cartVoided }),
  z.strictObject({ ...envelope, type: z.literal('shift.handover'), payload: shiftHandover }),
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
export const approvalActions = ['void', 'refund', 'price', 'handover', 'stock'] as const;
export const approveRequest = z.strictObject({
  code: z.string().trim().min(1).max(32),
  pin: z.string().regex(/^\d{6}$/),
  action: z.enum([...approvalActions, 'credit']),
  reference: z.uuid(),
  amount: rupiahSchema,
});
/**
 * `resellable` mengembalikan barang, atau bahan bila racikan belum dibuat. `damaged` masuk stok
 * rusak. `consumed` tidak mengubah stok maupun HPP.
 */
export const refundConditions = ['resellable', 'damaged', 'consumed'] as const;
export type RefundCondition = (typeof refundConditions)[number];
export const refundRequest = z.strictObject({
  order: z.uuid(),
  lines: z
    .array(
      z.strictObject({
        item: z.uuid(),
        quantity: quantitySchema,
        condition: z.enum(refundConditions),
      }),
    )
    .min(1)
    .max(200),
  reason: reason.regex(/^(?![\s\S]*\b(pin|password|token|bearer|otp)\b)/i),
  approval: z.uuid(),
});
export const refundResult = z.object({ refund: z.uuid(), amount: rupiahSchema });
export const receiptLookup = z.object({
  id: z.uuid(),
  receipt: z.string(),
  total: z.string(),
  items: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      unit: z.string(),
      quantity: z.string(),
      refunded: z.string(),
      total: z.string(),
      /** Nominal yang sudah diretur untuk baris ini. */
      returned: z.string().optional(),
      /** Racikan per pesanan: barangnya tidak pernah masuk stok. */
      prepared: z.boolean().default(false),
    }),
  ),
});
export const stockPolicies = ['block', 'allow', 'allow_with_approval'] as const;
export const salesSettingsSchema = z.object({
  /** Bawaan untuk state yang tersimpan sebelum kebijakan ini ada. */
  stockPolicy: z.enum(stockPolicies).default('block'),
  serviceRate: rate,
  taxRate: rate,
  taxIncluded: z.boolean(),
  maxDiscount: rate,
  tolerance: rupiahSchema,
  outletCode: codeSchema,
  registerCode: codeSchema,
});
export const salesState = z.object({
  promotions: promotionSchema.array().optional(),
  cashier: z.uuid(),
  shift: z.object({ id: z.uuid(), businessDate: date, openingCash: rupiahSchema }).nullable(),
  lastReceipt: z.number().int().nonnegative(),
  /** Tampilkan meja dan pesanan F&B. Bawaan untuk state yang tersimpan sebelum field ini ada. */
  fnb: z.boolean().default(true),
  retail: z.boolean().optional(),
  canCreateRetailItem: z.boolean().optional(),
  settings: salesSettingsSchema,
});
/**
 * Isi satu shift per ID transaksi. `sale`, `in`, `out` dan `refund` menggerakkan laci. `qris`,
 * `transfer`, `edc`, `wallet` dan `credit` tidak. `returned` adalah nilai barang yang diretur.
 */
export const shiftEntryKinds = [
  'sale',
  'in',
  'out',
  'refund',
  'qris',
  'transfer',
  'edc',
  'wallet',
  'credit',
  'void',
  'returned',
] as const;
export const shiftEntriesSchema = z.object({
  entries: z.array(z.object({ id: z.uuid(), kind: z.enum(shiftEntryKinds), amount: z.string() })),
});
export type ShiftEntries = z.infer<typeof shiftEntriesSchema>;
export const salesSettingsInput = z.strictObject({
  outlet: z.uuid(),
  serviceRate: rate,
  taxRate: rate,
  taxIncluded: z.boolean(),
  maxDiscount: rate,
  tolerance: rupiahSchema,
  stockPolicy: z.enum(stockPolicies),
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
      /** Selisih kas yang sudah disetujui dan dijurnal. */
      settled: z.string(),
      cashier: z.string(),
      forcedReason: z.string().nullable(),
      /** Alasan selisih yang diisi kasir saat tutup shift. */
      closeReason: z.string().nullable(),
      refunds: z.string(),
      voids: z.number(),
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
  summary: z.object({
    /** Pendapatan bersih tanpa layanan dan pajak, setelah refund; null tanpa izin laba. */
    revenue: z.string().nullable(),
    /** HPP barang terjual (dari mutasi stok jual) dikurangi HPP refund; null tanpa izin laba. */
    cost: z.string().nullable(),
    /** Lima produk terlaris hari itu menurut nilai penjualan. */
    products: z.array(
      z.object({ variant: z.uuid(), name: z.string(), quantity: z.string(), total: z.string() }),
    ),
  }),
});
/** Detail satu transaksi untuk dashboard: baris, pembayaran dan refund. */
export const orderDetailSchema = z.object({
  id: z.uuid(),
  receipt: z.string(),
  cashier: z.string(),
  register: z.string(),
  occurredAt: z.string(),
  subtotal: z.string(),
  discount: z.string(),
  service: z.string(),
  tax: z.string(),
  total: z.string(),
  tendered: z.string(),
  change: z.string(),
  flags: z.array(z.string()),
  lines: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      unit: z.string(),
      quantity: z.string(),
      price: z.string(),
      total: z.string(),
      refunded: z.string(),
    }),
  ),
  refunds: z.array(
    z.object({ id: z.uuid(), amount: z.string(), reason: z.string(), created: z.string() }),
  ),
});
export type OrderDetail = z.infer<typeof orderDetailSchema>;

export type SyncEvent = z.infer<typeof syncEvent>;
export type PushRequest = z.infer<typeof pushRequest>;
export type PushResult = z.infer<typeof pushResult>;
export type PushStatus = z.infer<typeof pushStatus>;
export type SaleCompleted = z.infer<typeof saleCompleted>;
export type SalesState = z.infer<typeof salesState>;
export type SalesDay = z.infer<typeof salesDaySchema>;
export type ApproveRequest = z.infer<typeof approveRequest>;
export type RefundRequest = z.infer<typeof refundRequest>;
export type ReceiptLookup = z.infer<typeof receiptLookup>;

const snapshotRule = z.object({
  min: z.string(),
  price: z.string(),
  outlet: z.string().nullable(),
  group: z.string(),
  start: z.string().nullable(),
  end: z.string().nullable(),
});
/** Katalog, harga dan stok Toko outlet untuk jualan offline; tanpa harga modal. */
export const snapshotSchema = z.object({
  version: z.string(),
  unchanged: z.literal(true).optional(),
  serverTime: z.string(),
  items: z
    .array(
      z.object({
        variantId: z.uuid(),
        name: z.string(),
        variant: z.string(),
        sku: z.string(),
        category: z.string(),
        units: z.array(
          z.object({
            unit: z.uuid(),
            code: z.string(),
            fractional: z.boolean().default(false),
            factor: z.string(),
            internal: z.string(),
            supplier: z.array(z.string()),
            price: z.string(),
            rules: z.array(snapshotRule),
          }),
        ),
      }),
    )
    .optional(),
  stock: z.array(z.object({ variant: z.uuid(), available: z.string() })).optional(),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

export const deviceStatus = z.strictObject({
  pending: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  lastSync: z.iso.datetime().nullable(),
  deviceTime: z.iso.datetime(),
  appVersion: z.string().max(40),
});
export const devicesSchema = z.array(
  z.object({
    device: z.uuid(),
    register: z.string(),
    cashier: z.string().nullable(),
    pending: z.number(),
    failed: z.number(),
    lastSync: z.string().nullable(),
    reportedAt: z.string().nullable(),
    stale: z.boolean(),
    clockSkew: z.boolean(),
    /** Versi aplikasi kasir dari laporan status terakhir. */
    appVersion: z.string().nullable(),
  }),
);
export const reviewQueueSchema = z.object({
  orders: z.array(
    z.object({
      id: z.uuid(),
      receipt: z.string(),
      cashier: z.string(),
      total: z.string(),
      flags: z.array(z.string()),
      stockApproved: z.boolean(),
      occurredAt: z.string(),
    }),
  ),
  conflicts: z.array(
    z.object({
      id: z.uuid(),
      eventId: z.uuid(),
      type: z.string(),
      device: z.string(),
      received: z.string(),
      /** Alasan event tidak diposting; kosong bila ID sama dikirim dengan isi berbeda. */
      message: z.string().nullable(),
      receipt: z.string().nullable(),
      total: z.string().nullable(),
    }),
  ),
});
export const reviewInput = z.strictObject({
  kind: z.enum(['order', 'conflict']),
  id: z.uuid(),
  note: z.string().trim().min(1).max(250),
});
/** Persetujuan selisih kas. `counted` hanya untuk shift yang ditutup paksa tanpa hitungan. */
export const shiftSettlement = z.strictObject({
  reason: z.string().trim().min(3).max(250),
  counted: rupiahSchema.optional(),
});
export type ShiftSettlement = z.infer<typeof shiftSettlement>;
export type DeviceStatus = z.infer<typeof deviceStatus>;
export type ReviewQueue = z.infer<typeof reviewQueueSchema>;
