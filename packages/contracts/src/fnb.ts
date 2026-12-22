import { z } from 'zod';
const id = z.uuid(),
  text = z.string().trim().min(1).max(100),
  note = z.string().trim().max(220).default(''),
  date = z.iso.date(),
  qty = z.number().min(0.000001).max(1e8).multipleOf(0.000001),
  money = z.int().min(0).max(1e11);
const material = z.strictObject({ variant: id, qty });
const modifier = z.strictObject({
  name: text,
  group: text,
  required: z.boolean(),
  max: z.int().min(1).max(10),
  price: money,
  changes: z.array(z.strictObject({ variant: id, qty: z.number().min(-1e8).max(1e8) })).max(20),
});
const recipe = z.strictObject({
  type: z.literal('recipe'),
  id,
  variant: id,
  mode: z.enum(['fresh', 'batch', 'bundle']),
  effective: date,
  station: text,
  materials: z.array(material).min(1).max(100),
  options: z.array(modifier).max(40),
});
const table = z.strictObject({
  type: z.literal('table'),
  id,
  number: text,
  area: text,
  seats: z.int().min(1).max(200),
  status: z.enum(['Kosong', 'Dipesan', 'Dibersihkan', 'Nonaktif']),
  note,
  x: z.int().min(0).max(99),
  y: z.int().min(0).max(99),
  shape: z.enum(['Kotak', 'Bundar', 'Sofa']),
});
const batch = z.strictObject({
  id,
  type: z.literal('batch'),
  recipe: id.optional(),
  date,
  name: text,
  location: z.enum(['store', 'warehouse']),
  method: z.enum(['weight', 'price', 'manual']),
  inputs: z
    .array(material.extend({ standard: qty }))
    .min(1)
    .max(100),
  outputs: z
    .array(
      z.strictObject({
        variant: id,
        target: qty,
        qty: qty.or(z.literal(0)),
        weight: z.number().nonnegative().max(1e9),
        share: money,
      }),
    )
    .min(1)
    .max(50),
  weight: z.number().nonnegative().max(1e9),
  waste: z.number().nonnegative().max(1e9),
  overhead: money,
  loss: money,
  note,
});
const bill = { id, bill: id, version: z.int().nonnegative() };
export const kitchenCommand = z.discriminatedUnion('type', [
  recipe,
  table,
  batch,
  z.strictObject({
    ...bill,
    type: z.literal('send'),
    channel: z.enum(['Makan', 'Bungkus', 'Ojol']),
    table: text.optional(),
    guests: z.int().min(1).max(200),
    reference: note,
    items: z
      .array(
        z.strictObject({
          variant: id,
          qty: z.int().min(1).max(999),
          options: z.array(text).max(40),
          note,
        }),
      )
      .min(1)
      .max(80),
  }),
  z.strictObject({ ...bill, type: z.literal('move'), table: text }),
  z.strictObject({
    ...bill,
    type: z.literal('merge'),
    other: id,
    otherVersion: z.int().positive(),
  }),
  z.strictObject({
    ...bill,
    type: z.literal('ticket'),
    ticket: id,
    status: z.enum(['Disiapkan', 'Siap', 'Disajikan', 'Cetak ulang']),
  }),
  z.strictObject({
    ...bill,
    type: z.literal('split'),
    method: z.enum(['items', 'equal', 'amount']),
    count: z.int().min(2).max(50).optional(),
    amounts: z.array(money).max(50).optional(),
    groups: z.array(z.array(id)).max(50).optional(),
  }),
  z.strictObject({ ...bill, type: z.literal('pay'), part: z.int().nonnegative(), tendered: money }),
  z.strictObject({ ...bill, type: z.literal('cancel'), wasted: z.array(id), reason: text }),
]);
export type KitchenCommand = z.output<typeof kitchenCommand>;
export type Recipe = Extract<KitchenCommand, { type: 'recipe' }>;
export type DiningTable = Extract<KitchenCommand, { type: 'table' }>;
export type Batch = Extract<KitchenCommand, { type: 'batch' }>;
export type Ingredient = { variant: string; qty: number };
export type MenuItem = {
  variant: string;
  name: string;
  unit: string;
  sku: string;
  label: string;
  price: number;
  tracked: boolean;
  sellable: boolean;
  available: number;
  cost?: number;
  capacity?: number;
  estimated?: number;
  limiting?: string;
  units: { name: string; factor: number }[];
};
export type KitchenLine = {
  id: string;
  variant: string;
  unit: string;
  name: string;
  price: number;
  qty: number;
  options: string[];
  note: string;
  station: string;
  ticket: string;
  status: string;
  copies: number;
  versions: string[];
  ingredients: Ingredient[];
  total: number;
  net: number;
  cost?: number;
  standard?: number;
};
export type Bill = {
  id: string;
  version: number;
  shift: string;
  channel: string;
  table: string;
  guests: number;
  reference: string;
  opened: string;
  items: KitchenLine[];
  total: number;
  parts: { amount: number; items: string[]; paid: boolean }[];
  status: 'open' | 'paid' | 'cancelled' | 'merged';
  serviceRate: string;
  taxRate: string;
  taxIncluded: boolean;
  receipt?: string;
  closed?: string;
  wasted?: string[];
};
export type BatchResult = Batch & { cost: number; values: number[]; actual: number[] };
export type KitchenView = {
  date: string;
  tables: DiningTable[];
  recipes: Recipe[];
  menu: MenuItem[];
  bills: Bill[];
  batches: BatchResult[];
};
