import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Download, Lock, Printer, Search, TriangleAlert, Check } from 'lucide-react';
import { orderDetailSchema, salesDaySchema, type OrderDetail, type SalesDay } from '@pos/contracts';
import { useApp } from '../app/session';
import { Alert, Button, Card, cx } from '../ui/kit';
import { Badge, Confirm, Modal, Table } from '../ui/dialog';
import { filterOrders, shiftDifference, tabCounts, type Tab } from './filter';

const rupiah = (v: string | number) => 'Rp' + Math.round(Number(v)).toLocaleString('id-ID');
const jakarta = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

/** Frame "Penjualan · Daftar transaksi": filter, tab status, tabel transaksi dan shift hari itu. */
export function SalesPage() {
  const { tr, api, run, busy, error, outlet, session, prefs } = useApp();
  const active = session?.active;
  const [day, setDay] = useState(jakarta);
  const [data, setData] = useState<{ key: string; value: SalesDay }>();
  const [tab, setTab] = useState<Tab>('all');
  const [cashier, setCashier] = useState('');
  const [query, setQuery] = useState('');
  const [closing, setClosing] = useState<string>();
  const [detail, setDetail] = useState<OrderDetail>();
  const openDetail = (id: string) => {
    run(async () => {
      setDetail(orderDetailSchema.parse(await api(`sales/${outlet}/orders/${id}`)));
    });
  };
  const [failedState, setFailedState] = useState({ key: '', message: '' });
  const key = `${outlet}|${day}`;
  // Hanya balasan untuk filter terbaru yang dipakai; balasan lama yang datang belakangan diabaikan.
  const latest = useRef(key);
  const load = () => {
    const asked = key;
    return api(`sales/${outlet}?date=${day}`).then(
      (d) => {
        if (latest.current !== asked) return;
        setData({ key: asked, value: salesDaySchema.parse(d) });
        setFailedState({ key: asked, message: '' });
      },
      (err: unknown) => {
        if (latest.current !== asked) return;
        setFailedState({
          key: asked,
          message: err instanceof Error ? err.message : tr('Gagal memuat.', 'Failed to load.'),
        });
      },
    );
  };
  useEffect(() => {
    latest.current = key;
    if (outlet) void load();
    // Dimuat ulang saat outlet atau tanggal berganti; api berubah tiap render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const current = data?.key === key ? data.value : undefined;
  // Galat filter sebelumnya tidak ditampilkan setelah filter berganti.
  const failed = failedState.key === key ? failedState.message : '';
  const canClose =
    !!active && (active.is_owner || active.permissions.includes('sales.void.approve'));
  const orders = current?.orders ?? [];
  const shown = filterOrders(orders, tab, cashier, query);
  const counts = tabCounts(orders);
  const total = orders.reduce((n, o) => n + Number(o.total), 0);
  const cashiers = [...new Set(orders.map((o) => o.cashier))].sort();
  const flag = (f: string) =>
    f === 'stock_short'
      ? tr('Stok kurang', 'Stock short')
      : f === 'cashier_review'
        ? tr('Cek kasir', 'Cashier review')
        : tr('Cek harga', 'Price review');
  const time = (iso: string) =>
    new Date(iso.includes('T') ? iso : iso.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'))
      .toLocaleTimeString(prefs.locale === 'id' ? 'id-ID' : 'en-GB', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
      })
      .replace(':', '.');
  const exportCsv = () => {
    const rows = [
      ['No. struk', 'Waktu', 'Kasir', 'Total', 'Status'],
      ...shown.map((o) => [o.receipt, time(o.occurredAt), o.cashier, o.total, o.flags.join(' ')]),
    ];
    // Sel yang diawali = + - @ dinetralkan agar tidak dijalankan sebagai rumus oleh spreadsheet.
    const cell = (c: string) => `"${(/^[=+\-@\t\r]/.test(c) ? "'" + c : c).replace(/"/g, '""')}"`;
    const blob = new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `transaksi-${day}.csv`;
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
    }, 0);
  };
  const tabs: { key: Tab | 'verify' | 'tempo' | 'refund'; label: string; count?: number }[] = [
    { key: 'all', label: tr('Semua', 'All'), count: counts.all },
    { key: 'done', label: tr('Selesai', 'Completed'), count: counts.done },
    { key: 'review', label: tr('Perlu ditinjau', 'Needs review'), count: counts.review },
    { key: 'verify', label: tr('Menunggu verifikasi', 'Awaiting verification') },
    { key: 'tempo', label: 'Tempo' },
    { key: 'refund', label: tr('Direfund', 'Refunded') },
  ];
  const chip =
    'flex h-9 items-center gap-1.5 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-strong)] bg-[var(--pos-bg-surface)] px-3 text-[13px] font-semibold';
  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1.5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--pos-text-muted)]">
            {tr('Penjualan', 'Sales')} <ChevronRight size={12} />
            <span className="text-[var(--pos-text-secondary)]">
              {tr('Transaksi', 'Transactions')}
            </span>
          </p>
          <h1 className="text-[26px] font-bold">{tr('Transaksi', 'Transactions')}</h1>
          <p className="text-sm text-[var(--pos-text-secondary)]">
            {tr(`${String(orders.length)} transaksi`, `${String(orders.length)} transactions`)} ·{' '}
            {rupiah(total)}
          </p>
        </div>
        <div className="flex gap-2.5">
          <Button
            tone="secondary"
            icon={Printer}
            onClick={() => {
              window.print();
            }}
          >
            {tr('Cetak laporan shift', 'Print shift report')}
          </Button>
          <Button tone="secondary" icon={Download} disabled={!shown.length} onClick={exportCsv}>
            {tr('Ekspor', 'Export')}
          </Button>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className={cx(chip, 'w-[300px] font-normal')}>
          <Search size={16} className="text-[var(--pos-text-muted)]" />
          <input
            aria-label={tr('Cari transaksi', 'Search transactions')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            placeholder={tr('Cari no. struk atau nominal', 'Receipt no. or amount')}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--pos-text-muted)]"
          />
        </label>
        <input
          type="date"
          aria-label={tr('Tanggal', 'Date')}
          value={day}
          max={jakarta()}
          onChange={(e) => {
            if (e.target.value) setDay(e.target.value);
          }}
          className={cx(
            chip,
            'border-[var(--pos-action-primary)] bg-[var(--pos-action-secondary)] text-[var(--pos-action-primary)]',
          )}
        />
        <select
          aria-label={tr('Kasir', 'Cashier')}
          value={cashier}
          onChange={(e) => {
            setCashier(e.target.value);
          }}
          className={chip}
        >
          <option value="">{tr('Semua kasir', 'All cashiers')}</option>
          {cashiers.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <span className="flex-1" />
        <button
          type="button"
          className="text-[13px] font-semibold text-[var(--pos-action-primary)]"
          onClick={() => {
            setQuery('');
            setCashier('');
            setTab('all');
            setDay(jakarta());
          }}
        >
          Reset
        </button>
      </div>
      <div
        role="tablist"
        className="mb-4 flex overflow-x-auto border-b border-[var(--pos-border-default)]"
      >
        {tabs.map((t) => {
          const soon = t.count === undefined;
          const on = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={on}
              disabled={soon}
              title={soon ? tr('Segera hadir', 'Coming soon') : undefined}
              onClick={() => {
                setTab(t.key as Tab);
              }}
              className={cx(
                '-mb-px flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-sm whitespace-nowrap',
                on
                  ? 'border-[var(--pos-action-primary)] font-bold text-[var(--pos-action-primary)]'
                  : 'border-transparent font-medium text-[var(--pos-text-secondary)]',
                soon && 'opacity-50',
              )}
            >
              {t.label}
              {!soon && (
                <span
                  className={cx(
                    'rounded-full px-1.5 text-[11px] font-bold',
                    on ? 'bg-[var(--pos-action-secondary)]' : 'bg-[var(--pos-bg-subtle)]',
                  )}
                >
                  {t.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <Alert text={failed || error} />
      {!current && !failed ? (
        <p className="py-10 text-center text-sm text-[var(--pos-text-secondary)]">
          {tr('Memuat transaksi…', 'Loading transactions…')}
        </p>
      ) : (
        <Table
          head={[
            { label: tr('No. struk', 'Receipt no.') },
            { label: tr('Waktu', 'Time') },
            { label: tr('Kasir', 'Cashier') },
            { label: 'Total', align: 'end' },
            { label: tr('Metode', 'Method') },
            { label: 'Status' },
            { label: tr('Sinkron', 'Sync'), align: 'center' },
          ]}
        >
          {shown.map((o) => (
            <tr
              key={o.id}
              onClick={() => {
                openDetail(o.id);
              }}
              className="cursor-pointer hover:bg-[var(--pos-bg-subtle)]"
            >
              <td className="font-semibold">
                <button
                  type="button"
                  className="hover:underline"
                  aria-label={`${o.receipt}, ${tr('lihat detail', 'view detail')}`}
                >
                  {o.receipt}
                </button>
              </td>
              <td className="font-medium">{time(o.occurredAt)}</td>
              <td className="font-medium">{o.cashier}</td>
              <td className="text-right font-bold">{rupiah(o.total)}</td>
              <td className="font-medium">{tr('Tunai', 'Cash')}</td>
              <td>
                {o.flags.length ? (
                  <span className="flex flex-wrap gap-1">
                    {o.flags.map((f) => (
                      <Badge key={f} tone="warning" icon={TriangleAlert} label={flag(f)} />
                    ))}
                  </span>
                ) : (
                  <Badge tone="success" icon={Check} label={tr('Selesai', 'Completed')} />
                )}
              </td>
              <td className="text-center">
                <Check
                  size={16}
                  className="inline text-[var(--pos-status-success)]"
                  aria-label={tr('Tersinkron', 'Synced')}
                />
              </td>
            </tr>
          ))}
          {shown.length === 0 && (
            <tr>
              <td colSpan={7} className="text-center text-[var(--pos-text-secondary)]">
                {tr('Belum ada transaksi di daftar ini.', 'No transactions in this list.')}
              </td>
            </tr>
          )}
        </Table>
      )}
      <h2 className="mt-8 mb-3 text-lg font-bold">{tr('Shift', 'Shifts')}</h2>
      <div className="grid gap-3 md:grid-cols-2">
        {current?.shifts.map((s) => {
          const diff = shiftDifference(s);
          return (
            <Card key={s.id} className="grid gap-2 p-5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[15px] font-bold">{s.register}</span>
                <Badge
                  tone={s.status === 'open' ? 'success' : 'offline'}
                  label={s.status === 'open' ? tr('Terbuka', 'Open') : tr('Ditutup', 'Closed')}
                />
              </div>
              <span className="text-[var(--pos-text-secondary)]">
                {s.openedBy} → {s.cashier} · {tr('Kas awal', 'Opening')} {rupiah(s.openingCash)}
              </span>
              {diff !== null && (
                <span>
                  {tr('Seharusnya', 'Expected')} {rupiah(s.expected ?? 0)} ·{' '}
                  {tr('Dihitung', 'Counted')} {rupiah(s.countedTotal ?? 0)} ·{' '}
                  <b
                    className={
                      diff ? 'text-[var(--pos-status-danger)]' : 'text-[var(--pos-status-success)]'
                    }
                  >
                    {tr('Selisih', 'Difference')} {rupiah(diff)}
                  </b>
                </span>
              )}
              <span className="text-[var(--pos-text-muted)]">
                Refund {rupiah(s.refunds)} · Void {s.voids}
                {s.forcedReason && ` · ${tr('Ditutup paksa', 'Force closed')}: ${s.forcedReason}`}
              </span>
              {s.status === 'open' && canClose && (
                <div>
                  <Button
                    tone="ghost"
                    icon={Lock}
                    size={36}
                    onClick={() => {
                      setClosing(s.id);
                    }}
                  >
                    {tr('Tutup paksa', 'Force close')}
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
        {current && !current.shifts.length && (
          <p className="text-sm text-[var(--pos-text-secondary)]">
            {tr('Belum ada shift.', 'No shifts yet.')}
          </p>
        )}
      </div>
      {detail && (
        <Modal
          open
          wide
          title={`${tr('Transaksi', 'Transaction')} ${detail.receipt}`}
          onClose={() => {
            setDetail(undefined);
          }}
        >
          <div className="grid gap-4 text-sm">
            <p className="text-[var(--pos-text-secondary)]">
              {time(detail.occurredAt)} · {detail.cashier} · {detail.register}
            </p>
            <table className="w-full">
              <thead>
                <tr className="text-left text-xs text-[var(--pos-text-secondary)]">
                  <th className="py-2 font-semibold">{tr('Barang', 'Item')}</th>
                  <th className="py-2 text-right font-semibold">{tr('Jumlah', 'Qty')}</th>
                  <th className="py-2 text-right font-semibold">{tr('Harga', 'Price')}</th>
                  <th className="py-2 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody>
                {detail.lines.map((l) => (
                  <tr key={l.id} className="border-t border-[var(--pos-border-default)]">
                    <td className="py-2.5">
                      <span className="font-medium">{l.name}</span>
                      {Number(l.refunded) > 0 && (
                        <span className="ml-2 text-xs font-semibold text-[var(--pos-status-danger)]">
                          {tr('direfund', 'refunded')} {l.refunded}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-right">
                      {l.quantity} {l.unit}
                    </td>
                    <td className="py-2.5 text-right">{rupiah(l.price)}</td>
                    <td className="py-2.5 text-right font-semibold">{rupiah(l.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="grid gap-1.5 rounded-[var(--pos-radius-md)] bg-[var(--pos-bg-subtle)] p-4">
              {[
                ['Subtotal', detail.subtotal],
                [tr('Diskon', 'Discount'), detail.discount],
                [tr('Layanan', 'Service'), detail.service],
                [tr('Pajak', 'Tax'), detail.tax],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between text-[var(--pos-text-secondary)]">
                  <span>{k}</span>
                  <span>{rupiah(v ?? '0')}</span>
                </div>
              ))}
              <div className="flex justify-between border-t border-[var(--pos-border-default)] pt-2 text-base font-bold">
                <span>Total</span>
                <span>{rupiah(detail.total)}</span>
              </div>
              <div className="flex justify-between text-[var(--pos-text-secondary)]">
                <span>{tr('Tunai diterima · kembalian', 'Cash received · change')}</span>
                <span>
                  {rupiah(detail.tendered)} · {rupiah(detail.change)}
                </span>
              </div>
            </div>
            {detail.refunds.length > 0 && (
              <div className="grid gap-2">
                <h3 className="font-semibold">Refund</h3>
                {detail.refunds.map((f) => (
                  <div key={f.id} className="flex justify-between gap-3">
                    <span className="text-[var(--pos-text-secondary)]">{f.reason}</span>
                    <span className="font-semibold text-[var(--pos-status-danger)]">
                      −{rupiah(f.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs text-[var(--pos-text-muted)]">
              {tr(
                'Refund dilakukan dari aplikasi kasir dengan persetujuan supervisor.',
                'Refunds are made from the register with supervisor approval.',
              )}
            </p>
          </div>
        </Modal>
      )}
      <Confirm
        open={!!closing}
        danger
        title={tr('Tutup paksa shift?', 'Force close this shift?')}
        body={tr(
          'Shift ditutup tanpa hitung kas dari kasir. Transaksi yang belum terkirim dari perangkat tetap diterima.',
          'The shift closes without a cash count. Unsent device transactions are still accepted.',
        )}
        reason={tr('Alasan tutup paksa', 'Reason')}
        action={tr('Tutup paksa', 'Force close')}
        busy={busy}
        onCancel={() => {
          setClosing(undefined);
        }}
        onConfirm={(reason) => {
          const id = closing;
          setClosing(undefined);
          run(async () => {
            await api(`sales/shifts/${id ?? ''}/close`, { reason });
            await load();
          });
        }}
      />
    </>
  );
}
