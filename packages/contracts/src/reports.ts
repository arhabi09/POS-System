import { z } from 'zod';
export const reportFilter = z.strictObject({
  outlet: z.uuid(),
  from: z.iso.date(),
  to: z.iso.date(),
  category: z.uuid().optional(),
  cashier: z.uuid().optional(),
  location: z.enum(['store', 'warehouse']).optional(),
  page: z
    .enum([
      'summary',
      'daily',
      'product',
      'receipts',
      'cashier',
      'payments',
      'stock',
      'dead',
      'low',
      'alerts',
      'finance',
      'hour',
    ])
    .default('summary'),
});
export const reportAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('run'), filter: reportFilter }),
  z.strictObject({
    type: z.literal('save'),
    filter: reportFilter,
    name: z.string().trim().min(1).max(80),
  }),
  z.strictObject({ type: z.literal('remove'), id: z.uuid() }),
  z.strictObject({ type: z.literal('open'), id: z.uuid() }),
  z.strictObject({
    type: z.literal('threshold'),
    outlet: z.uuid(),
    category: z.uuid().optional(),
    days: z.int().min(1).max(3650),
  }),
]);
export type ReportFilter = z.infer<typeof reportFilter>;
export type ReportTable = { title: string; headers: string[]; rows: string[][] };
export type ReportResult = {
  id: string;
  version: string;
  at: string;
  outlet: string;
  filter: ReportFilter;
  comparison: string;
  closed: boolean;
  partial: boolean;
  pending: boolean;
  warnings: string[];
  stats: [string, string, string][];
  tables: Partial<Record<ReportFilter['page'], ReportTable>>;
  saved: { id: string; name: string; filter: ReportFilter }[];
  history: { id: string; at: string; version: string }[];
  categories: { id: string; name: string }[];
  cashiers: { id: string; name: string }[];
  days: number;
};
