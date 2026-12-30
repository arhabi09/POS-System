import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import type { ReportResult, ReportFilter, reportAction } from '@pos/contracts';
import type { z } from 'zod';
import { AuthorizationError, DomainError } from '@pos/backend-shared-kernel';
import { metrics, number, rp, ratio, velocity, version, type Fact } from '../domain/metrics.js';
import { inventory, facts, health, type Stock } from './read.js';
type Actor = {
  id: string;
  mid: string;
  permissions: string[];
  outlets: string[];
  is_owner: boolean;
};
type Action = z.infer<typeof reportAction>;
type Page = ReportFilter['page'];
type Finance = () => Promise<{
  current: { cash: string; profit: string; receivable: string; payable: string };
  previous: { profit: string };
  bills: { side: string; party: string; deadline: string; amount: string }[];
  blockers: { reason: string; source: string }[];
}>;
function allow(value: unknown): asserts value {
  if (!value)
    throw new AuthorizationError('REPORT_DENIED', 'Laporan tidak tersedia untuk akses ini.');
}
function rights(a: Actor) {
  const can = (code: string) => a.permissions.includes(code);
  const profit = can('reports.profit'),
    stock = can('inventory.read') || can('accounting.read'),
    sales = profit || can('products.update') || can('sales.create');
  return {
    sales,
    stock,
    profit,
    cost: stock && can('products.view_cost'),
    finance: can('accounting.read') && profit,
    own: !profit && !can('products.update'),
  };
}
function access(a: Actor, f: ReportFilter) {
  const p = rights(a);
  allow(a.outlets.includes(f.outlet) && (p.sales || p.stock));
  if (f.location) allow(p.stock);
  if (['dead', 'stock', 'low'].includes(f.page)) allow(p.stock);
  else if (f.page === 'finance') allow(p.finance);
  else if (f.page !== 'alerts' && f.page !== 'summary') allow(p.sales);
  if (f.cashier) allow(p.sales && (!p.own || f.cashier === a.mid));
  if (f.from > f.to || Date.parse(f.to) - Date.parse(f.from) > 365 * 86400000)
    throw new DomainError('REPORT_RANGE', 'Pilih periode hingga 366 hari.');
  return p;
}
async function put(
  db: EntityManager,
  a: Actor,
  outlet: string,
  kind: string,
  body: unknown,
  id: string = randomUUID(),
) {
  await db.query(
    'INSERT INTO reporting.records(tenant_id,id,outlet_id,actor,kind,body) VALUES($1,$2,$3,$4,$5,$6)',
    [a.id, id, outlet, a.mid, kind, body],
  );
  return { id };
}
export async function original(db: EntityManager, a: Actor, id: string, format?: string) {
  const [row] = await db.query<{ body: { caps: ReturnType<typeof rights>; data: ReportResult } }[]>(
    "SELECT body FROM reporting.records WHERE tenant_id=$1 AND actor=$2 AND id=$3 AND kind='run'",
    [a.id, a.mid, id],
  );
  allow(row);
  const { data, caps } = row.body;
  const now = access(a, data.filter);
  for (const k of Object.keys(now) as (keyof typeof now)[])
    allow(k === 'own' ? !now.own || caps.own : !caps[k] || now[k]);
  if (format) {
    allow(a.permissions.includes('reports.export'));
    await put(db, a, data.filter.outlet, 'export', { id, format });
  }
  return data;
}
export async function action(
  db: EntityManager,
  a: Actor,
  c: Action,
  finance: Finance,
  persist = true,
) {
  if (c.type === 'open') return original(db, a, c.id);
  if (c.type === 'remove') {
    const [row] = await db.query<{ outlet_id: string }[]>(
      "SELECT outlet_id FROM reporting.records WHERE actor=$1 AND id=$2 AND kind='filter'",
      [a.mid, c.id],
    );
    allow(row && a.outlets.includes(row.outlet_id));
    return put(db, a, row.outlet_id, 'remove', c);
  }
  if (c.type === 'threshold') {
    allow(a.is_owner && a.outlets.includes(c.outlet) && rights(a).stock);
    return put(db, a, c.outlet, 'threshold', c);
  }
  const f = c.filter,
    cap = access(a, f),
    { outlet, from, to } = f;
  if (c.type === 'save') return put(db, a, outlet, 'filter', c);
  const [meta] = await db.query<
    {
      name: string;
      at: string;
      start: string;
      end: string;
      closed: boolean;
      days: number;
      custom: number | null;
    }[]
  >(
    `SELECT name,clock_timestamp()::text at,($2::date-($3::date-$2::date+1))::text start,($2::date-1)::text AS end,
 NOT EXISTS(SELECT FROM generate_series(date_trunc('month',$2::date),date_trunc('month',$3::date),interval '1 month') m WHERE NOT EXISTS(SELECT FROM accounting.periods WHERE starts=m::date AND status='locked')) closed,
 coalesce((SELECT (body->>'days')::int FROM reporting.records WHERE outlet_id=$1 AND kind='threshold' AND NOT body?'category' ORDER BY created DESC LIMIT 1),90) days,
 (SELECT (body->>'days')::int FROM reporting.records WHERE outlet_id=$1 AND kind='threshold' AND body->>'category'=$4 ORDER BY created DESC LIMIT 1) custom
 FROM core.outlets WHERE id=$1`,
    [outlet, from, to, f.category ?? null],
  );
  allow(meta);
  const rawWarnings = await db.query<{ kind: string; message: string }[]>(health, [
    outlet,
    to,
    from,
  ]);
  const warnings = cap.own
    ? rawWarnings.map((w) => ({ ...w, message: w.message.split(' · ')[0] ?? '' }))
    : rawWarnings;
  const saved = await db.query<ReportResult['saved']>(
    `SELECT id,body->>'name' name,body->'filter' AS filter FROM reporting.records r WHERE outlet_id=$1 AND actor=$2 AND kind='filter' AND NOT EXISTS(SELECT FROM reporting.records x WHERE x.kind='remove' AND x.actor=r.actor AND x.body->>'id'=r.id::text) ORDER BY created DESC`,
    [outlet, a.mid],
  );
  const data: ReportResult = {
    id: randomUUID(),
    version,
    at: new Date(meta.at).toISOString(),
    outlet: meta.name,
    filter: f,
    comparison: meta.start + ' – ' + meta.end,
    closed: meta.closed,
    partial: warnings.some((w) => w.kind === 'partial'),
    pending: warnings.some((w) => w.kind === 'pending'),
    warnings: [...new Set(warnings.map((w) => w.message))],
    stats: [],
    tables: {},
    days: meta.custom ?? meta.days,
    saved: saved.filter((s) => {
      try {
        access(a, s.filter);
        return true;
      } catch {
        return false;
      }
    }),
    history: await db.query<ReportResult['history']>(
      "SELECT id,created::text at,body->'data'->>'version' version FROM reporting.records WHERE actor=$1 AND outlet_id=$2 AND kind='run' ORDER BY created DESC LIMIT 8",
      [a.mid, outlet],
    ),
    categories: await db.query<ReportResult['categories']>(
      'SELECT id,name FROM catalog.categories ORDER BY name',
    ),
    cashiers:
      cap.sales && !cap.own
        ? await db.query<ReportResult['cashiers']>(
            'SELECT DISTINCT m.id,m.display_name name FROM core.tenant_memberships m JOIN sales.orders o ON o.cashier=m.id WHERE o.outlet_id=$1',
            [outlet],
          )
        : [],
  };
  const table = (key: Page, title: string, headers: string[], rows: string[][]) => {
    data.tables[key] = { title, headers, rows };
  };
  if (cap.sales) {
    const cashier = cap.own ? a.mid : (f.cashier ?? null);
    const all = await db.query<(Fact & { elapsed: boolean })[]>(facts, [
      outlet,
      meta.start,
      to,
      cashier,
      f.category ?? null,
    ]);
    const rows = all.filter((x) => x.day >= from),
      previous = all.filter((x) => x.day < from && (persist || from !== to || x.elapsed));
    const now = metrics(rows),
      prior = metrics(previous);
    data.stats.push(
      ['Penjualan bersih', rp(now.sales), rp(prior.sales)],
      ['Transaksi', number(now.count), number(prior.count)],
      ['Rata-rata pesanan', now.average, prior.average],
      ['Diskon', rp(now.discount), rp(prior.discount)],
    );
    if (cap.profit)
      data.stats.push(
        ['Laba kotor', rp(now.profit), rp(prior.profit)],
        ['Margin kotor', now.margin, prior.margin],
      );
    const extra = cap.profit ? ['HPP', 'Laba kotor', 'Margin'] : [];
    for (const [key, title, label, group] of [
      ['daily', 'Penjualan harian', 'Tanggal', 'day'],
      ['hour', 'Penjualan per jam', 'Jam', 'hour'],
      ['cashier', 'Penjualan per kasir', 'Kasir', 'cashier'],
      ['product', cap.profit ? 'Profitabilitas produk' : 'Penjualan produk', 'SKU', 'sku'],
    ] as const) {
      const grouped = new Map<string, Fact[]>();
      for (const x of rows) {
        const k = x[group],
          list = grouped.get(k) ?? [];
        list.push(x);
        grouped.set(k, list);
      }
      const comparison = new Map<string, number>();
      if (key === 'daily' || key === 'hour') {
        const span = 1 + (Date.parse(to) - Date.parse(from)) / 86400000;
        for (const x of previous) {
          const label =
            key === 'daily'
              ? new Date(Date.parse(x.day) + span * 86400000).toISOString().slice(0, 10)
              : x.hour;
          comparison.set(label, (comparison.get(label) ?? 0) + x.net);
        }
        if (rows.length || previous.length)
          for (let i = 0; i < (key === 'hour' ? 24 : span); i++) {
            const label =
              key === 'hour'
                ? String(i).padStart(2, '0') + ':00'
                : new Date(Date.parse(from) + i * 86400000).toISOString().slice(0, 10);
            if (!grouped.has(label)) grouped.set(label, []);
          }
      }
      const groups = Array.from(grouped, ([name, lines]) => ({
        name,
        m: metrics(lines),
        product: lines[0]?.name ?? '',
      }));
      if (key === 'daily') groups.sort((x, y) => y.name.localeCompare(x.name));
      if (key === 'product') groups.sort((x, y) => y.m.sales - x.m.sales);
      if (key === 'hour') groups.sort((x, y) => x.name.localeCompare(y.name));
      table(
        key,
        title,
        [
          label,
          ...(key === 'product' ? ['Produk', 'Unit'] : []),
          'Transaksi',
          'Kotor',
          'Diskon',
          'Retur',
          'Bersih',
          ...extra,
          ...(key === 'daily' || key === 'hour' ? ['Sebelumnya'] : []),
        ],
        groups.map(({ name, m, product }) => [
          name,
          ...(key === 'product' ? [product, number(m.qty)] : []),
          number(m.count),
          rp(m.gross),
          rp(m.discount),
          rp(m.refund),
          rp(m.sales),
          ...(cap.profit ? [rp(m.cost), rp(m.profit), m.margin] : []),
          ...(key === 'daily' || key === 'hour' ? [rp(comparison.get(name) ?? 0)] : []),
        ]),
      );
    }
    table(
      'receipts',
      'Rincian struk',
      [
        'Tanggal',
        'Struk',
        'SKU',
        'Unit',
        'Bersih',
        ...extra,
        ...(cap.profit ? ['Mutasi'] : []),
        'Pesanan',
      ],
      rows.map((x) => [
        x.day,
        x.receipt,
        x.sku,
        number(x.qty),
        rp(x.net),
        ...(cap.profit
          ? [rp(x.cost), rp(x.net - x.cost), ratio(x.net - x.cost, x.net), x.movements]
          : []),
        x.order_id,
      ]),
    );
    if (!f.category) {
      const payments = await db.query<{ method: string; amount: number; total: string }[]>(
        `SELECT p.method,count(*)::text total,sum(p.amount)::float8 amount FROM payment.payments p JOIN sales.orders o ON o.id=p.order_id WHERE o.outlet_id=$1 AND p.business_date BETWEEN $2 AND $3 AND ($4::uuid IS NULL OR o.cashier=$4) GROUP BY p.method ORDER BY 3 DESC`,
        [outlet, from, to, cashier],
      );
      table(
        'payments',
        'Metode pembayaran',
        ['Metode', 'Pembayaran', 'Nominal'],
        payments.map((x) => [x.method === 'cash' ? 'Tunai' : x.method, x.total, rp(x.amount)]),
      );
    }
  }
  if (cap.stock) {
    const items = await db.query<Stock[]>(inventory, [
      outlet,
      to,
      f.category ?? null,
      f.location ?? null,
      meta.days,
    ]);
    const classified = items.map((x) => ({
      ...x,
      status: x.available <= 0 ? 'Habis' : velocity(x.age, x.quiet, x.days, x.units),
    }));
    const dead = classified.filter((x) => x.status === 'Mati'),
      low = classified.filter((x) => x.available <= x.minimum);
    if (cap.cost)
      data.stats.push(['Modal tertahan', rp(dead.reduce((s, x) => s + x.capital, 0)), '—']);
    if (low.length) data.warnings.push('Stok menipis · ' + String(low.length) + ' posisi');
    for (const [key, title, list] of [
      ['stock', 'Posisi stok', classified],
      ['dead', 'Stok mati', dead],
      ['low', 'Stok menipis', low],
    ] as const)
      table(
        key,
        title,
        [
          'SKU',
          'Produk',
          'Lokasi',
          'Tersedia',
          'Status',
          'Hari tanpa jual',
          'Ambang',
          'Hari tersisa',
          ...(cap.cost ? ['Nilai tersedia'] : []),
          'Varian',
        ],
        list.map((x) => [
          x.sku,
          x.name,
          x.location === 'store' ? 'Toko' : 'Gudang',
          number(x.available),
          x.status,
          String(x.quiet),
          String(x.days),
          x.units && x.available > 0 ? number((x.available * 30) / x.units) : '—',
          ...(cap.cost ? [rp(x.capital)] : []),
          x.variant,
        ]),
      );
  }
  if (cap.finance && !f.category && !f.cashier) {
    const books = await finance();
    data.stats.push(
      ['Laba bersih', rp(Number(books.current.profit)), rp(Number(books.previous.profit))],
      ['Kas tersedia', rp(Number(books.current.cash)), '—'],
      ['Piutang', rp(Number(books.current.receivable)), '—'],
      ['Utang', rp(Number(books.current.payable)), '—'],
    );
    table(
      'finance',
      'Jatuh tempo',
      ['Jenis', 'Pihak', 'Jatuh tempo', 'Sisa'],
      books.bills.map((x) => [x.side, x.party, x.deadline, rp(Number(x.amount))]),
    );
    for (const b of books.blockers)
      if (/pencairan|mutasi bank|pembayaran|berbeda/i.test(b.reason)) {
        data.pending = true;
        data.warnings.push(b.reason + ' · ' + b.source);
      }
  }
  table(
    'alerts',
    'Pusat notifikasi',
    ['Perlu ditinjau'],
    data.warnings.map((w) => [w]),
  );
  if (f.page !== 'summary' && !data.tables[f.page])
    throw new DomainError('REPORT_FILTER', 'Filter tidak berlaku untuk laporan ini.');
  if (persist)
    await put(
      db,
      a,
      outlet,
      'run',
      { caps: cap, data: { ...data, saved: [], history: [] } },
      data.id,
    );
  return data;
}
