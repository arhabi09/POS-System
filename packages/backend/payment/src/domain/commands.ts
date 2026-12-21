import { z } from 'zod';

const id = z.uuid().toLowerCase();
const text = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .regex(/^[^\p{Cc}]+$/u);
const money = z.string().regex(/^(0|[1-9]\d{0,14})$/);
const positive = money.refine((v) => /[1-9]/.test(v));
const reference = text.toUpperCase();
const statement = z.strictObject({
  reference,
  amount: positive,
  date: z.iso.date(),
  description: text,
  sender: text.optional(),
});
export const paymentCommandSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('method'),
    id,
    method: id,
    version: z.int().nonnegative(),
    channel: z.enum(['transfer', 'edc', 'wallet', 'qris']),
    payload: z.string().min(1).max(2048).optional(),
    provider: text,
    account: text,
    verification: z.enum(['cashier', 'verifier']),
    terminal: id.optional(),
    enabled: z.boolean(),
    settlementDays: z.int().min(0).max(365).default(1),
  }),
  z.strictObject({
    type: z.literal('cancelled'),
    id,
    method: id,
    version: z.int().positive(),
    amount: positive,
    reference,
    evidence: id,
  }),
  z.strictObject({
    type: z.literal('report'),
    id,
    method: id,
    version: z.int().positive(),
    order: id,
    amount: positive,
    reference,
    evidence: id.optional(),
    issuedAt: z.iso.datetime().optional(),
    expiresAt: z.iso.datetime().optional(),
    paidAt: z.iso.datetime().optional(),
  }),
  z.strictObject({
    type: z.literal('decide'),
    id,
    report: id,
    accept: z.boolean(),
    reason: text.optional(),
  }),
  z.strictObject({
    type: z.literal('resolve'),
    id,
    payment: id,
    evidence: id,
    reason: text,
    destination: z.discriminatedUnion('type', [
      z.strictObject({ type: z.literal('refund'), account: text }),
      z.strictObject({ type: z.literal('deposit'), customer: id, consent: z.literal(true) }),
    ]),
  }),
  z.strictObject({
    type: z.literal('deposit'),
    id,
    customer: id,
    amount: positive,
    account: text,
    reference,
    evidence: id,
  }),
  z.strictObject({ type: z.literal('redeem'), id, customer: id, amount: positive, order: id }),
  z.strictObject({
    type: z.literal('settle'),
    id,
    payment: id,
    gross: positive,
    fee: money,
    bank: text,
    date: z.iso.date(),
    reference,
    evidence: id,
  }),
  z.strictObject({
    type: z.literal('refund'),
    id,
    payment: id,
    amount: positive,
    account: text.optional(),
    reason: text,
    evidence: id,
  }),
  z.strictObject({
    type: z.literal('import'),
    id,
    bank: text,
    rows: z.array(statement).min(1).max(1000),
  }),
  z.strictObject({
    type: z.literal('match'),
    id,
    statement: id,
    items: z
      .array(z.strictObject({ source: id, amount: positive }))
      .min(1)
      .max(100),
  }),
]);
export type PaymentCommand = z.output<typeof paymentCommandSchema>;
export interface PaymentActor {
  businessDate: string;
  id: string;
  outlet: string;
  terminal?: string;
  shift?: string;
  owner: boolean;
  verifier: boolean;
  cashier: boolean;
  pinVerified: boolean;
  specialApproval: boolean;
  approverId?: string;
}
export interface PaymentHooks {
  protectQris(
    payload: string,
    method: string,
    version: number,
  ): { name: string; nmid: string; city: string; provider: string; cipher: Buffer };
  reverse(id: string, order: string, amount: string): Promise<void>;
  journal(
    source: string,
    date: string,
    kind: string,
    lines: { debit: string; credit: string; amount: string }[],
  ): Promise<void>;
  lockOrder(
    order: string,
  ): Promise<{ remaining: string; customer: string | null; businessDate: string }>;
  allocate(id: string, order: string, amount: string): Promise<void>;
  checkCustomer(customer: string): Promise<void>;
}
