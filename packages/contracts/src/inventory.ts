import { z } from 'zod';
import { quantitySchema } from './catalog';
export const placeSchema = z.enum(['store', 'warehouse']);
export type Place = z.infer<typeof placeSchema>;
export const stockAmount = z.union([quantitySchema, z.string().regex(/^0(\.0{1,6})?$/)]);
const line = z.strictObject({ requestId: z.uuid(), variant: z.uuid(), location: placeSchema });
const reason = z.string().trim().min(1).max(250);
const quantity = quantitySchema;
const reference = z.uuid();
export const stockAction = z.discriminatedUnion('kind', [
  line.extend({ kind: z.enum(['opening', 'in']), quantity, cost: stockAmount, reason }),
  line.extend({
    kind: z.enum(['out', 'damage', 'restore', 'reserve', 'request']),
    quantity,
    reason,
  }),
  line.extend({ kind: z.enum(['cancel', 'send', 'approve', 'reject']), reference }),
  line.extend({ kind: z.literal('receive'), reference, quantity }),
  line.extend({
    kind: z.literal('count'),
    quantity: stockAmount,
    reason,
    batch: z.uuid(),
    cost: stockAmount.optional(),
  }),
  line.extend({
    kind: z.literal('rules'),
    minimum: stockAmount,
    target: stockAmount,
    rack: z.string().trim().max(80),
    bin: z.string().trim().max(80),
  }),
]);
export type StockAction = z.infer<typeof stockAction>;
export const stockCommand = z.strictObject({
  outlet: z.uuid(),
  actions: z.array(stockAction).min(1).max(500),
});
export const balanceSchema = z.object({
  physical: z.string(),
  reserved: z.string(),
  damaged: z.string(),
  available: z.string(),
  minimum: z.string(),
  target: z.string(),
  incoming: z.string(),
  suggested: z.string(),
  low: z.boolean(),
  rack: z.string(),
  bin: z.string(),
});
export const stockItemSchema = z.object({
  variant: z.uuid(),
  sku: z.string(),
  name: z.string(),
  category: z.string(),
  unit: z.string(),
  store: balanceSchema,
  warehouse: balanceSchema,
  total: z.string(),
  transit: z.string(),
  average: z.string().optional(),
  value: z.string().optional(),
});
export const stockDocSchema = z.object({
  id: z.uuid(),
  variant: z.uuid(),
  location: placeSchema,
  kind: z.enum(['request', 'reserve', 'count']),
  status: z.enum(['pending', 'sent']),
  quantity: z.string(),
  remaining: z.string(),
  difference: z.string(),
  expected: z.string(),
  reason: z.string(),
  actor: z.string(),
  mid: z.uuid(),
  batch: z.uuid().nullable(),
  created: z.string(),
});
export const inventorySchema = z.object({
  items: z.array(stockItemSchema),
  documents: z.array(stockDocSchema),
});
export type Inventory = z.infer<typeof inventorySchema>;
export type StockItem = z.infer<typeof stockItemSchema>;
export const stockCardSchema = z.array(
  z.object({
    id: z.uuid(),
    reference: z.uuid().nullable(),
    created: z.string(),
    kind: z.string(),
    location: placeSchema,
    actor: z.string(),
    reason: z.string(),
    before: z.string(),
    delta: z.string(),
    after: z.string(),
    reserved: z.string(),
    damaged: z.string(),
    transit: z.string(),
    /** Nilai mutasi termasuk koreksi HPP. */
    value: z.string().optional(),
    correction: z.string().optional(),
    journal: z.string().nullable().optional(),
  }),
);
