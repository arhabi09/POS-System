import { useState, type SubmitEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { z } from 'zod';
import {
  opsPage,
  opsCommand,
  businessStats,
  plans,
  type OpsSection,
  type OpsCommand,
  type OpsRow,
} from '@pos/contracts';
import { Alert, Button, Card, Field, Select, Table, Modal, Confirm, Badge } from '@pos/ui-web';
import { Page, Pager, Empty, Section } from '../Shell';
import { queryOf, SearchBox, Stat } from '../parts';
import { date, clock, number } from '../format';
import { useLive } from '../session';
import { request } from '../api';

import { labels } from '../labels';
const columns: Record<OpsSection, string[]> = {
  users: ['Nama', 'Email', 'Toko', 'Aktif', 'Login terakhir', 'Sesi'],
  staff: ['Toko', 'Nama', 'Email', 'Peran', 'Status'],
  subscriptions: ['Toko', 'Paket', 'Status', 'Berakhir', 'Otomatis'],
  billing: ['Toko', 'Paket', 'Total', 'Status', 'Lunas'],
  vouchers: ['Kode', 'Diskon', 'Paket', 'Terpakai', 'Kuota', 'Berakhir', 'Status'],
  storage: ['Toko', 'Paket', 'Byte', 'Kuota MB', 'Berkas', 'Tertunda'],
  activity: ['Toko', 'Aksi', 'Pelaku'],
  security: ['Aksi', 'Akun', 'Toko'],
  requests: ['Metode', 'Rute', 'HTTP', 'Durasi ms', 'Request ID'],
  errors: ['Sumber', 'Jenis', 'Rute', 'Jumlah', 'Request ID'],
  jobs: ['Antrean', 'Status', 'Percobaan ulang'],
  sync: ['Toko', 'Jenis', 'Perangkat'],
  audit: ['Aksi', 'Toko', 'Perubahan', 'Target'],
  metrics: ['RAM %', 'Disk %', 'Beban %', 'Database MB'],
  settings: ['Retensi hari', 'Telemetri'],
};
const hints: Partial<Record<OpsSection, string>> = {
  users: 'Seluruh akun, termasuk yang belum membuat toko. Buka detail untuk mengelola akses.',
  staff: 'Keanggotaan per toko, termasuk kasir lokal. Detail memuat peran dan izin.',
  billing: 'Hanya tagihan langganan aplikasi. Verifikasi dana sebelum menandai lunas.',
  activity: 'Waktu, toko, pelaku dan jenis aktivitas. Rincian transaksi tetap privat.',
  security: 'Riwayat autentikasi, sesi, perangkat dan perubahan akses.',
  requests: 'Metode, pola rute, status dan waktu respons. Cari berdasarkan request ID.',
  errors: 'Error 5xx dikelompokkan per hari dan rute. Laporan klien belum terverifikasi.',
  storage: 'Lampiran siap dan tertunda, diurutkan dari pemakaian terbesar. 1 MB = 1.000.000 byte.',
  subscriptions: 'Buka detail untuk mengatur harga kontrak. Akses Free dikelola di detail toko.',
  metrics: 'Sampel setiap menit. Beban menunjukkan rata-rata 1 menit relatif terhadap jumlah inti.',
  audit: 'Akses dan perubahan oleh pemilik platform.',
  settings: 'Atur penyimpanan log teknis dan penerimaan laporan error aplikasi.',
};
const money = (n: number) => 'Rp' + number(n);
const fmt = (key: string, v: OpsRow['fields'][string] | undefined) => {
  if (v == null) return key === 'Paket' ? 'Semua' : '—';
  if (typeof v === 'boolean') return v ? 'Ya' : 'Tidak';
  if (Array.isArray(v)) return v.join(', ') || '—';
  if (typeof v === 'number') {
    if (key === 'Total' || key === 'Kontrak') return money(v);
    if (key === 'Byte')
      return (v / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 3 }) + ' MB';
    if (key === 'Diskon') return number(v) + '%';
    return key === 'HTTP' ? String(v) : number(v);
  }
  if (/^\d{4}-\d\d-\d\dT\d\d:/.test(v) && Number.isFinite(Date.parse(v)))
    return date(v) + ' · ' + clock(v);
  return v;
};
const linkStyle = 'font-semibold text-[var(--pos-action-primary)] hover:underline';
function Graph({ points }: { points: { label: string; value: number }[] }) {
  const max = Math.max(...points.map((x) => x.value), 1);
  return (
    <div className="grid gap-2">
      <div className="flex h-28 items-end gap-1 border-b border-[var(--pos-border-default)]">
        {points.map(({ label, value }) => (
          <div key={label} className="group relative h-full min-w-0 flex-1">
            <div
              className="absolute inset-x-0 bottom-0 rounded-t bg-[var(--pos-action-primary)] opacity-75 group-hover:opacity-100"
              style={{ height: String((value * 80) / max) + '%', minHeight: 2 }}
            />
            <span className="absolute inset-x-0 top-0 text-center text-[11px] font-semibold max-sm:hidden">
              {number(value)}
            </span>
            <span className="absolute bottom-full left-1/2 z-10 hidden -translate-x-1/2 rounded bg-[var(--pos-bg-elevated)] p-2 text-xs whitespace-nowrap shadow group-hover:block">
              {label} · {number(value)}
            </span>
          </div>
        ))}
      </div>
      <div className="flex justify-between text-xs text-[var(--pos-text-muted)]">
        <span>{points[0]?.label}</span>
        <span>{points.at(-1)?.label}</span>
      </div>
    </div>
  );
}
export function Business() {
  const live = useLive('business', businessStats);
  const b = live.data;
  if (!b) return live.error ? <Alert text={live.error} /> : null;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Pengguna terdaftar"
          value={number(b.users)}
          sub={
            <Link className={linkStyle} to="/ops/$section" params={{ section: 'users' }}>
              Lihat akun →
            </Link>
          }
        />
        <Stat
          label="Toko dengan akses aktif"
          value={number(b.active)}
          sub={number(b.trial) + ' uji coba · ' + number(b.free) + ' Free'}
        />
        <Stat
          label="Estimasi MRR"
          value={money(b.mrr)}
          sub={number(b.paid) + ' berbayar · ' + number(b.stopped) + ' berhenti / berakhir'}
        />
        <Stat label="Pembayaran bulan ini" value={money(b.income)} sub="Langganan lunas · WIB" />
      </div>
      <Card className="grid gap-4 p-5">
        <h2 className="font-bold">Toko baru · 30 hari terakhir</h2>
        <Graph points={b.growth.map((x) => ({ label: date(x.day), value: x.count }))} />
        <p className="text-xs text-[var(--pos-text-muted)]">
          MRR memakai tarif bulanan setelah diskon siklus dan add-on, sebelum voucher. Tidak
          termasuk Free, trial, pembatalan dan masa tenggang.
        </p>
      </Card>
    </>
  );
}
function Actions({
  section,
  row,
  submit,
}: {
  section: OpsSection;
  row: OpsRow;
  submit: (v: unknown) => void;
}) {
  const { id, fields: f } = row;
  if (section === 'users')
    return (
      <div className="flex flex-wrap gap-3">
        <Button
          tone="secondary"
          onClick={() => {
            submit({ type: 'logout', id });
          }}
        >
          Keluar semua sesi
        </Button>
        <Button
          tone={f.Aktif ? 'danger' : 'primary'}
          onClick={() => {
            submit({ type: f.Aktif ? 'suspend' : 'restore', id });
          }}
        >
          {f.Aktif ? 'Tangguhkan akun' : 'Aktifkan akun'}
        </Button>
        <p className="text-xs">
          Berlaku untuk login akun di semua toko. PIN kasir dan transaksi offline terpisah.
        </p>
      </div>
    );
  if (section === 'vouchers' && f.Status !== 'Berakhir')
    return (
      <Button
        tone="danger"
        onClick={() => {
          submit({ type: 'stop', code: id });
        }}
      >
        Hentikan voucher
      </Button>
    );
  if (section === 'subscriptions')
    return (
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit({
            type: 'contract',
            id,
            price: Number(new FormData(e.currentTarget).get('price')),
          });
        }}
      >
        <Field
          type="number"
          name="price"
          label="Harga bulanan Enterprise (Rp)"
          min={1}
          max={1000000000}
          required
        />
        <Button>Atur kontrak</Button>
      </form>
    );
  if (section === 'billing' && f.Status === 'open')
    return (
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit({
            type: 'paid',
            id,
            shop: row.shop,
            amount: f.Total,
            reference: new FormData(e.currentTarget).get('ref'),
          });
        }}
      >
        <Field
          name="ref"
          label="Referensi pembayaran terverifikasi"
          pattern="[A-Za-z0-9_.\-]{4,80}"
          required
        />
        <Button>Konfirmasi pembayaran</Button>
      </form>
    );
  return null;
}
const verbs: Record<OpsCommand['type'], string> = {
  suspend: 'Tangguhkan akun',
  restore: 'Aktifkan akun',
  logout: 'Keluar semua sesi',
  paid: 'Tandai lunas',
  contract: 'Simpan kontrak',
  settings: 'Simpan pengaturan',
  voucher: 'Buat voucher',
  stop: 'Hentikan voucher',
};
function describe(c: OpsCommand, row: OpsRow | undefined) {
  switch (c.type) {
    case 'voucher':
      return (
        c.code +
        ' · ' +
        number(c.percent) +
        '% untuk ' +
        (c.plan ?? 'semua paket') +
        ' hingga ' +
        c.end
      );
    case 'stop':
      return c.code + ' tidak dapat digunakan lagi untuk tagihan baru.';
    case 'settings':
      return (
        'Retensi ' +
        number(c.days) +
        ' hari. Log teknis yang lebih lama akan dihapus otomatis. Telemetri klien ' +
        (c.clients ? 'aktif.' : 'nonaktif.')
      );
    case 'contract':
      return (
        String(row?.fields.Toko) + ' · ' + money(c.price) + '/bulan untuk tagihan Enterprise baru.'
      );
    case 'paid':
      return (
        'Pastikan dana ' +
        money(c.amount) +
        ' untuk ' +
        String(row?.fields.Toko) +
        ' sudah masuk. Referensi ' +
        c.reference +
        '. Pembayaran mengaktifkan langganan sesuai periode tagihan.'
      );
    default:
      return (
        String(row?.fields.Email) +
        ' · ' +
        (c.type === 'restore'
          ? 'Pengguna dapat login kembali.'
          : 'Sesi akun di semua toko akan dicabut.')
      );
  }
}
function Voucher({ submit }: { submit: (v: unknown) => void }) {
  function create(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    submit({
      type: 'voucher',
      code: f.get('code'),
      percent: Number(f.get('percent')),
      capacity: Number(f.get('capacity')),
      plan: f.get('plan') || null,
      months: Number(f.get('months')),
      start: f.get('start'),
      end: f.get('end'),
    });
  }
  return (
    <form onSubmit={create} className="grid gap-3">
      <Field
        name="code"
        label="Kode voucher"
        required
        minLength={2}
        maxLength={40}
        placeholder="Contoh KASIR20"
      />
      <div className="grid grid-cols-2 gap-3">
        <Field name="percent" type="number" min={1} max={99} required label="Diskon (%)" />
        <Field name="capacity" type="number" min={1} max={1000000} required label="Kuota" />
      </div>
      <Select name="plan" label="Paket">
        <option value="">Semua paket</option>
        {plans.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </Select>
      <Select label="Minimal periode" name="months">
        {[1, 3, 6, 12].map((x) => (
          <option key={x} value={x}>
            {x} bulan
          </option>
        ))}
      </Select>
      <Field name="start" type="date" label="Mulai (WIB)" required />
      <Field name="end" type="date" label="Hari terakhir (WIB)" required />
      <Button>Tinjau voucher</Button>
    </form>
  );
}
function Settings({ row, submit }: { row: OpsRow; submit: (v: unknown) => void }) {
  return (
    <Card className="grid gap-4 p-5">
      <h2 className="font-bold">Log teknis</h2>
      <form
        className="grid max-w-lg gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          submit({ type: 'settings', days: Number(f.get('days')), clients: f.has('clients') });
        }}
      >
        <Field
          type="number"
          name="days"
          label="Retensi request, error klien dan metrik (1–90 hari)"
          defaultValue={Number(row.fields['Retensi hari'])}
          required
          min={1}
          max={90}
        />
        <label className="flex items-center gap-2 text-sm">
          <input name="clients" type="checkbox" defaultChecked={!!row.fields.Telemetri} />
          Terima laporan error web dan Android
        </label>
        <p className="text-sm text-[var(--pos-text-muted)]">
          Ringkasan error API disimpan 90 hari. Log keamanan dan audit tidak ikut dihapus.
        </p>
        <Button>Simpan pengaturan</Button>
      </form>
    </Card>
  );
}
export function Operations({ section, shop }: { section: OpsSection; shop: string | undefined }) {
  const [page, go] = useState(1),
    [q, search] = useState(''),
    [from, start] = useState(''),
    [to, end] = useState(''),
    [row, pick] = useState<OpsRow>(),
    [create, show] = useState(false),
    [command, ask] = useState<OpsCommand>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [notice, ok] = useState('');
  const live = useLive('ops/' + section + '?' + queryOf({ q, page, from, to, shop }), opsPage);
  const data = live.data;
  const submit = (v: unknown) => {
    const result = opsCommand.safeParse(v);
    fail(result.success ? '' : 'Periksa format, tanggal dan nilai isian.');
    if (result.success) ask(result.data);
  };
  const close = () => {
    pick(undefined);
    show(false);
    fail('');
  };
  async function commit() {
    if (!command || busy) return;
    wait(true);
    fail('');
    ok('');
    try {
      await request('manage', z.object({ ok: z.literal(true) }), command);
      close();
      ok(verbs[command.type] + ' berhasil.');
      live.reload();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Perubahan gagal.');
    } finally {
      wait(false);
      ask(undefined);
    }
  }
  const settings = section === 'settings',
    keys = columns[section];
  return (
    <Page
      title={labels[section]}
      sub={hints[section] ?? 'Cari data atau pilih rentang tanggal dalam WIB.'}
      live={live}
      tools={
        settings ? undefined : (
          <div className="flex flex-wrap items-end gap-3">
            <SearchBox
              label="Cari nama, kode atau ID"
              onSearch={(v) => {
                search(v);
                go(1);
              }}
            />
            <Field
              type="date"
              label="Dari"
              height={40}
              value={from}
              max={to}
              onChange={(e) => {
                start(e.target.value);
                go(1);
              }}
            />
            <Field
              type="date"
              label="Sampai"
              height={40}
              value={to}
              min={from}
              onChange={(e) => {
                end(e.target.value);
                go(1);
              }}
            />
            {section === 'vouchers' && (
              <Button
                onClick={() => {
                  show(true);
                }}
              >
                Buat voucher
              </Button>
            )}
            {shop && (
              <Link className={linkStyle} to="/toko/$id" params={{ id: shop }}>
                Kembali ke toko
              </Link>
            )}
          </div>
        )
      }
    >
      {notice && <Alert tone="success" text={notice} />}
      {!row && !create && <Alert text={error} />}
      {data &&
        (settings && data.items[0] ? (
          <Settings key={data.items[0].at} row={data.items[0]} submit={submit} />
        ) : (
          <>
            {section === 'metrics' && data.items.length > 0 && (
              <Card className="grid gap-4 p-5 lg:grid-cols-3">
                {keys.slice(0, 3).map((k) => (
                  <Section title={k} key={k}>
                    <Graph
                      points={data.items
                        .slice()
                        .reverse()
                        .map((r) => ({ label: clock(r.at), value: Number(r.fields[k] ?? 0) }))}
                    />
                  </Section>
                ))}
              </Card>
            )}
            <p className="text-sm text-[var(--pos-text-secondary)]">
              {number(data.total)} catatan · WIB
            </p>
            {data.items.length ? (
              <Table
                head={[
                  { label: 'Detail' },
                  {
                    label:
                      section === 'users' || section === 'storage'
                        ? 'Terdaftar'
                        : section === 'billing'
                          ? 'Terbit'
                          : section === 'vouchers' || section === 'subscriptions'
                            ? 'Mulai'
                            : 'Waktu',
                  },
                  ...keys.map((k) => ({ label: k === 'Byte' ? 'Terpakai' : k })),
                ]}
              >
                {data.items.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--pos-bg-subtle)]">
                    <td>
                      <button
                        type="button"
                        className={linkStyle}
                        onClick={() => {
                          pick(r);
                        }}
                      >
                        Buka
                      </button>
                    </td>
                    <td className="whitespace-nowrap">
                      {date(r.at)}
                      <div className="text-xs text-[var(--pos-text-muted)]">{clock(r.at)}</div>
                    </td>
                    {keys.map((k) => (
                      <td key={k} className="max-w-64">
                        <div className="line-clamp-2 min-w-16 break-words">
                          {k === 'Aktif' ? (
                            <Badge
                              label={r.fields[k] ? 'Aktif' : 'Ditangguhkan'}
                              tone={r.fields[k] ? 'success' : 'warning'}
                            />
                          ) : k === 'Peran' && r.fields.Owner ? (
                            'Owner'
                          ) : (
                            fmt(k, r.fields[k])
                          )}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty text="Belum ada catatan yang cocok." />
            )}
            <Pager {...data} onPage={go} />
            {page > 1 && !data.items.length && (
              <Button
                onClick={() => {
                  go(1);
                }}
              >
                Kembali ke awal
              </Button>
            )}
          </>
        ))}
      <Modal
        open={!!row || create}
        title={create ? 'Buat voucher' : labels[section]}
        onClose={close}
      >
        <Alert text={error} />
        {create && <Voucher submit={submit} />}
        {row && (
          <>
            <dl className="grid gap-2 text-sm">
              {Object.entries({ ...row.fields, ID: row.id, Waktu: row.at }).map(([k, v]) => (
                <div
                  className="grid grid-cols-[35%_1fr] gap-2 border-b border-[var(--pos-border-default)] pb-2"
                  key={k}
                >
                  <dt className="text-[var(--pos-text-muted)]">{k}</dt>
                  <dd className="break-all">{fmt(k, v)}</dd>
                </div>
              ))}
            </dl>
            {row.shop && (
              <Link className={linkStyle} to="/toko/$id" params={{ id: row.shop }}>
                Buka toko →
              </Link>
            )}
            <Actions row={row} section={section} submit={submit} />
          </>
        )}
      </Modal>
      <Confirm
        open={!!command}
        busy={busy}
        danger={command?.type === 'suspend' || command?.type === 'stop'}
        title={command ? verbs[command.type] + '?' : ''}
        body={command ? describe(command, row) : ''}
        action={command ? verbs[command.type] : ''}
        onCancel={() => {
          ask(undefined);
        }}
        onConfirm={() => {
          void commit();
        }}
      />
    </Page>
  );
}
