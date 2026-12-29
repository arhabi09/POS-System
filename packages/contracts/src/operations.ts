import { z } from 'zod';
import { plans, cycles } from './billing';
export const sections = [
  'users',
  'staff',
  'subscriptions',
  'billing',
  'vouchers',
  'storage',
  'activity',
  'security',
  'requests',
  'errors',
  'jobs',
  'sync',
  'audit',
  'metrics',
  'settings',
] as const;
export type OpsSection = (typeof sections)[number];
export const opsQuery = z.strictObject({
  q: z.string().trim().max(100).default(''),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  shop: z.uuid().optional(),
});
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{2,40}$/);
export const opsCommand = z.discriminatedUnion('type', [
  z.strictObject({ type: z.enum(['suspend', 'restore', 'logout']), id: z.uuid() }),
  z
    .strictObject({
      type: z.literal('voucher'),
      code,
      plan: z.enum(plans).nullable(),
      percent: z.int().min(1).max(99),
      months: z.literal(cycles),
      capacity: z.int().positive().max(1000000),
      start: z.iso.date(),
      end: z.iso.date(),
    })
    .refine((v) => v.start <= v.end),
  z.strictObject({ type: z.literal('stop'), code }),
  z.strictObject({
    type: z.literal('settings'),
    days: z.int().min(1).max(90),
    clients: z.boolean(),
  }),
  z.strictObject({
    type: z.literal('contract'),
    id: z.uuid(),
    price: z.int().min(1).max(1000000000),
  }),
  z.strictObject({
    type: z.literal('paid'),
    id: z.uuid(),
    shop: z.uuid(),
    amount: z.int().positive(),
    reference: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_.-]{4,80}$/),
  }),
]);
export type OpsCommand = z.infer<typeof opsCommand>;
export const opsPage = z.object({
  total: z.number(),
  page: z.number(),
  pages: z.number(),
  items: z.array(
    z.object({
      id: z.string(),
      at: z.string(),
      shop: z.string().nullable(),
      fields: z.record(
        z.string(),
        z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.string())]),
      ),
    }),
  ),
});
export type OpsRow = z.infer<typeof opsPage>['items'][number];
export const businessStats = z.object({
  users: z.number(),
  active: z.number(),
  paid: z.number(),
  free: z.number(),
  trial: z.number(),
  stopped: z.number(),
  mrr: z.number(),
  income: z.number(),
  growth: z.array(z.object({ day: z.string(), count: z.number() })),
});
export const clientFault = z.strictObject({
  source: z.enum(['web', 'android', 'cms']),
  kind: z.enum([
    'TypeError',
    'SyntaxError',
    'ReferenceError',
    'RangeError',
    'Error',
    'Promise',
    'Crash',
    'ANR',
    'Native',
    'Fatal',
  ]),
});
