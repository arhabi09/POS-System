import { z } from 'zod';
const s = z.string();
const account = z.object({
  code: s,
  name: s,
  cash: z.boolean(),
  active: z.boolean(),
  heading: z.boolean(),
});
const balance = account.extend({ opening: s, debit: s, credit: s, balance: s });
const summary = z.object({
  from: s,
  to: s,
  totals: balance.array(),
  assets: s,
  liabilities: s,
  equity: s,
  difference: s,
  openingEquity: s,
  capital: s,
  revenue: s,
  sales: s,
  cost: s,
  expenses: s,
  profit: s,
  cash: s,
  openingCash: s,
  operating: s,
  investing: s,
  financing: s,
  receivable: s,
  payable: s,
});
const row = z.object({
  source: s,
  version: z.number(),
  date: s,
  kind: s,
  reference: s,
  debit: s,
  credit: s,
  amount: s,
  order_id: s.nullable(),
});
export const schema = z.object({
  current: summary,
  previous: summary,
  accounts: account.array(),
  rows: row.array(),
  actions: z.array(
    z.object({
      id: s,
      actor: s,
      created: s,
      command: z.object({
        type: s,
        date: s.optional(),
        state: s.optional(),
        reason: s.optional(),
        target: s.optional(),
        approve: z.boolean().optional(),
        original: s.optional(),
        kind: s.optional(),
        lines: z.array(z.object({ code: s, side: s, amount: s })).optional(),
      }),
    }),
  ),
  assets: z.array(z.object({ name: s, location: s, start: s, cost: s, accumulated: s, book: s })),
  bills: z.array(
    z.object({ side: s, party: s, deadline: s, reference: s, amount: s, late: z.number() }),
  ),
  periods: z.array(z.object({ starts: s, status: s, actor: s, reason: s })),
  blockers: z.array(z.object({ reason: s, source: s })),
  plans: z.number(),
  late: z.array(z.object({ date: s, receipt: s, id: s })),
  stock: z.array(z.object({ sku: s, location: s, quantity: s, value: s })),
  shifts: z.array(z.object({ date: s, id: s, status: s, amount: s })),
  products: z.array(z.object({ sku: s, receipt: s, net: s, cost: s, quantity: s, source: s })),
});
export type View = z.infer<typeof schema>;
export type Props = {
  v: View;
  owner: boolean;
  post: boolean;
  save: (data: Record<string, unknown>) => void;
  go: (label: string) => void;
};
export const value = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === 'string' ? v.trim() : '';
};
export const rupiah = (n: string | number) =>
  'Rp' + Number(n).toLocaleString('id-ID', { maximumFractionDigits: 4 });
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
