import { z } from 'zod';
export const productTypes = [
  'standard',
  'raw_material',
  'manufactured',
  'composite',
  'service',
  'bundle',
] as const;
export const groupNames = ['all', 'member', 'reseller'] as const;
export const quantitySchema = z
  .string()
  .regex(/^(0|[1-9]\d{0,12})(\.\d{1,6})?$/)
  .refine((v) => /[1-9]/.test(v));
const amount = z.string().regex(/^(0|[1-9]\d{0,14})(\.\d{1,4})?$/);
const title = z.string().trim().min(1).max(100);
const id = z.uuid().optional();
export const categorySchema = z.strictObject({ id, name: title, parent: z.uuid().nullable() });
export const unitSchema = z.strictObject({
  id,
  name: title,
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{1,16}$/),
  /** Boleh dijual dalam jumlah pecahan, misalnya 0,5 kg. */
  fractional: z.boolean().optional(),
});
export const ruleSchema = z
  .strictObject({
    min: quantitySchema,
    price: amount,
    outlet: z.uuid().nullable(),
    group: z.enum(groupNames),
    start: z.iso.date().nullable(),
    end: z.iso.date().nullable(),
  })
  .refine((r) => !r.start || !r.end || r.start <= r.end, 'Rentang tanggal tidak sesuai.');
export type PriceRule = z.infer<typeof ruleSchema>;
const unique = (a: string[]) => new Set(a.map((v) => v.toLowerCase())).size === a.length;
const barcode = z
  .string()
  .trim()
  .regex(/^[!-~]{1,80}$/);
export const packSchema = z
  .strictObject({
    unit: z.uuid(),
    factor: quantitySchema,
    internal: barcode.or(z.literal('')),
    supplier: z.array(barcode).max(30),
    price: amount,
    rules: z.array(ruleSchema).max(100),
  })
  .refine(
    (p) =>
      p.rules.every((a, i) =>
        p.rules
          .slice(i + 1)
          .every(
            (b) =>
              a.group !== b.group ||
              a.outlet !== b.outlet ||
              a.min.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') !==
                b.min.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '') ||
              (a.end && b.start && a.end < b.start) ||
              (b.end && a.start && b.end < a.start),
          ),
      ),
    'Ambang harga bertumpuk di periode yang sama.',
  );
export const variantSchema = z
  .strictObject({
    id,
    name: title,
    active: z.boolean(),
    sku: z.string().trim().toUpperCase().max(100),
    units: z.array(packSchema).min(1).max(30),
  })
  .refine(
    (v) => v.units[0]?.factor === '1' && unique(v.units.map((u) => u.unit)),
    'Satuan dasar harus bernilai 1 dan setiap satuan harus unik.',
  );
export const productSchema = z
  .strictObject({
    id,
    version: z.int().nonnegative(),
    name: z.string().trim().min(1).max(255),
    description: z.string().trim().max(2000),
    type: z.enum(productTypes),
    category: z.uuid().nullable(),
    active: z.boolean(),
    sellable: z.boolean(),
    purchasable: z.boolean(),
    tracked: z.boolean(),
    ingredient: z.boolean(),
    variants: z.array(variantSchema).min(1).max(250),
  })
  .refine(
    (p) => !['service', 'bundle', 'composite'].includes(p.type) || (!p.tracked && !p.ingredient),
    'Jasa, paket dan racikan tidak menyimpan stok fisik sendiri.',
  )
  .refine(
    (p) =>
      unique(p.variants.map((v) => v.name)) &&
      unique(p.variants.map((v) => v.sku).filter(Boolean)) &&
      unique(p.variants.flatMap((v) => (v.id ? [v.id] : []))),
    'Nama varian dan SKU harus unik.',
  )
  .refine((p) => !p.active || p.variants.some((v) => v.active), 'Pilih minimal satu varian aktif.');
export const catalogSchema = z.object({
  categories: z.array(categorySchema.required()),
  units: z.array(unitSchema.required()),
  products: z.array(productSchema),
  limit: z.number().nullable(),
});
export type Catalog = z.infer<typeof catalogSchema>;
export type Product = z.infer<typeof productSchema>;
export type Variant = z.infer<typeof variantSchema>;
export type Pack = z.infer<typeof packSchema>;
export type QuoteInput = z.infer<typeof quoteSchema>;
export const quoteSchema = z.strictObject({
  query: z.string().trim().min(1).max(255),
  quantity: quantitySchema,
  outlet: z.uuid().optional(),
  group: z.enum(groupNames).default('all'),
  date: z.iso.date().optional(),
});
export const offerSchema = z.object({
  name: z.string(),
  variant: z.string(),
  sku: z.string(),
  unit: z.string(),
  price: amount,
  total: z.string(),
  baseQuantity: z.string(),
  baseUnit: z.string(),
  min: z.string(),
  variantId: z.uuid(),
  unitId: z.uuid(),
  fractional: z.boolean().default(false),
});
export type Offer = z.infer<typeof offerSchema>;

// Barcode pemasok tetap teks. Koma memisahkan beberapa kode di editor dan Excel.
export const retailBarcode = barcode.refine((code) => !code.includes(','));
export const retailItemInput = z.strictObject({
  barcode: retailBarcode,
  name: z.string().trim().min(1).max(255),
  price: amount.refine((value) => Number(value) > 0),
});
