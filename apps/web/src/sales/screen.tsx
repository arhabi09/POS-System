import { useState, type SubmitEvent } from 'react';
import { ArrowLeft, RefreshCw, Receipt } from 'lucide-react';
import {
  devicesSchema,
  reviewQueueSchema,
  salesDaySchema,
  type ReviewQueue,
  type SalesDay,
} from '@pos/contracts';
import type { z } from 'zod';
import { type Active, type Translate, rupiah } from '../catalog/model';

type Props = {
  active: Active;
  initial: SalesDay;
  date: string;
  tr: Translate;
  close: () => void;
  busy: boolean;
  error: string;
  api: (path: string, body?: unknown) => Promise<unknown>;
  run: (work: () => Promise<void>) => void;
};
const text = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === 'string' ? v.trim() : '';
};
export function SalesScreen({ active, initial, date, tr, close, busy, error, api, run }: Props) {
  const [outlet, setOutlet] = useState(active.outlets[0] ?? '');
  const [day, setDay] = useState(date);
  const [data, setData] = useState(initial);
  const [devices, setDevices] = useState<z.infer<typeof devicesSchema>>();
  const [queue, setQueue] = useState<ReviewQueue>();
  function loadDevices() {
    run(async () => {
      setDevices(devicesSchema.parse(await api(`sales/${outlet}/devices`)));
    });
  }
  function loadQueue() {
    run(async () => {
      setQueue(reviewQueueSchema.parse(await api(`sales/${outlet}/review`)));
    });
  }
  function resolve(kind: 'order' | 'conflict', id: string) {
    const note = window.prompt(tr('Catatan tinjauan', 'Review note'));
    if (!note) return;
    run(async () => {
      await api('sales/reviews', { kind, id, note });
      setQueue(reviewQueueSchema.parse(await api(`sales/${outlet}/review`)));
    });
  }
  const total = data.orders.reduce((n, o) => n + Number(o.total), 0);
  function reload(o: string, d: string) {
    setOutlet(o);
    setDay(d);
    run(async () => {
      setData(salesDaySchema.parse(await api(`sales/${o}?date=${d}`)));
    });
  }
  function save(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(async () => {
      await api('sales/settings', {
        outlet,
        serviceRate: text(f, 'service') || '0',
        taxRate: text(f, 'tax') || '0',
        taxIncluded: f.get('included') === 'on',
        maxDiscount: text(f, 'discount') || '0',
        tolerance: text(f, 'tolerance') || '0',
        stockPolicy: text(f, 'policy') as 'block' | 'allow' | 'allow_with_approval',
        outletCode: text(f, 'code').toUpperCase(),
        registers: data.settings.registers.map((r) => ({
          id: r.id,
          code: text(f, 'register-' + r.id).toUpperCase(),
        })),
      });
      setData(salesDaySchema.parse(await api(`sales/${outlet}?date=${day}`)));
    });
  }
  const flag = (f: string) =>
    f === 'stock_short'
      ? tr('Stok kurang', 'Stock short')
      : f === 'cashier_review'
        ? tr('Cek kasir', 'Cashier review')
        : tr('Cek harga', 'Price review');
  return (
    <main className="catalog sales">
      <div className="cat-row">
        <button className="back" onClick={close}>
          <ArrowLeft size={17} />
          {active.name}
        </button>
        <select
          aria-label="Outlet"
          disabled={busy}
          value={outlet}
          onChange={(e) => {
            reload(e.target.value, day);
          }}
        >
          {active.outlets.map((o, i) => (
            <option key={o} value={o}>
              {active.outletNames[i]}
            </option>
          ))}
        </select>
        <input
          aria-label={tr('Tanggal', 'Date')}
          type="date"
          disabled={busy}
          value={day}
          onChange={(e) => {
            reload(outlet, e.target.value);
          }}
        />
        <button
          disabled={busy}
          title={tr('Muat ulang', 'Refresh')}
          onClick={() => {
            reload(outlet, day);
          }}
        >
          <RefreshCw size={18} />
        </button>
      </div>
      <div className="cat-row">
        <h1>{tr('Penjualan', 'Sales')}</h1>
        <button
          onClick={() => {
            window.print();
          }}
        >
          {tr('Cetak laporan shift', 'Print shift report')}
        </button>
      </div>
      {!!error && <p className="error">{error}</p>}
      <div className="cat-metrics">
        <div>
          <Receipt />
          <div>
            <p>{tr('Transaksi', 'Transactions')}</p>
            <strong>{data.orders.length}</strong>
          </div>
        </div>
        <div>
          <Receipt />
          <div>
            <p>{tr('Total penjualan', 'Total sales')}</p>
            <strong>{rupiah(String(total))}</strong>
          </div>
        </div>
      </div>
      <section className="cat-card">
        <div className="cat-row">
          <h2>{tr('Perangkat', 'Devices')}</h2>
          <button disabled={busy} onClick={loadDevices}>
            {tr('Lihat status', 'Show status')}
          </button>
        </div>
        {devices?.map((d) => (
          <p key={d.device}>
            <strong>{d.register}</strong> · {d.cashier ?? '—'} · {tr('Tertunda', 'Pending')}{' '}
            {d.pending} · {tr('Gagal', 'Failed')} {d.failed} · {tr('Laporan', 'Report')}{' '}
            {d.reportedAt ? new Date(d.reportedAt).toLocaleString() : '—'}
            {d.stale && <b className="flag"> {tr('Lama tidak melapor', 'Not reporting')}</b>}
            {d.clockSkew && <b className="flag"> {tr('Jam perangkat beda', 'Clock skew')}</b>}
          </p>
        ))}
      </section>
      {(active.is_owner || active.permissions.includes('sales.void.approve')) && (
        <section className="cat-card">
          <div className="cat-row">
            <h2>{tr('Perlu ditinjau', 'Needs review')}</h2>
            <button disabled={busy} onClick={loadQueue}>
              {tr('Muat', 'Load')}
            </button>
          </div>
          {queue?.orders.map((o) => (
            <p key={o.id}>
              <strong>{o.receipt}</strong> · {o.cashier} · {rupiah(o.total)} ·{' '}
              {o.flags.map(flag).join(', ')}
              {o.stockApproved && ` · ${tr('stok disetujui', 'stock approved')}`}{' '}
              <button
                disabled={busy}
                onClick={() => {
                  resolve('order', o.id);
                }}
              >
                {tr('Selesai', 'Resolve')}
              </button>
            </p>
          ))}
          {queue?.conflicts.map((c) => (
            <p key={c.id}>
              <strong>{tr('Konflik', 'Conflict')}</strong> · {c.type} · {c.device} ·{' '}
              {new Date(c.received).toLocaleString()}{' '}
              <button
                disabled={busy}
                onClick={() => {
                  resolve('conflict', c.id);
                }}
              >
                {tr('Selesai', 'Resolve')}
              </button>
            </p>
          ))}
          {queue && !queue.orders.length && !queue.conflicts.length && (
            <p>{tr('Tidak ada yang perlu ditinjau.', 'Nothing to review.')}</p>
          )}
        </section>
      )}
      <section className="cat-card">
        <h2>{tr('Shift', 'Shifts')}</h2>
        {data.shifts.length === 0 && <p>{tr('Belum ada shift.', 'No shifts yet.')}</p>}
        {data.shifts.map((s) => (
          <p key={s.id}>
            <strong>{s.register}</strong> · {s.openedBy} → {s.cashier} ·{' '}
            {s.status === 'open' ? tr('Terbuka', 'Open') : tr('Ditutup', 'Closed')} ·{' '}
            {tr('Kas awal', 'Opening')} {rupiah(s.openingCash)}
            {s.expected !== null &&
              ` · ${tr('Seharusnya', 'Expected')} ${rupiah(s.expected)} · ${tr('Fisik', 'Counted')} ${rupiah(
                s.countedTotal ?? '0',
              )} · ${tr('Selisih', 'Difference')} ${rupiah(
                String(Number(s.countedTotal ?? '0') - Number(s.expected)),
              )}`}
            {` · ${tr('Refund', 'Refunds')} ${rupiah(s.refunds)} · Void ${String(s.voids)}`}
            {s.forcedReason && ` · ${tr('Ditutup paksa', 'Force closed')}: ${s.forcedReason}`}
            {s.status === 'open' &&
              (active.is_owner || active.permissions.includes('sales.void.approve')) && (
                <button
                  disabled={busy}
                  onClick={() => {
                    const reason = window.prompt(tr('Alasan tutup paksa', 'Reason to force close'));
                    if (!reason) return;
                    run(async () => {
                      await api(`sales/shifts/${s.id}/close`, { reason });
                      setData(salesDaySchema.parse(await api(`sales/${outlet}?date=${day}`)));
                    });
                  }}
                >
                  {tr('Tutup paksa', 'Force close')}
                </button>
              )}
          </p>
        ))}
      </section>
      <section className="cat-card">
        <h2>{tr('Transaksi', 'Transactions')}</h2>
        {data.orders.length === 0 && <p>{tr('Belum ada penjualan.', 'No sales yet.')}</p>}
        {data.orders.map((o) => (
          <p key={o.id}>
            <strong>{o.receipt}</strong> · {o.cashier} ·{' '}
            {new Date(o.occurredAt).toLocaleTimeString()} · {rupiah(o.total)}
            {o.flags.map((f) => (
              <b key={f} className="flag">
                {' '}
                {flag(f)}
              </b>
            ))}
          </p>
        ))}
      </section>
      {(active.is_owner || active.permissions.includes('products.update')) && (
        <form className="cat-card" onSubmit={save} key={outlet + data.settings.outletCode}>
          <h2>{tr('Pengaturan kasir', 'Checkout settings')}</h2>
          <fieldset disabled={busy}>
            <label>
              {tr('Kode outlet di struk', 'Outlet code on receipt')}
              <input name="code" defaultValue={data.settings.outletCode} maxLength={8} required />
            </label>
            {data.settings.registers.map((r) => (
              <label key={r.id}>
                {tr('Kode terminal', 'Register code')} {r.name}
                <input name={'register-' + r.id} defaultValue={r.code} maxLength={8} required />
              </label>
            ))}
            <label>
              {tr('Pajak (%)', 'Tax (%)')}
              <input name="tax" inputMode="decimal" defaultValue={data.settings.taxRate} />
            </label>
            <label>
              <input name="included" type="checkbox" defaultChecked={data.settings.taxIncluded} />{' '}
              {tr('Harga sudah termasuk pajak', 'Prices include tax')}
            </label>
            <label>
              {tr('Biaya layanan (%)', 'Service charge (%)')}
              <input name="service" inputMode="decimal" defaultValue={data.settings.serviceRate} />
            </label>
            <label>
              {tr('Diskon maksimal kasir (%)', 'Cashier max discount (%)')}
              <input name="discount" inputMode="decimal" defaultValue={data.settings.maxDiscount} />
            </label>
            <label>
              {tr('Toleransi selisih kas (Rp)', 'Cash difference tolerance (Rp)')}
              <input name="tolerance" inputMode="numeric" defaultValue={data.settings.tolerance} />
            </label>
            <label>
              {tr('Jika stok Toko kurang', 'When store stock is short')}
              <select name="policy" defaultValue={data.settings.stockPolicy}>
                <option value="block">{tr('Tolak penjualan', 'Block the sale')}</option>
                <option value="allow">{tr('Izinkan dan tandai', 'Allow and flag')}</option>
                <option value="allow_with_approval">
                  {tr('Izinkan dengan persetujuan', 'Allow with approval')}
                </option>
              </select>
            </label>
            <button className="primary">{tr('Simpan', 'Save')}</button>
          </fieldset>
        </form>
      )}
    </main>
  );
}
