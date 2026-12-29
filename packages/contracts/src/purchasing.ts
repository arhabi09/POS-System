import { z } from 'zod';

const s = z.string();
/** Data formulir barang masuk di kasir. */
export const receivingSchema = z.object({
  suppliers: z.array(z.object({ id: s, name: s, terms: z.number() })),
  units: z.array(
    z.object({
      variant: s,
      sku: s,
      name: s,
      base: s,
      unit: s,
      code: s,
      factor: s,
      barcodes: z.array(s),
    }),
  ),
  /** Baris faktur yang barangnya belum datang seluruhnya. Sisa memakai satuan dasar. */
  waiting: z.array(
    z.object({ id: s, supplier: s, variant: s, number: s, position: z.number(), remaining: s }),
  ),
  recent: z.array(z.object({ id: s, number: s, date: s, supplier: s, actor: s, total: s })),
});
export type Receiving = z.infer<typeof receivingSchema>;
export const purchaseQuoteSchema = z.object({
  total: s,
  approval: z.boolean(),
  ack: s,
  lines: z.array(
    z.object({ variant: s, quantity: s, received: s, amount: s, fee: s, effective: s }),
  ),
  comparison: z.array(
    z.object({ variant: s, previous: s.nullable(), effective: s, warning: z.boolean() }),
  ),
});
export type PurchaseQuote = z.infer<typeof purchaseQuoteSchema>;
/** Tautan sekali pakai untuk mengunggah foto dari kasir. */
export const uploadTicketSchema = z.object({ id: s, url: z.url(), headers: z.record(s, s) });
export const uploadResultSchema = z.object({ status: z.literal('ready') });
