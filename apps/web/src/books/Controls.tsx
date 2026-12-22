import { useState, type ReactNode } from 'react';
import { field } from '../cash/model';
import { Button } from '../ui/kit';
import { Section, Table, grid, muted } from '../purchasing/Shared';
import { rupiah as rp, value, type Props } from './model';
function Form({
  children,
  submit,
  title,
}: {
  children: ReactNode;
  submit: (f: FormData) => void;
  title: string;
}) {
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <div className={grid}>{children}</div>
      <Button>{title}</Button>
    </form>
  );
}
function Input({
  label,
  k,
  initial,
  type = 'text',
}: {
  label: string;
  k: string;
  initial?: string;
  type?: string;
}) {
  return (
    <label>
      {label}
      <input
        className={field}
        required
        name={k}
        type={type}
        defaultValue={initial}
        min={type === 'number' ? 0 : undefined}
        step={type === 'number' ? '0.0001' : undefined}
      />
    </label>
  );
}
function Account({
  p,
  k,
  label,
  cash = false,
}: {
  p: Props;
  k: string;
  label: string;
  cash?: boolean;
}) {
  return (
    <label>
      {label}
      <select name={k} required defaultValue="" className={field}>
        <option value="" disabled>
          Pilih akun
        </option>
        {p.v.accounts
          .filter((a) => a.active && !a.heading && (!cash || a.cash))
          .map((a) => (
            <option key={a.code} value={a.code}>
              {a.code} · {a.name}
            </option>
          ))}
      </select>
    </label>
  );
}
export function Entry(p: Props & { type: string }) {
  const { type, v, owner, save } = p;
  const [count, set] = useState(2);
  const [state, change] = useState(owner ? 'post' : 'submit');
  const [totals, check] = useState([0, 0]);
  const keys = Array.from({ length: count }, (_, i) => String(i));
  const description =
    type === 'opening'
      ? 'Masukkan saldo kas, bank, aset, utang dan piutang beserta rinciannya. Stok awal dicatat per SKU di Persediaan.'
      : type === 'schedule'
        ? 'Posting berkala sesuai tanggal mulai.'
        : 'Gunakan jurnal untuk penyesuaian, pemasukan lain, biaya, transfer, modal atau prive.';
  return (
    <Section
      title={
        type === 'opening' ? 'Saldo awal' : type === 'schedule' ? 'Jadwal jurnal' : 'Jurnal manual'
      }
    >
      <p className={muted}>{description}</p>
      <form
        className="space-y-4"
        onChange={(e) => {
          const f = new FormData(e.currentTarget);
          check(
            ['debit', 'credit'].map((side) =>
              keys.reduce(
                (n, i) => n + (value(f, 'side' + i) === side ? Number(value(f, 'amount' + i)) : 0),
                0,
              ),
            ),
          );
        }}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const lines = keys.map((i) => ({
            code: value(f, 'code' + i),
            amount: value(f, 'amount' + i),
            side: value(f, 'side' + i),
          }));
          const details = keys.flatMap((i) =>
            value(f, 'label' + i)
              ? [
                  {
                    code: value(f, 'code' + i),
                    amount: value(f, 'amount' + i),
                    label: value(f, 'label' + i),
                    deadline: value(f, 'due' + i) || undefined,
                  },
                ]
              : [],
          );
          save({
            type,
            date: value(f, 'date'),
            reason: value(f, 'reason'),
            lines,
            ...(type === 'opening'
              ? { details }
              : type === 'schedule'
                ? {
                    adjust: f.has('adjust'),
                    end: value(f, 'end'),
                    frequency: value(f, 'frequency'),
                  }
                : { state, adjust: f.has('adjust') }),
          });
        }}
      >
        <div className={grid}>
          <Input label="Tanggal" k="date" type="date" initial={v.current.to} />
          <Input label="Keterangan" k="reason" />
          {type === 'schedule' && (
            <>
              <Input k="end" type="date" label="Sampai" />
              <label>
                Frekuensi
                <select name="frequency" className={field}>
                  <option value="month">Bulanan</option>
                  <option value="week">Mingguan</option>
                  <option value="day">Harian</option>
                  <option value="year">Tahunan</option>
                </select>
              </label>
              <label>
                <input type="checkbox" name="adjust" /> Penyesuaian periode
              </label>
            </>
          )}
          {type === 'journal' && (
            <>
              <label>
                Status
                <select
                  value={state}
                  onChange={(e) => {
                    change(e.target.value);
                  }}
                  className={field}
                >
                  <option value="draft">Simpan draf</option>
                  <option value="submit">Ajukan persetujuan</option>
                  {owner && <option value="post">Posting</option>}
                </select>
              </label>
              <label>
                <input type="checkbox" name="adjust" /> Penyesuaian periode
              </label>
            </>
          )}
        </div>
        {keys.map((i) => (
          <div key={i} className={grid}>
            <Account p={p} k={'code' + i} label={'Akun ' + String(Number(i) + 1)} />
            <label>
              Sisi
              <select
                className={field}
                name={'side' + i}
                defaultValue={i === '0' ? 'debit' : 'credit'}
              >
                <option value="debit">Debit</option>
                <option value="credit">Kredit</option>
              </select>
            </label>
            <Input label="Jumlah (Rp)" k={'amount' + i} type="number" />
            {type === 'opening' && (
              <>
                <label>
                  Pihak / aset / rekening
                  <input className={field} name={'label' + i} />
                </label>
                <label>
                  Jatuh tempo
                  <input className={field} type="date" name={'due' + i} />
                </label>
              </>
            )}
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            tone="secondary"
            onClick={() => {
              set(count + 1);
            }}
          >
            + Baris
          </Button>
          {count > 2 && (
            <Button
              type="button"
              tone="ghost"
              onClick={() => {
                set(count - 1);
              }}
            >
              Hapus terakhir
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <b>
            Debit {rp(totals[0] ?? 0)} · Kredit {rp(totals[1] ?? 0)}
          </b>
          <Button>
            {type === 'journal'
              ? state === 'draft'
                ? 'Simpan draf'
                : state === 'submit'
                  ? 'Ajukan persetujuan'
                  : 'Posting jurnal'
              : 'Simpan'}
          </Button>
        </div>
      </form>
    </Section>
  );
}
export function Accounts(p: Props) {
  const [q, search] = useState('');
  return (
    <>
      <Section title="Bagan akun">
        <input
          className={field}
          placeholder="Cari kode atau nama akun"
          onChange={(e) => {
            search(e.target.value.toLowerCase());
          }}
        />
        <Table
          headers={['Kode', 'Akun', 'Jenis', 'Saldo', 'Status']}
          rows={p.v.accounts
            .filter((a) => (a.code + ' ' + a.name).toLowerCase().includes(q))
            .map((a) => [
              a.code,
              a.name,
              a.heading ? 'Induk' : a.cash ? 'Kas dan bank' : 'Detail',
              rp(p.v.current.totals.find((x) => x.code === a.code)?.balance ?? 0),
              <button
                disabled={!p.owner}
                className="text-primary"
                onClick={() => {
                  p.save({ type: 'active', code: a.code, active: !a.active });
                }}
              >
                {a.active ? 'Aktif' : 'Nonaktif'}
              </button>,
            ])}
        />
      </Section>
      {p.owner && (
        <>
          <Section title="Tambah akun">
            <Form
              title="Tambah akun"
              submit={(f) => {
                p.save({
                  type: 'account',
                  code: value(f, 'code'),
                  name: value(f, 'name'),
                  heading: f.has('heading'),
                  cash: f.has('cash'),
                });
              }}
            >
              <Input label="Kode akun" k="code" />
              <Input label="Nama akun" k="name" />
              <label>
                <input type="checkbox" name="heading" /> Akun induk
              </label>
              <label>
                <input type="checkbox" name="cash" /> Kas atau bank
              </label>
            </Form>
          </Section>
          <Section title="Pemetaan jurnal otomatis">
            <Form
              title="Simpan versi baru"
              submit={(f) => {
                p.save({ type: 'mapping', ...Object.fromEntries(f) });
              }}
            >
              <Input k="kind" label="Jenis peristiwa" initial="cash.out" />
              <Account p={p} label="Akun asal" k="original" />
              <Account p={p} label="Akun tujuan" k="target" />
            </Form>
            <Table
              headers={['Waktu', 'Peristiwa', 'Asal', 'Tujuan']}
              rows={p.v.actions
                .filter((x) => x.command.type === 'mapping')
                .map((x) => [
                  x.created.slice(0, 10),
                  x.command.kind,
                  x.command.original,
                  x.command.target,
                ])}
            />
          </Section>
          <Entry {...p} type="opening" />
        </>
      )}
    </>
  );
}
export function Assets(p: Props) {
  return (
    <>
      <Section title="Register aset tetap">
        <Table
          headers={['Aset', 'Lokasi', 'Mulai', 'Harga perolehan', 'Akum. penyusutan', 'Nilai buku']}
          rows={p.v.assets.map((a) => [
            a.name,
            a.location,
            a.start,
            rp(a.cost),
            rp(a.accumulated),
            rp(a.book),
          ])}
        />
      </Section>
      {p.owner && (
        <>
          <Section title="Tambah aset">
            <Form
              title="Catat pembelian aset"
              submit={(f) => {
                p.save({
                  type: 'asset',
                  ...Object.fromEntries(f),
                  months: Number(f.get('months')),
                });
              }}
            >
              <Input label="Nama aset" k="name" />
              <Input label="Lokasi" k="location" />
              <Input label="Tanggal beli" type="date" k="date" />
              <Input label="Mulai dipakai" type="date" k="start" />
              <Input label="Harga perolehan" type="number" k="cost" />
              <Input label="Nilai residu" type="number" initial="0" k="residual" />
              <Input label="Umur manfaat (bulan)" type="number" k="months" initial="12" />
              <Account p={p} k="credit" cash label="Sumber dana" />
            </Form>
          </Section>
          <Entry {...p} type="schedule" />
        </>
      )}
    </>
  );
}
export function Period(p: Props) {
  const v = p.v;
  return (
    <>
      <Section title="Pemeriksaan sebelum tutup buku">
        <p>
          {v.plans} jadwal atau penyusutan menunggu sampai {v.current.to}.
        </p>
        {p.owner && (
          <Button
            disabled={!v.plans}
            onClick={() => {
              p.save({ type: 'run', date: v.current.to });
            }}
          >
            Jalankan jadwal & penyusutan
          </Button>
        )}
        <Table
          headers={['Penghambat', 'Sumber']}
          rows={v.blockers.map((x) => [x.reason, x.source])}
          empty="Tidak ada penghambat di outlet ini."
        />
      </Section>
      <Section title="Periode akuntansi">
        <Table
          headers={['Periode', 'Status', 'Oleh', 'Alasan']}
          rows={v.periods.map((x) => [
            x.starts.slice(0, 7),
            x.status === 'open' ? 'Terbuka' : x.status === 'soft' ? 'Tutup sementara' : 'Terkunci',
            x.actor,
            x.reason,
          ])}
          empty="Semua periode terbuka."
        />
        {p.owner && (
          <Form
            title="Konfirmasi perubahan periode"
            submit={(f) => {
              p.save({
                type: 'period',
                date: value(f, 'month') + '-01',
                status: value(f, 'status'),
                reason: value(f, 'reason'),
                reviewed: f.has('reviewed'),
              });
            }}
          >
            <Input
              label="Bulan · semua outlet"
              type="month"
              k="month"
              initial={v.current.to.slice(0, 7)}
            />
            <label>
              Tindakan
              <select className={field} name="status">
                <option value="soft">Tutup sementara</option>
                <option value="locked">Kunci periode</option>
                <option value="open">Buka ulang</option>
              </select>
            </label>
            <Input k="reason" label="Alasan" />
            <label>
              <input name="reviewed" type="checkbox" /> Laporan, kas dan bank sudah diperiksa
            </label>
          </Form>
        )}
      </Section>
      <Section title="Struk terlambat · belum diposting">
        <Table
          headers={['Tanggal', 'Struk', 'Referensi']}
          rows={v.late.map((x) => [x.date, x.receipt, x.id])}
        />
      </Section>
    </>
  );
}
