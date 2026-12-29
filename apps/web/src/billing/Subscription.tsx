import { useState, useEffect, useRef, useEffectEvent } from 'react';
import {
  cycles,
  storageMB,
  plans,
  resources,
  type Billing,
  type BillingCommand,
  type Checkout,
  type Packs,
} from '@pos/contracts';
import { useApp } from '../app/session';
import { Section, Table, muted } from '../purchasing/Shared';
import { Button } from '../ui/kit';
import { field } from '../cash/model';
import { Download, CheckCircle2, Info } from 'lucide-react';
const rp = (n: number) => 'Rp' + n.toLocaleString('id-ID');
const date = (s: string) =>
  new Date(s).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
const labels: Record<keyof Packs, string> = {
  outlets: 'Outlet',
  devices: 'Perangkat kasir',
  staff: 'Karyawan',
  products: 'Produk',
};
const states: Record<string, string> = {
  trialing: 'Uji coba',
  active: 'Aktif',
  cancelled: 'Berhenti di akhir periode',
  expired: 'Berakhir',
  suspended: 'Ditangguhkan',
  past_due: 'Masa tenggang',
};
export function Subscription() {
  const a = useApp().session?.active;
  return a?.is_owner ? (
    <Panel key={a.id} name={a.name} />
  ) : (
    <p>Hanya pemilik yang dapat mengelola langganan.</p>
  );
}
function Panel({ name }: { name: string }) {
  const { api, session, syncPlan } = useApp();
  const [data, set] = useState<Billing>(),
    [choice, choose] = useState<Checkout>(),
    [error, fail] = useState(''),
    [busy, lock] = useState(false),
    [voucher, code] = useState('');
  const seq = useRef(0);
  async function run(input: BillingCommand | string) {
    const n = ++seq.current;
    lock(true);
    fail('');
    try {
      if (typeof input === 'string') {
        const blob = await api('billing/' + input + '/pdf');
        if (!(blob instanceof Blob)) throw Error('PDF tidak tersedia.');
        const link = document.createElement('a');
        link.download = 'invoice-' + input + '.pdf';
        link.href = URL.createObjectURL(blob);
        link.click();
        setTimeout(() => {
          URL.revokeObjectURL(link.href);
        }, 3000);
      } else {
        const result = (await api('billing', input)) as Billing;
        if (n === seq.current) {
          if (session?.active)
            syncPlan(
              session.active.id,
              result.free ? 'Free' : result.choice.plan,
              result.limits.outlets,
            );
          set(result);
          choose(result.next ?? result.choice);
          code('');
        }
      }
    } catch (e) {
      if (n === seq.current)
        fail(e instanceof Error ? e.message : 'Periksa koneksi dan coba lagi.');
    } finally {
      if (n === seq.current) lock(false);
    }
  }
  const refresh = useEffectEvent(() => {
    void run({ type: 'view' });
  });
  useEffect(() => {
    const timer = setTimeout(refresh, 0);
    return () => {
      clearTimeout(timer);
    };
  }, []);

  const p = data?.pricing;
  const open = data?.invoices.find((i) => i.status === 'open');
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-5 text-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Langganan</h1>
          <p className={muted}>
            {name}
            {data && !data.free ? ' · siklus ' + String(data.choice.months) + ' bulan' : ''}
          </p>
        </div>
        <Button
          tone="secondary"
          onClick={() => {
            void run({ type: 'view' });
          }}
        >
          Segarkan
        </Button>
      </div>
      {busy && <p role="status">Memuat…</p>}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">
          {error}
        </p>
      )}
      {data && p && choice && (
        <>
          {data.reminders.map((m) => (
            <p className="rounded-lg bg-amber-100 p-3 text-amber-950" key={m}>
              {m}
            </p>
          ))}
          <div className="grid gap-4 lg:grid-cols-2">
            <Section title={data.free ? 'Paket Free' : 'Paket ' + data.choice.plan}>
              <div className="inline-flex items-center gap-2 rounded-full bg-[var(--pos-bg-subtle)] px-3 py-1 font-semibold">
                <CheckCircle2 size={16} />
                {states[data.status]}
              </div>
              {data.free ? (
                <p>Rp0 · Kuota Lite sampai akses dicabut oleh pemilik platform.</p>
              ) : (
                <>
                  <p className="text-xl font-bold">
                    {p.monthly[data.choice.plan] === null
                      ? 'Sesuai kontrak'
                      : rp(Number(p.monthly[data.choice.plan])) + ' / bulan'}
                  </p>
                  <p>
                    Periode · {date(data.start)} – {date(data.end)}
                  </p>
                  {data.next && (
                    <p>
                      Periode berikutnya · {data.next.plan} · {data.next.months} bulan{' '}
                      {open ? '(menunggu pembayaran)' : '(lunas)'}
                    </p>
                  )}
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={data.status === 'expired' || data.status === 'suspended'}
                      checked={data.auto}
                      onChange={(e) => {
                        void run({ type: 'renew', enabled: e.target.checked });
                      }}
                    />
                    Perpanjangan otomatis
                  </label>
                  <p className={muted}>
                    Tagihan otomatis, tanpa debit rekening. Pengingat H-7, H-3 dan H-1.
                    Menonaktifkan perpanjangan mempertahankan masa berbayar.
                  </p>
                </>
              )}
            </Section>
            <Section title="Pemakaian vs kuota">
              {resources.map((k) => {
                const max = data.limits[k],
                  used = data.used[k];
                return (
                  <div key={k}>
                    <div className="mb-1 flex justify-between gap-2">
                      <span>{labels[k]}</span>
                      <strong>
                        {used} / {max ?? 'Tanpa batas'}
                      </strong>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--pos-bg-subtle)]">
                      <div
                        className={
                          'h-full rounded-full ' +
                          (max !== null && used >= max ? 'bg-amber-500' : 'bg-primary')
                        }
                        style={{
                          width: String(max === null ? 0 : Math.min(100, (100 * used) / max)) + '%',
                        }}
                      />
                    </div>
                    {max !== null && used > max && (
                      <p>Data lama tetap tersedia. Tambah kapasitas untuk menambah data.</p>
                    )}
                  </div>
                );
              })}
              <div className="flex justify-between gap-2">
                <span>Penyimpanan</span>
                <strong>
                  {(data.storageBytes / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 2 })}{' '}
                  / {storageMB[data.choice.plan] ?? 'Tanpa batas'} MB
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span>Transaksi bulan ini</span>
                <strong>{data.used.transactions} / Tanpa batas</strong>
              </div>
            </Section>
          </div>
          {!data.free && (
            <>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {plans.map((plan) => (
                  <Section key={plan} title={plan}>
                    <p className="text-lg font-bold">
                      {p.monthly[plan] === null
                        ? 'Sesuai kontrak'
                        : rp(p.monthly[plan]) + ' / bulan'}
                    </p>
                    <p className={muted + ' xl:min-h-16'}>
                      {resources
                        .map((k) => labels[k] + ' ' + String(p.limits[plan][k] ?? 'tanpa batas'))
                        .join(' · ')}
                    </p>
                    <p className={muted}>
                      {storageMB[plan] === null
                        ? 'Penyimpanan sesuai kontrak'
                        : String(storageMB[plan]) + ' MB penyimpanan'}
                    </p>
                    <Button
                      block
                      disabled={!!open || !!data.next || p.monthly[plan] === null}
                      tone={choice.plan === plan ? 'primary' : 'secondary'}
                      onClick={() => {
                        choose({
                          ...choice,
                          plan,
                          addons: { outlets: 0, staff: 0, products: 0, devices: 0 },
                        });
                      }}
                    >
                      {p.monthly[plan] === null
                        ? 'Hubungi pengelola'
                        : choice.plan === plan
                          ? 'Dipilih'
                          : 'Pilih ' + plan}
                    </Button>
                  </Section>
                ))}
              </div>
              {!open && !data.next && (
                <Section title={'Atur paket ' + choice.plan}>
                  <div className="flex flex-wrap gap-2">
                    {cycles.map((months) => (
                      <Button
                        key={months}
                        tone={choice.months === months ? 'primary' : 'secondary'}
                        onClick={() => {
                          choose({ ...choice, months });
                        }}
                      >
                        {months} bulan{' '}
                        {p.discount[months] ? '−' + String(p.discount[months]) + '%' : ''}
                      </Button>
                    ))}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {resources.map(
                      (k) =>
                        p.limits[choice.plan][k] !== null && (
                          <label key={k}>
                            +{p.size[k]} {labels[k]} · {rp(p.rates[k])}/bln
                            <input
                              className={field}
                              type="number"
                              min={0}
                              max={100}
                              value={choice.addons[k]}
                              onChange={(e) => {
                                choose({
                                  ...choice,
                                  addons: { ...choice.addons, [k]: Number(e.target.value) },
                                });
                              }}
                            />
                          </label>
                        ),
                    )}
                  </div>
                  <p className={muted}>
                    Upgrade berlaku setelah pelunasan selisih prorata. Gunakan siklus saat ini untuk
                    upgrade. Downgrade berlaku pada periode berikutnya.
                  </p>
                  <div className="flex flex-wrap items-end gap-3">
                    <label>
                      Kode voucher
                      <input
                        className={field}
                        value={voucher}
                        maxLength={40}
                        placeholder="Opsional"
                        onChange={(e) => {
                          code(e.target.value);
                        }}
                      />
                    </label>
                    <Button
                      disabled={p.monthly[choice.plan] === null}
                      onClick={() => {
                        void run({ ...choice, voucher, type: 'order' });
                      }}
                    >
                      Buat tagihan
                    </Button>
                  </div>
                </Section>
              )}
              <div className="flex gap-2 rounded-xl bg-[var(--pos-bg-subtle)] p-4">
                <Info size={18} className="shrink-0" />
                Pembayaran online belum tersedia. Hubungi pengelola dengan nomor tagihan untuk
                konfirmasi pembayaran.
              </div>
            </>
          )}{' '}
          {open && (
            <Section title={'Menunggu pembayaran · ' + open.choice.plan}>
              <p className="break-all">{open.id}</p>
              {open.lines.map(([label, value]) => (
                <div className="flex justify-between gap-3" key={label}>
                  <span>{label}</span>
                  <span>{rp(value)}</span>
                </div>
              ))}
              <strong>Total {rp(open.total)}</strong>
              <div>
                <Button
                  tone="secondary"
                  onClick={() => {
                    if (window.confirm('Batalkan tagihan dan hentikan perpanjangan otomatis?'))
                      void run({ type: 'void', id: open.id });
                  }}
                >
                  Batalkan tagihan
                </Button>
              </div>
            </Section>
          )}
          <Section title="Tagihan">
            <Table
              headers={['No. tagihan', 'Terbit', 'Jatuh tempo', 'Jumlah', 'Status', 'Invoice']}
              empty="Belum ada tagihan."
              rows={data.invoices.map((i) => [
                <span className="break-all" key={i.id}>
                  {i.id}
                </span>,
                date(i.issued),
                date(i.due),
                rp(i.total),
                i.paid
                  ? 'Lunas · ' + date(i.paid) + ' · ' + (i.reference ?? '')
                  : i.status === 'void'
                    ? 'Dibatalkan'
                    : 'Menunggu',
                <Button
                  key={i.id}
                  tone="ghost"
                  icon={Download}
                  onClick={() => {
                    void run(i.id);
                  }}
                >
                  PDF
                </Button>,
              ])}
            />
          </Section>
        </>
      )}
    </fieldset>
  );
}
