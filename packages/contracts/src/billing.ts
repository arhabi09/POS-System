import { z } from 'zod';
export const plans = ['Lite', 'Starter', 'Business', 'Enterprise'] as const;
export const resources = ['outlets', 'staff', 'devices', 'products'] as const;
export const cycles = [1, 3, 6, 12] as const;
const n = z.int().min(0).max(100);
export const addons = z.strictObject({ outlets: n, staff: n, devices: n, products: n });
const selection = z.strictObject({ plan: z.enum(plans), months: z.literal(cycles), addons });
export const billingCommand = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('view') }),
  z.strictObject({ type: z.literal('renew'), enabled: z.boolean() }),
  z.strictObject({ type: z.literal('void'), id: z.uuid() }),
  selection.extend({
    type: z.literal('order'),
    voucher: z.string().trim().toUpperCase().max(40).default(''),
  }),
]);
export const billingPayment = z.strictObject({
  tenant: z.uuid(),
  invoice: z.uuid(),
  event: z.string().trim().min(1).max(128),
  transaction: z.string().trim().min(1).max(128),
  amount: z.int().positive(),
  currency: z.literal('IDR'),
  paid: z.boolean(),
});
export type BillingCommand = z.infer<typeof billingCommand>;
export type BillingPayment = z.infer<typeof billingPayment>;
export type Checkout = z.infer<typeof selection>;
export type Packs = Checkout['addons'];
export type Pricing = {
  version: string;
  monthly: Record<Checkout['plan'], number | null>;
  limits: Record<Checkout['plan'], Record<keyof Packs, number | null>>;
  rates: Packs;
  size: Packs;
  discount: Record<Checkout['months'], number>;
};
export type Invoice = {
  id: string;
  issued: string;
  due: string;
  description: string;
  choice: Checkout;
  lines: [string, number][];
  version: string;
  total: number;
  voucher: string;
  kind: 'upgrade' | 'renewal' | 'start';
  status: 'open' | 'paid' | 'void';
  paid: string | null;
  reference: string | null;
};
export const storageMB = { Lite: 250, Starter: 1000, Business: 5000, Enterprise: null } as const;
export type Billing = {
  free: boolean;
  storageBytes: number;
  choice: Checkout;
  status: string;
  auto: boolean;
  end: string;
  start: string;
  pricing: Pricing;
  used: Packs & { transactions: number };
  limits: Pricing['limits']['Starter'];
  invoices: Invoice[];
  reminders: string[];
  next: Checkout | null;
};
