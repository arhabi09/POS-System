import { z } from 'zod';
import { rp, type Api } from '../cash/model';
const s = z.string();
const key = { id: s, supplier: s };
const product = { variant: s, quantity: s, amount: s };
export const dataSchema = z.object({
  rules: z.object({ rise: z.number(), threshold: s }),
  suppliers: z.array(
    z.object({
      ...key,
      code: s,
      name: s,
      kind: s,
      phone: s,
      email: s,
      whatsapp: s,
      address: s,
      tax: s,
      contacts: s,
      accounts: s,
      limit: s,
      terms: z.number(),
      active: z.boolean(),
    }),
  ),
  catalog: z.array(
    z.object({
      variant: s,
      sku: s,
      name: s,
      base: s,
      unit: s,
      code: s,
      factor: s,
      available: s,
      minimum: s,
      target: s,
      incoming: s,
      suggestion: s,
    }),
  ),
  items: z.array(
    z.object({
      ...key,
      ...product,
      side: s,
      position: z.number(),
      number: s,
      source: s,
      location: s,
      remaining: s,
      returned: s,
      bad_returned: s,
      damaged: s,
      final: s,
      refunded: s,
      date: s,
      original: z.object({ rejected: s, bonus: s, quantity: s, unit: s, price: s }),
    }),
  ),
  invoices: z.array(
    z.object({ ...key, date: s, number: s, deadline: s, amount: s, late: z.number(), balance: s }),
  ),
  prices: z.array(
    z.object({ ...product, source: s, supplier: s, created: s, effective: s, fee: s, number: s }),
  ),
  matches: z.array(
    z.object({ invoice: s, receipt: s, quantity: s, temporary: s, final: s, adjustment: s }),
  ),
  funds: z.array(z.object({ supplier: s, kind: s, balance: s })),
  returns: z.array(
    z.object({
      ...key,
      shipment: s,
      receipt: s,
      quantity: s,
      amount: s,
      stock_value: s,
      reason: s,
      outcome: s,
      variant: s.nullable(),
      expected: s.nullable(),
      received: s.nullable(),
    }),
  ),
  history: z.array(
    z.object({
      id: s,
      date: s,
      actor: s,
      created: s,
      command: z.object({
        type: s,
        number: s.optional(),
        reference: s.optional(),
        method: s.optional(),
        amount: s.optional(),
        supplier: s.optional(),
        delivery: s.optional(),
        variant: s.optional(),
        quantity: s.optional(),
        invoiceFile: s.optional(),
        deliveryFile: s.optional(),
        proof: s.optional(),
        items: z.array(z.object({ invoice: s, amount: s })).optional(),
      }),
    }),
  ),
});
export const previewSchema = z.object({
  total: s,
  approval: z.boolean(),
  ack: s,
  lines: z.array(z.object({ ...product, fee: s, net: s, received: s, effective: s })),
  comparison: z.array(
    z.object({ variant: s, previous: s.nullable(), effective: s, warning: z.boolean() }),
  ),
});
export type Data = z.infer<typeof dataSchema>;
export type Supplier = Data['suppliers'][number];
export type Props = {
  data: Data;
  api: Api;
  path: string;
  owner: boolean;
  can: (p: string) => boolean;
  supplier: string;
  choose: (id: string) => void;
  go: (page: number) => void;
  save: (body: Record<string, unknown>, files?: FormData) => void;
  busy: boolean;
};
export const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
/** Pemberitahuan bila penerimaan mengubah HPP transaksi yang sudah tercatat. */
export function correctionNotice(result: unknown) {
  const parsed = z
    .object({ corrections: z.object({ count: z.number(), cogs: s }) })
    .safeParse(result);
  if (!parsed.success || !parsed.data.corrections.count) return '';
  const { count, cogs } = parsed.data.corrections;
  const effect = Number(cogs)
    ? `HPP ${Number(cogs) > 0 ? 'naik' : 'turun'} ${rp(cogs.replace('-', ''))}.`
    : 'Total HPP tetap.';
  return ` ${String(count)} mutasi dikoreksi. ${effect}`;
}
export const str = (f: FormData, k: string) => {
  const value = f.get(k);
  return typeof value === 'string' ? value.trim() : '';
};
export const unique = (data: Data) =>
  data.catalog.filter((v, i, a) => a.findIndex((t) => t.variant === v.variant) === i);
export const name = (d: Data, id: string) => d.catalog.find((v) => v.variant === id)?.name ?? id;
export const vendor = (d: Data, id: string) =>
  d.suppliers.find((t) => t.supplier === id)?.name ?? id;
export const outstanding = (d: Data, id?: string) =>
  d.invoices.filter((b) => (!id || b.supplier === id) && Number(b.balance) > 0);
export const total = (values: (number | string)[]) =>
  values.reduce<number>((a, b) => a + Number(b), 0);
export const balance = (d: Data, id?: string) => total(outstanding(d, id).map((x) => x.balance));
export const number = (v: string | number) =>
  Number(v).toLocaleString('id-ID', { maximumFractionDigits: 6 });
export const methods = [
  ['cash', 'Tunai'],
  ['bank', 'Transfer bank'],
  ['giro', 'Giro'],
  ['wallet', 'Dompet digital'],
] as const;
export const recent = (date: string) => Date.now() - Date.parse(date) < 90 * 86400000;
export function prices(d: Data, variant: string, supplier: string) {
  const list = d.prices.filter((x) => x.variant === variant && x.supplier === supplier);
  const last = list[0],
    previous = list.slice(1).find((p) => Number(p.effective) > 0);
  const change =
    last && previous
      ? (100 * (Number(last.effective) - Number(previous.effective))) / Number(previous.effective)
      : null;
  return { list, last, previous, change, high: change !== null && change > d.rules.rise };
}
