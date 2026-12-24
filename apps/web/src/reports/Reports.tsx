import { useEffect, useRef, useState } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import { ArrowUpRight, Bookmark, ChevronRight, RefreshCw, Search } from 'lucide-react';
import { sellsFood, type ReportResult, type ReportFilter, type ReportTable } from '@pos/contracts';
import { useApp } from '../app/session';
import { Card, Button } from '../ui/kit';
import { Section, Table, muted } from '../purchasing/Shared';
import { field } from '../cash/model';
import { Home } from '../app/home';
type Page = ReportFilter['page'];
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
const offset = (d: string, n: number) =>
  new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
const parse = (x = '') => Number(x.replace('Rp', '').replaceAll('.', '').replace(',', '.')) || 0;
const presets = ['Hari ini', 'Kemarin', 'Minggu ini', 'Bulan ini', 'Tahun ini'];
function period(i: number) {
  const day = today(),
    to = i === 1 ? offset(day, -1) : day;
  const from =
    i === 2
      ? offset(day, -((new Date(day).getUTCDay() + 6) % 7))
      : i === 3
        ? day.slice(0, 8) + '01'
        : i === 4
          ? day.slice(0, 4) + '-01-01'
          : to;
  return { from, to };
}
export function Executive() {
  const { session } = useApp();
  return session?.active?.is_owner ? <Reports executive /> : <Home />;
}
export function Reports({ executive = false }: { executive?: boolean }) {
  const { session, outlet } = useApp();
  const hash = useRouterState({ select: (s) => s.location.hash });
  const a = session?.active;
  if (!a || !outlet) return null;
  return (
    <Workspace
      key={[a.id, a.mid, outlet, hash, ...a.permissions].join('/')}
      outlet={outlet}
      executive={executive}
      alerts={hash === 'alerts'}
    />
  );
}
function Workspace({
  outlet,
  executive,
  alerts,
}: {
  outlet: string;
  executive: boolean;
  alerts: boolean;
}) {
  const { api, session, tr } = useApp();
  const a = session?.active;
  const [filter, change] = useState<ReportFilter>(() => ({
    outlet,
    ...period(executive ? 0 : 3),
    page: alerts ? 'alerts' : 'summary',
  }));
  const [data, set] = useState<ReportResult>(),
    [error, fail] = useState(''),
    [busy, lock] = useState(false),
    [search, find] = useState(''),
    [catalog, show] = useState(!executive && !alerts),
    [selected, select] = useState<Page>(filter.page),
    [drill, inspect] = useState<{ key: number; value: string }>(),
    [archive, stored] = useState(false);
  const request = useRef(0);
  async function load(f: ReportFilter, body?: object, old?: string) {
    const id = ++request.current;
    lock(true);
    fail('');
    try {
      if (body) await api('reports', body);
      const result = (await api(
        'reports',
        old ? { type: 'open', id: old } : { type: 'run', filter: f },
      )) as ReportResult;
      if (id !== request.current) return;
      change(result.filter);
      set(result);
      inspect(undefined);
      stored(!!old);
      if (old) {
        show(false);
        select(result.filter.page);
      }
    } catch (e) {
      if (id === request.current) {
        set(undefined);
        fail(
          !navigator.onLine
            ? 'Offline · Hubungkan internet untuk memuat laporan.'
            : e instanceof Error
              ? e.message
              : 'Laporan tidak tersedia.',
        );
      }
    } finally {
      if (id === request.current) lock(false);
    }
  }
  useEffect(() => {
    void load(filter);
    // Workspace remounts when scope changes. Date filters are applied explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function open(page: Page) {
    show(false);
    select(page);
    inspect(undefined);
    window.scrollTo(0, 0);
  }
  async function download(ext: string) {
    if (!data) return;
    lock(true);
    fail('');
    try {
      const params = new URLSearchParams({ page });
      if (drill) params.set(drill.key === 0 ? 'day' : 'sku', drill.value);
      const blob = await api('reports/' + data.id + '/' + ext + '?' + params.toString());
      if (!(blob instanceof Blob)) throw Error();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'laporan-' + data.filter.from + '-' + data.filter.to + '.' + ext;
      link.click();
      setTimeout(() => {
        URL.revokeObjectURL(link.href);
      }, 3000);
    } catch {
      fail('Ekspor gagal. Periksa kembali izin dan koneksi.');
    } finally {
      lock(false);
    }
  }
  const t = data?.tables;
  const page = selected === 'summary' || t?.[selected] ? selected : 'summary';
  const detail = t?.[page];
  const active = data?.filter;
  const title = catalog
    ? 'Laporan'
    : (detail?.title ?? (executive ? tr('Ringkasan usaha', 'Business overview') : 'Ringkasan'));
  const changed =
    !active ||
    Object.keys({ ...filter, ...active }).some(
      (k) => filter[k as keyof ReportFilter] !== active[k as keyof ReportFilter],
    );
  const button = (key: Page, label: string) => (
    <button
      className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-3 text-left font-medium hover:bg-[var(--pos-bg-subtle)]"
      key={key}
      onClick={() => {
        open(key);
      }}
    >
      {label}
      <ChevronRight size={16} />
    </button>
  );
  const searchFor = (label: string) =>
    !search || label.toLowerCase().includes(search.toLowerCase());
  function drillInto(index: number, value: string) {
    open('receipts');
    inspect({ key: index, value });
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {!catalog && (
            <button
              className="mb-1 text-primary"
              onClick={() => {
                if (archive) void load({ ...filter, page: 'summary' });
                show(true);
              }}
            >
              Laporan / Katalog
            </button>
          )}
          <h1 className="text-2xl font-bold">{title}</h1>
          {data && (
            <p className={muted}>
              {data.outlet} · {data.version} · {new Date(data.at).toLocaleString('id-ID')}
              {archive ? ' · Arsip' : ''}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button
            tone="secondary"
            icon={RefreshCw}
            onClick={() => {
              void load(filter);
            }}
          >
            Segarkan
          </Button>
          {data &&
            !catalog &&
            a?.permissions.includes('reports.export') &&
            ['PDF', 'XLSX', 'CSV'].map((ext) => (
              <Button
                key={ext}
                tone="secondary"
                onClick={() => {
                  void download(ext.toLowerCase());
                }}
              >
                {ext}
              </Button>
            ))}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {busy && <Card className="animate-pulse p-6">Memuat laporan…</Card>}
      {data && active && t && (
        <>
          {catalog ? (
            <div className="space-y-4">
              <Card className="flex items-center gap-3 p-3">
                <Search size={18} />
                <input
                  className="w-full bg-transparent"
                  placeholder="Cari laporan, mis. penjualan harian"
                  value={search}
                  onChange={(e) => {
                    find(e.target.value);
                  }}
                />
              </Card>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {(
                  [
                    ['Penjualan', 'summary', 'daily', 'hour', 'cashier', 'product', 'receipts'],
                    ['Persediaan', 'stock', 'low', 'dead'],
                    ['Pembayaran & kas', 'payments', 'finance', 'alerts'],
                  ] as const
                ).map(([group, ...keys]) => {
                  const entries = keys.flatMap((key) => {
                    const label = key === 'summary' ? 'Ringkasan' : t[key]?.title;
                    return label && searchFor(label) ? [button(key, label)] : [];
                  });
                  return entries.length ? (
                    <Section key={group} title={group}>
                      {entries}
                    </Section>
                  ) : null;
                })}
                <Section title="Filter tersimpan">
                  {!data.saved.length && (
                    <p className={muted}>Simpan filter dari penampil laporan.</p>
                  )}
                  {data.saved.map((s) => (
                    <div className="flex justify-between gap-2" key={s.id}>
                      <button
                        className="text-primary"
                        onClick={() => {
                          open(s.filter.page);
                          void load(s.filter);
                        }}
                      >
                        {s.name}
                      </button>
                      <button
                        onClick={() => {
                          void load(filter, { type: 'remove', id: s.id });
                        }}
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                </Section>
                <Section title="Arsip KPI">
                  {data.history.length === 0 && <p>Belum ada arsip.</p>}
                  {data.history.map((s) => (
                    <button
                      className="block text-left text-primary"
                      key={s.id}
                      onClick={() => {
                        void load(filter, undefined, s.id);
                      }}
                    >
                      {new Date(s.at).toLocaleString('id-ID')} · {s.version}
                    </button>
                  ))}
                </Section>
                {a?.permissions.includes('accounting.read') && (
                  <Section title="Pembukuan">
                    <Link className="text-primary" to="/pembukuan">
                      Laba rugi, neraca dan arus kas ↗
                    </Link>
                  </Section>
                )}
                {a &&
                  sellsFood(a.business_type) &&
                  a.permissions.includes('products.view_cost') && (
                    <Section title="F&B">
                      <Link className="text-primary" to="/fnb" hash="Analisis menu">
                        Analisis menu dan yield ↗
                      </Link>
                    </Section>
                  )}
                {a?.permissions.includes('suppliers.read') &&
                  a.permissions.includes('products.view_cost') && (
                    <Section title="Pembelian">
                      <Link className="text-primary" to="/pembelian">
                        Pemasok, utang dan retur ↗
                      </Link>
                    </Section>
                  )}
                <Section title="Laporan terjadwal">
                  <p className={muted}>
                    Pengiriman otomatis melalui email dan WhatsApp tersedia di fase 2.
                  </p>
                  <Button disabled>Tambah jadwal</Button>
                </Section>
              </div>
            </div>
          ) : (
            <>
              <Card className="space-y-3 p-4 print:hidden">
                <div className="flex flex-wrap gap-2">
                  {presets.map((x, i) => (
                    <button
                      key={x}
                      className="rounded-lg bg-[var(--pos-bg-subtle)] px-3 py-2 font-medium"
                      onClick={() => {
                        void load({ ...filter, ...period(i) });
                      }}
                    >
                      {x}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-6">
                  {(['from', 'to'] as const).map((k) => (
                    <label className="min-w-0" key={k}>
                      {k === 'from' ? 'Mulai' : 'Sampai'}
                      <input
                        type="date"
                        value={filter[k]}
                        className={field + ' min-w-0'}
                        onChange={(e) => {
                          change({ ...filter, [k]: e.target.value });
                        }}
                      />
                    </label>
                  ))}
                  {(['category', 'cashier'] as const).map((k) => (
                    <label key={k}>
                      {k === 'category' ? 'Kategori' : 'Kasir'}
                      <select
                        className={field}
                        value={filter[k] ?? ''}
                        onChange={(e) => {
                          change({ ...filter, [k]: e.target.value || undefined });
                        }}
                      >
                        <option value="">Semua sesuai akses</option>
                        {(k === 'category' ? data.categories : data.cashiers).map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  {t.stock && (
                    <label>
                      Lokasi stok
                      <select
                        value={filter.location ?? ''}
                        className={field}
                        onChange={(e) => {
                          change({
                            ...filter,
                            location:
                              e.target.value === 'store'
                                ? 'store'
                                : e.target.value === 'warehouse'
                                  ? 'warehouse'
                                  : undefined,
                          });
                        }}
                      >
                        <option value="">Semua</option>
                        <option value="store">Toko</option>
                        <option value="warehouse">Gudang</option>
                      </select>
                    </label>
                  )}
                  <Button
                    disabled={!filter.from || !filter.to}
                    onClick={() => {
                      void load({ ...filter, page: 'summary' });
                    }}
                  >
                    Terapkan
                  </Button>
                </div>
                <details>
                  <summary className="cursor-pointer font-medium text-primary">
                    Simpan filter
                  </summary>
                  <form
                    className="mt-2 flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const name = new FormData(e.currentTarget).get('name');
                      void load(active, { type: 'save', filter: { ...active, page }, name });
                    }}
                  >
                    <input
                      className={field + ' max-w-xs'}
                      placeholder="Nama filter"
                      required
                      name="name"
                      maxLength={80}
                    />
                    <Button icon={Bookmark} disabled={changed}>
                      Simpan
                    </Button>
                  </form>
                </details>
              </Card>
              <div className="flex flex-wrap items-center gap-2">
                <span className={muted}>
                  {active.from} – {active.to} · Banding {data.comparison}
                </span>
                {data.closed && (
                  <b className="rounded-md bg-[var(--pos-bg-subtle)] p-2">Terkunci</b>
                )}
                {data.partial && (
                  <button
                    className="rounded-lg bg-amber-100 p-2 text-amber-900"
                    onClick={() => {
                      open('alerts');
                    }}
                  >
                    Data sementara · perangkat belum sinkron
                  </button>
                )}
                {data.pending && (
                  <button
                    className="rounded-lg bg-orange-100 p-2 text-orange-900"
                    onClick={() => {
                      open('alerts');
                    }}
                  >
                    Perlu rekonsiliasi
                  </button>
                )}
                {changed && <span>Terapkan perubahan filter untuk memperbarui hasil.</span>}
              </div>
              {page !== 'alerts' && (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                  {data.stats.map(([k, v, prior]) => (
                    <button
                      key={k}
                      className="min-w-0 text-left"
                      onClick={() => {
                        if (k === 'Laba bersih' || k === 'Kas tersedia') {
                          window.location.assign('/pembukuan');
                          return;
                        }
                        open(
                          k === 'Modal tertahan'
                            ? 'dead'
                            : ['Utang', 'Piutang'].includes(k)
                              ? 'finance'
                              : k.includes('kotor')
                                ? 'product'
                                : k === 'Transaksi'
                                  ? 'receipts'
                                  : 'daily',
                        );
                      }}
                    >
                      <Card className="h-full space-y-2 p-4">
                        <span className={muted}>{k}</span>
                        <p className="break-words text-lg font-bold tabular-nums">{v}</p>
                        {prior !== '—' && <p className={muted}>Sebelumnya {prior}</p>}
                      </Card>
                    </button>
                  ))}
                </div>
              )}
              {page !== 'summary' && (
                <button
                  className="text-primary"
                  onClick={() => {
                    open('summary');
                  }}
                >
                  ← Ringkasan
                </button>
              )}
              {page === 'summary' && (
                <>
                  <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
                    {(t.daily || t.hour) && (
                      <Chart
                        data={active.from === active.to ? t.hour : t.daily}
                        onOpen={() => {
                          open(active.from === active.to ? 'hour' : 'daily');
                        }}
                      />
                    )}
                    {t.payments && (
                      <Section title="Metode pembayaran">
                        <Table {...t.payments} />
                      </Section>
                    )}
                  </div>
                  {t.product && (
                    <div className="grid gap-4 xl:grid-cols-2">
                      {[false, true].map((profit) => {
                        const product = t.product;
                        if (!product || (profit && !product.headers.includes('Margin')))
                          return null;
                        const best = [...product.rows]
                          .sort((a, b) => parse(b[profit ? 9 : 2]) - parse(a[profit ? 9 : 2]))
                          .slice(0, 5);
                        return (
                          <Section
                            key={String(profit)}
                            title={profit ? 'Produk paling untung' : 'Produk terlaris'}
                          >
                            <Table
                              headers={
                                profit
                                  ? ['Produk', 'Laba', 'Margin']
                                  : ['Produk', 'Terjual', 'Penjualan']
                              }
                              rows={best.map((r) => [
                                <button
                                  className="text-primary"
                                  onClick={() => {
                                    drillInto(2, r[0] ?? '');
                                  }}
                                >
                                  {r[1]}
                                </button>,
                                r[profit ? 9 : 2],
                                r[profit ? 10 : 7],
                              ])}
                            />
                            {button('product', 'Lihat semua')}
                          </Section>
                        );
                      })}
                    </div>
                  )}
                  <div className="grid gap-2 md:grid-cols-3">
                    {Object.entries(t).map(([key, x]) => button(key as Page, x.title))}
                  </div>
                </>
              )}
              {detail && (
                <Section title={detail.title}>
                  {page === 'daily' && (
                    <Chart
                      data={detail}
                      onOpen={() => {
                        open('receipts');
                      }}
                    />
                  )}
                  {drill && (
                    <button
                      className="text-primary"
                      onClick={() => {
                        inspect(undefined);
                      }}
                    >
                      {drill.value} ×
                    </button>
                  )}
                  {page === 'alerts' && (
                    <div className="flex gap-4 text-primary">
                      {a?.is_owner && <Link to="/perangkat">Perangkat & konflik</Link>}
                      {t.low && (
                        <button
                          onClick={() => {
                            open('low');
                          }}
                        >
                          Stok menipis
                        </button>
                      )}
                    </div>
                  )}
                  {['stock', 'dead', 'low'].includes(page) && (
                    <>
                      <div className="flex flex-wrap gap-3 text-primary">
                        {button('stock', 'Semua stok')}
                        {button('dead', 'Stok mati')}
                        {button('low', 'Stok menipis')}
                      </div>
                      {a?.is_owner && (
                        <form
                          className="flex flex-wrap items-end gap-2"
                          key={data.id}
                          onSubmit={(e) => {
                            e.preventDefault();
                            void load(active, {
                              type: 'threshold',
                              outlet,
                              category: active.category,
                              days: Number(new FormData(e.currentTarget).get('days')),
                            });
                          }}
                        >
                          <label>
                            Ambang stok mati ·{' '}
                            {data.categories.find((x) => x.id === active.category)?.name ??
                              'Bawaan outlet'}{' '}
                            (hari)
                            <input
                              name="days"
                              type="number"
                              min={1}
                              max={3650}
                              required
                              defaultValue={data.days}
                              className={field}
                            />
                          </label>
                          <Button disabled={archive || changed}>Simpan ambang</Button>
                        </form>
                      )}
                      <p className={muted}>
                        Estimasi hari tersisa memakai penjualan 30 hari. Nilai tersedia memakai
                        biaya rata-rata persediaan.
                      </p>
                    </>
                  )}
                  <Table
                    headers={detail.headers}
                    rows={detail.rows
                      .filter((r) => !drill || r[drill.key] === drill.value)
                      .map((r) =>
                        r.map((val, i) => {
                          if (page === 'receipts' && detail.headers[i] === 'Mutasi' && val !== '—')
                            return (
                              <details className="min-w-44 whitespace-normal">
                                <summary className="cursor-pointer text-primary">
                                  Lihat mutasi ({val.split(' | ').length})
                                </summary>
                                {val.split(' | ').map((x) => (
                                  <div
                                    className="max-w-64 break-words border-b py-2 text-xs"
                                    key={x}
                                  >
                                    {x}
                                  </div>
                                ))}
                              </details>
                            );
                          if (i === 0 && (page === 'daily' || page === 'product'))
                            return (
                              <button
                                className="text-primary"
                                onClick={() => {
                                  drillInto(page === 'daily' ? 0 : 2, val);
                                }}
                              >
                                {val} ↗
                              </button>
                            );
                          if (
                            i === 1 &&
                            page === 'receipts' &&
                            (a?.is_owner || a?.permissions.includes('products.update'))
                          )
                            return (
                              <Link
                                className="text-primary"
                                to="/penjualan/$id"
                                params={{ id: r.at(-1) ?? '' }}
                              >
                                {val} ↗
                              </Link>
                            );
                          return val;
                        }),
                      )}
                  />
                </Section>
              )}
            </>
          )}
        </>
      )}
    </fieldset>
  );
}
function scrollToLatest(node: HTMLDivElement | null) {
  if (node) node.scrollLeft = node.scrollWidth;
}
function Chart({ data, onOpen }: { data: ReportTable | undefined; onOpen: () => void }) {
  if (!data) return null;
  const points = data.title.includes('harian') ? [...data.rows].reverse() : data.rows;
  const max = Math.max(
    1,
    ...points.map((x) => Math.max(Math.abs(parse(x[5])), Math.abs(parse(x.at(-1))))),
  );
  return (
    <Section title={data.title}>
      <button onClick={onOpen} className="flex items-center gap-1 text-primary">
        Rincian <ArrowUpRight size={15} />
      </button>
      <div className={muted}>
        <span className="text-primary">● Periode ini</span> · ● Sebelumnya
      </div>
      {!points.length ? (
        <p className={muted}>Belum ada transaksi.</p>
      ) : (
        <div
          ref={scrollToLatest}
          key={points.at(-1)?.[0]}
          className="flex h-48 items-end gap-0.5 overflow-x-auto"
        >
          {points.map((r, i) => (
            <div
              key={r[0]}
              className="flex h-full min-w-2 flex-1 flex-col justify-end gap-2 text-center text-[10px]"
              title={[r[0], r[5], r.at(-1)].join(' · ')}
            >
              <div className="flex h-full items-end justify-center gap-0.5">
                {[r[5], r.at(-1)].map((value, index) => (
                  <div
                    key={index}
                    className={
                      'w-2/5 max-w-3 rounded-t ' +
                      (index ? 'bg-slate-400' : parse(value) < 0 ? 'bg-orange-500' : 'bg-primary')
                    }
                    style={{
                      height: String(Math.max(1, (Math.abs(parse(value)) / max) * 96)) + '%',
                    }}
                  />
                ))}
              </div>
              <span className="relative h-4">
                <span className="absolute right-0 whitespace-nowrap">
                  {(points.length - 1 - i) % Math.ceil(Math.min(points.length, 32) / 6) === 0
                    ? r[0]?.slice(-5)
                    : ''}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}
