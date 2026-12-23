import { z } from 'zod';
import { DomainError } from '@pos/backend-shared-kernel';

const id = z.uuid().toLowerCase();
const label = z.string().trim().min(1).max(160);
const text = z.string().trim().max(1000).default('');
const money = z.string().regex(/^(0|[1-9]\d{0,14})$/);
const positive = money.refine((v) => v !== '0');
const qty = z.string().regex(/^(0|[1-9]\d{0,12})(\.\d{1,6})?$/);
const units = qty.refine((v) => Number(v) > 0);
const discount = z
  .strictObject({ kind: z.enum(['amount', 'percent']), value: money })
  .default({ kind: 'amount', value: '0' });
const base = { id, supplier: id };
const location = z.enum(['store', 'warehouse']);
const method = z.enum(['cash', 'bank', 'giro', 'wallet']);
const line = z.strictObject({
  variant: id,
  unit: id,
  quantity: qty,
  received: qty.optional(),
  bonus: qty.default('0'),
  price: money,
  discount,
  damaged: qty.default('0'),
  rejected: qty.default('0'),
  weight: qty.default('0'),
  manual: money.default('0'),
  link: id.optional(),
});
export const document = z.strictObject({
  ...base,
  type: z.enum(['direct', 'invoice', 'receipt']),
  number: label,
  location,
  delivery: text,
  invoiceFile: id.optional(),
  deliveryFile: id.optional(),
  due: z.iso.date().optional(),
  /** Tanggal barang diterima bila berbeda dari hari ini. */
  received: z.iso.date().optional(),
  pay: method.optional(),
  discount,
  freight: money.default('0'),
  handling: money.default('0'),
  basis: z.enum(['value', 'quantity', 'weight', 'manual']).default('value'),
  lines: z.array(line).min(1).max(100),
  ack: z.string().max(64).optional(),
});
export const command = z.discriminatedUnion('type', [
  document,
  z.strictObject({
    type: z.literal('supplier'),
    ...base,
    code: label,
    name: label,
    kind: z.enum(['distributor', 'produsen', 'grosir', 'perorangan', 'lainnya']).default('lainnya'),
    phone: text,
    email: z.union([z.email(), z.literal('')]).default(''),
    whatsapp: text,
    address: text,
    tax: text,
    contacts: text,
    accounts: text,
    terms: z.int().min(0).max(3650).default(0),
    limit: money.default('0'),
    active: z.boolean().default(true),
  }),
  z.strictObject({
    type: z.literal('policy'),
    id,
    rise: z.int().min(0).max(10000),
    threshold: money,
  }),
  z.strictObject({ ...base, type: z.literal('match'), receipt: id, invoice: id, quantity: units }),
  z.strictObject({
    ...base,
    type: z.literal('advance'),
    method,
    amount: positive,
    reference: label,
    proof: id.optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('pay'),
    method: z.enum(['cash', 'bank', 'giro', 'wallet', 'deposit', 'credit']),
    reference: label,
    proof: id.optional(),
    items: z
      .array(z.strictObject({ invoice: id, amount: positive }))
      .min(1)
      .max(100),
  }),
  z.strictObject({
    ...base,
    type: z.literal('return'),
    receipt: id,
    quantity: units,
    damaged: z.boolean().default(false),
    reason: label,
    shipment: label,
    outcome: z.enum(['refund', 'credit', 'deduct', 'replace', 'exchange']),
    invoice: id.optional(),
    method: method.optional(),
    replacement: id.optional(),
    expected: units.optional(),
  }),
  z.strictObject({
    ...base,
    type: z.literal('replacement'),
    source: id,
    location,
    delivery: label,
  }),
  z.strictObject({ ...base, type: z.literal('draft'), variant: id, quantity: units }),
]);
export type Command = z.infer<typeof command>;
export type Document = z.infer<typeof document>;
export function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new DomainError('PURCHASE_INVALID', message);
}
export const scale = 1000000n;
export function fixed(s: string) {
  const [a = '0', b = ''] = s.split('.');
  return BigInt(a) * scale + BigInt(b.padEnd(6, '0').slice(0, 6));
}
export function decimal(n: bigint) {
  const s = (n < 0n ? -n : n).toString().padStart(7, '0');
  return (
    (n < 0n ? '-' : '') +
    s.slice(0, -6) +
    (s.endsWith('000000') ? '' : '.' + s.slice(-6).replace(/0+$/, ''))
  );
}
export const sum = (a: bigint[]) => a.reduce((n, x) => n + x, 0n);
export const round = (n: bigint, d: bigint) => (n + d / 2n) / d;
function split(total: bigint, weights: bigint[]) {
  if (!total) return weights.map(() => 0n);
  const all = sum(weights);
  ensure(all > 0n, 'Dasar alokasi kosong.');
  const amounts = weights.map((w) => (total * w) / all);
  let rest = total - sum(amounts);
  const ranked = weights
    .map((w, i) => ({ i, r: (total * w) % all }))
    .sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1));
  for (const { i } of ranked) {
    if (!rest) break;
    amounts[i] = (amounts[i] ?? 0n) + 1n;
    rest--;
  }
  return amounts;
}
function deduct(value: bigint, d: Document['discount']) {
  const x = BigInt(d.value);
  ensure(d.kind !== 'percent' || x <= 100n, 'Diskon maksimal 100%.');
  const off = d.kind === 'percent' ? round(value * x, 100n) : x;
  ensure(value >= off, 'Diskon melebihi nilai pembelian.');
  return value - off;
}
export function cost(d: Document, factors: string[]) {
  const q = d.lines.map((l, i) => {
    const factor = fixed(factors[i] ?? '0');
    const n = (fixed(l.quantity) + fixed(l.bonus)) * factor;
    const actual = l.received === undefined ? n : fixed(l.received) * factor;
    ensure(
      (l.received === undefined || d.type === 'direct') &&
        actual > 0n &&
        actual <= n &&
        actual % scale === 0n &&
        fixed(l.damaged) * factor <= actual,
      'Jumlah diterima termasuk bonus harus positif dan tidak melebihi tagihan.',
    );
    ensure(
      n > 0n &&
        n % scale === 0n &&
        (fixed(l.damaged) * factor) % scale === 0n &&
        fixed(l.damaged) * factor <= n,
      'Periksa jumlah diterima, bonus, satuan dan barang rusak.',
    );
    ensure(
      d.type !== 'invoice' || (!fixed(l.damaged) && !fixed(l.rejected)),
      'Kondisi barang dicatat saat penerimaan.',
    );
    ensure(d.type !== 'direct' || !l.link, 'Pembelian langsung sudah dicocokkan.');
    return n / scale;
  });
  const values = d.lines.map((l) =>
    deduct(round(fixed(l.quantity) * BigInt(l.price), scale), l.discount),
  );
  const subtotal = sum(values);
  const discounts = split(subtotal - deduct(subtotal, d.discount), values);
  const net = values.map((x, i) => x - (discounts[i] ?? 0n));
  const fees = BigInt(d.freight) + BigInt(d.handling);
  const weights = d.lines.map((l) => fixed(l.weight));
  if (d.basis === 'weight')
    ensure(
      weights.every((w) => w > 0n),
      'Isi berat total tiap baris.',
    );
  const shares =
    d.basis === 'manual'
      ? d.lines.map((l) => BigInt(l.manual))
      : split(fees, d.basis === 'weight' ? weights : d.basis === 'value' && sum(net) ? net : q);
  ensure(sum(shares) === fees, 'Total alokasi manual harus sama dengan ongkir dan bongkar muat.');
  const total = sum(net) + fees;
  ensure(total < 1000000000000000n, 'Nilai melebihi batas.');
  return {
    total: String(total),
    lines: d.lines.map((l, i) => {
      const quantity = q[i] ?? 1n;
      const amount = (net[i] ?? 0n) + (shares[i] ?? 0n);
      const received =
        l.received === undefined
          ? quantity
          : (fixed(l.received) * fixed(factors[i] ?? '0')) / scale;
      return {
        variant: l.variant,
        received: decimal(received),
        receiptAmount: String(round(amount * received, quantity)),
        quantity: decimal(quantity),
        damaged: decimal((fixed(l.damaged) * fixed(factors[i] ?? '0')) / scale),
        amount: String(amount),
        fee: String(shares[i]),
        net: String(net[i]),
        effective: decimal(round(amount * scale * scale, quantity)),
      };
    }),
  };
}
export function suggested(target: string, available: string, incoming: string) {
  const n =
    fixed(target) -
    (available.startsWith('-') ? -fixed(available.slice(1)) : fixed(available)) -
    fixed(incoming);
  return decimal(n > 0n ? n : 0n);
}
