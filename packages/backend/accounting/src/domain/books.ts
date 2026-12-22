import { z } from 'zod';
import { DomainError } from '@pos/backend-shared-kernel';
export function valid(v: unknown, message: string): asserts v {
  if (!v) throw new DomainError('BOOK_INVALID', message);
}

const id = z.uuid().toLowerCase(),
  date = z.iso.date(),
  code = z.string().regex(/^[1-6]\d{3,7}$/),
  text = z.string().trim().min(1).max(250);
const money = z.string().regex(/^(0|[1-9]\d{0,13})(\.\d{1,4})?$/);
const amount = money.refine((x) => Number(x) > 0);
const lines = z
  .array(z.strictObject({ code, side: z.enum(['debit', 'credit']), amount }))
  .min(2)
  .max(200);
const entry = { id, date, reason: text, lines };
export const bookCommand = z.discriminatedUnion('type', [
  z.strictObject({
    id,
    type: z.literal('account'),
    code,
    name: text,
    heading: z.boolean().default(false),
    cash: z.boolean().default(false),
  }),
  z.strictObject({ id, type: z.literal('active'), code, active: z.boolean() }),
  z.strictObject({ id, type: z.literal('mapping'), kind: text, original: code, target: code }),
  z.strictObject({
    ...entry,
    type: z.literal('opening'),
    details: z
      .array(z.strictObject({ code, label: text, amount, deadline: date.optional() }))
      .default([]),
  }),
  z.strictObject({
    ...entry,
    type: z.literal('journal'),
    adjust: z.boolean().default(false),
    state: z.enum(['draft', 'submit', 'post']),
  }),
  z.strictObject({
    id,
    type: z.literal('submit'),
    target: id,
  }),
  z.strictObject({
    id,
    type: z.literal('decision'),
    target: id,
    approve: z.boolean(),
    reason: text,
  }),
  z.strictObject({ id, type: z.literal('reverse'), target: id, date, reason: text }),
  z.strictObject({
    id,
    type: z.literal('asset'),
    name: text,
    location: text,
    date,
    start: date,
    cost: amount,
    residual: money,
    months: z.int().positive().max(1200),
    credit: code,
  }),
  z.strictObject({
    ...entry,
    type: z.literal('schedule'),
    adjust: z.boolean().default(false),
    frequency: z.enum(['month', 'week', 'day', 'year']),
    end: date,
  }),
  z.strictObject({ id, type: z.literal('run'), date }),
  z.strictObject({ id, type: z.literal('note'), date, reason: z.string().trim().min(1).max(4000) }),
  z.strictObject({
    id,
    type: z.literal('period'),
    date,
    status: z.enum(['soft', 'locked', 'open']),
    reason: text,
    reviewed: z.boolean().default(false),
  }),
]);
export type Command = z.infer<typeof bookCommand>;
export type Account = {
  code: string;
  name: string;
  cash: boolean;
  active: boolean;
  heading: boolean;
};
export type RecordLine = {
  date: string;
  debit: string;
  credit: string;
  amount: string;
  kind: string;
  source: string;
  version: number;
  reference: string;
  order_id: string | null;
};
export const n = (s: string) => {
  const [a = '0', b = ''] = s.replace(/^-/, '').split('.');
  return (
    (BigInt(a) * 10000n + BigInt(b.padEnd(4, '0').slice(0, 4))) * (s.startsWith('-') ? -1n : 1n)
  );
};
export function fmt(x: bigint) {
  const t = (x < 0n ? -x : x).toString().padStart(5, '0');
  return (
    (x < 0n ? '-' : '') +
    t.slice(0, -4) +
    (t.endsWith('0000') ? '' : '.' + t.slice(-4).replace(/0+$/, ''))
  );
}
export function pair(input: z.infer<typeof lines>) {
  const debit = input.filter((l) => l.side === 'debit').map((l) => ({ ...l, left: n(l.amount) }));
  const credit = input.filter((l) => l.side === 'credit').map((l) => ({ ...l, left: n(l.amount) }));
  valid(
    !debit.some((d) => credit.some((c) => c.code === d.code)),
    'Akun yang sama tidak boleh berada pada kedua sisi.',
  );
  const result = [];
  for (const d of debit)
    for (const c of credit) {
      const x = d.left < c.left ? d.left : c.left;
      if (x) {
        result.push({ debit: d.code, credit: c.code, amount: fmt(x) });
        d.left -= x;
        c.left -= x;
      }
    }
  valid(
    [...debit, ...credit].every((x) => !x.left),
    'Total debit dan kredit harus sama.',
  );
  return result;
}
export function depreciation(cost: string, residual: string, months: number, index: number) {
  const base = n(cost) - n(residual);
  valid(base >= 0n, 'Nilai residu melebihi harga perolehan.');
  const part = (i: number) => (base * BigInt(i) + BigInt(Math.floor(months / 2))) / BigInt(months);
  return fmt(part(index + 1) - part(index));
}
export function summarize(accounts: Account[], rows: RecordLine[], from: string, to: string) {
  const totals = accounts
    .filter((a) => !a.heading)
    .map((a) => {
      let opening = 0n,
        debit = 0n,
        credit = 0n;
      for (const l of rows) {
        if (l.date > to || (l.debit !== a.code && l.credit !== a.code)) continue;
        const value = n(l.amount);
        const dr = l.debit === a.code;
        if (l.date < from) opening += dr ? value : -value;
        else if (dr) debit += value;
        else credit += value;
      }
      return {
        ...a,
        opening: fmt(opening),
        debit: fmt(debit),
        credit: fmt(credit),
        balance: fmt(opening + debit - credit),
      };
    });
  function sum(prefix: string, what: 'opening' | 'change' | 'balance' = 'balance') {
    return totals
      .filter((t) =>
        prefix === 'cash'
          ? t.cash
          : prefix.length >= 4
            ? t.code === prefix
            : t.code.startsWith(prefix),
      )
      .reduce((v, t) => v + (what === 'change' ? n(t.debit) - n(t.credit) : n(t[what])), 0n);
  }
  const profit = (what: 'opening' | 'change' | 'balance') =>
    -sum('4', what) - sum('5', what) - sum('6', what);
  const assets = sum('1'),
    liabilities = -sum('2'),
    equity = -sum('3') + profit('balance');
  const flows = { operating: 0n, investing: 0n, financing: 0n };
  for (const r of rows) {
    if (r.date < from || r.date > to) continue;
    const d = accounts.find((a) => a.code === r.debit)?.cash,
      c = accounts.find((a) => a.code === r.credit)?.cash;
    if (!!c === !!d) continue;
    const other = d ? r.credit : r.debit;
    flows[
      other.startsWith('15') ? 'investing' : /^(3|25)/.test(other) ? 'financing' : 'operating'
    ] += (d ? 1n : -1n) * n(r.amount);
  }
  return {
    from,
    to,
    totals,
    assets: fmt(assets),
    liabilities: fmt(liabilities),
    equity: fmt(equity),
    difference: fmt(assets - liabilities - equity),
    openingEquity: fmt(-sum('3', 'opening') + profit('opening')),
    capital: fmt(-sum('3', 'change')),
    revenue: fmt(-sum('4', 'change')),
    sales: fmt(-sum('41', 'change')),
    cost: fmt(sum('5', 'change')),
    expenses: fmt(sum('6', 'change')),
    profit: fmt(profit('change')),
    cash: fmt(sum('cash')),
    openingCash: fmt(sum('cash', 'opening')),
    operating: fmt(flows.operating),
    investing: fmt(flows.investing),
    financing: fmt(flows.financing),
    receivable: fmt(sum('1103')),
    payable: fmt(-sum('2101')),
  };
}
