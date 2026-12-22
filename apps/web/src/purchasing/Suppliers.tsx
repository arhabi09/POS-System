import { useState } from 'react';
import { z } from 'zod';
import { Button } from '../ui/kit';
import { field, rp } from '../cash/model';
import {
  balance,
  name,
  number,
  outstanding,
  prices,
  recent,
  str,
  total,
  unique,
  vendor,
  type Props,
  type Supplier,
} from './model';
import { Section, Stats, Table, grid, muted } from './Shared';

function Profile({ p, s }: { p: Props; s?: Supplier }) {
  const [key] = useState(() => s?.supplier ?? crypto.randomUUID());
  return (
    <details className="rounded-xl border border-[var(--pos-border-default)] p-4">
      <summary className="cursor-pointer font-semibold text-primary">
        {s ? 'Ubah profil' : '+ Tambah pemasok'}
      </summary>
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          p.save({
            ...Object.fromEntries(f),
            type: 'supplier',
            supplier: key,
            active: f.has('active'),
            terms: Number(f.get('terms')),
            limit: str(f, 'limit') || '0',
          });
        }}
      >
        <div className={grid}>
          {(
            [
              ['code', 'Kode'],
              ['name', 'Nama pemasok'],
              ['phone', 'Telepon'],
              ['whatsapp', 'WhatsApp'],
              ['email', 'Email'],
              ['tax', 'Nomor pajak'],
              ['limit', 'Batas kredit (Rp)'],
              ['terms', 'Termin (hari)'],
            ] as const
          ).map(([k, title]) => (
            <label key={k}>
              {title}
              <input
                className={field}
                name={k}
                required={k === 'name' || k === 'code'}
                type={k === 'email' ? 'email' : k === 'terms' || k === 'limit' ? 'number' : 'text'}
                min="0"
                defaultValue={s?.[k]}
              />
            </label>
          ))}
          <label>
            Jenis
            <select name="kind" defaultValue={s?.kind} className={field}>
              {['distributor', 'produsen', 'grosir', 'perorangan', 'lainnya'].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          {(
            [
              ['contacts', 'Kontak sales'],
              ['address', 'Alamat'],
              ['accounts', 'Rekening bank'],
            ] as const
          ).map(([k, title]) => (
            <label key={k}>
              {title}
              <textarea
                className={field}
                name={k}
                placeholder="Satu per baris"
                defaultValue={s?.[k]}
              />
            </label>
          ))}
          <label>
            <input type="checkbox" name="active" defaultChecked={s?.active ?? true} /> Aktif
          </label>
        </div>
        <Button>Simpan pemasok</Button>
      </form>
    </details>
  );
}
export function Suppliers(p: Props) {
  const d = p.data;
  const [q, search] = useState(''),
    [debt, filter] = useState(false);
  const list = d.suppliers.filter(
    (s) =>
      (!debt || balance(d, s.supplier) > 0) &&
      [s.name, s.contacts, s.phone, s.code, s.whatsapp]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  return (
    <>
      <p className={muted}>
        {d.suppliers.filter((s) => s.active).length} pemasok aktif · utang {rp(balance(d))}
      </p>
      {p.can('purchasing.create') && <Profile p={p} />}
      <Section title="Daftar pemasok">
        <div className="flex flex-wrap items-center gap-4">
          <input
            className={field + ' max-w-sm'}
            placeholder="Cari nama atau kontak"
            value={q}
            onChange={(e) => {
              search(e.target.value);
            }}
          />
          <label>
            <input
              type="checkbox"
              checked={debt}
              onChange={(e) => {
                filter(e.target.checked);
              }}
            />{' '}
            Punya utang
          </label>
        </div>
        <Table
          headers={[
            'Pemasok',
            'Kontak',
            'Barang utama',
            'Pembelian 90 hari',
            'Utang',
            'Jatuh tempo terdekat',
          ]}
          rows={list.map((s) => {
            const id = s.supplier;
            return [
              <button
                className="text-left font-semibold text-primary"
                onClick={() => {
                  p.choose(id);
                  p.go(6);
                }}
              >
                {s.name}
                {!s.active ? ' · nonaktif' : ''}
              </button>,
              s.phone || s.whatsapp || s.contacts || '—',
              [...new Set(d.prices.filter((x) => x.supplier === id).map((x) => name(d, x.variant)))]
                .slice(0, 3)
                .join(', ') || '—',
              rp(
                total(
                  d.invoices
                    .filter((x) => x.supplier === id && recent(x.date))
                    .map((x) => x.amount),
                ),
              ),
              rp(balance(d, id)),
              outstanding(d, id)[0]?.deadline ?? '—',
            ];
          })}
        />
      </Section>
    </>
  );
}
export function Detail(p: Props) {
  const { data: d, supplier: id } = p;
  const s = d.suppliers.find((x) => x.supplier === id);
  const [error, fail] = useState('');
  if (!s) return null;
  async function open(file: string) {
    try {
      const link = z.object({ url: z.url() }).parse(await p.api(p.path + '/files/' + file));
      window.open(link.url, '_blank', 'noopener,noreferrer');
    } catch {
      fail('Lampiran tidak dapat dibuka.');
    }
  }
  const docs = d.history.filter((h) => h.command.supplier === id);
  const priceList = d.prices.filter((x) => x.supplier === id);
  const bills = d.invoices.filter((x) => x.supplier === id);
  const receipts = d.items.filter((x) => x.supplier === id && x.side === 'receipt');
  const returns = d.returns.filter((x) => x.supplier === id);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          {s.address} · {s.contacts || s.phone} · termin {s.terms} hari
        </p>
        <Button
          tone="secondary"
          onClick={() => {
            p.go(2);
          }}
        >
          Bayar pemasok
        </Button>
      </div>
      <Stats
        stats={[
          ['Utang berjalan', rp(balance(d, id))],
          [
            'Pembelian 90 hari',
            rp(total(bills.filter((b) => recent(b.date)).map((b) => b.amount))),
          ],
          ['Faktur terbuka', String(outstanding(d, id).length)],
          ['Retur', rp(total(returns.map((x) => x.amount)))],
        ]}
      />
      {p.can('purchasing.create') && <Profile p={p} s={s} />}
      <Section title="Riwayat harga per satuan dasar">
        <Table
          headers={[
            'Barang',
            'Faktur',
            'Tanggal',
            'Biaya tambahan',
            'Harga efektif',
            'Rata-rata 90 hari',
          ]}
          rows={priceList.map((x) => {
            const list = priceList.filter((v) => v.variant === x.variant && recent(v.created));
            return [
              name(d, x.variant),
              x.number,
              new Date(x.created).toLocaleDateString('id-ID'),
              rp(x.fee),
              rp(x.effective),
              list.length
                ? rp(total(list.map((v) => v.amount)) / total(list.map((v) => v.quantity)))
                : '—',
            ];
          })}
        />
      </Section>
      <Section title="Faktur & utang">
        <Table
          headers={['Faktur', 'Jatuh tempo', 'Nilai', 'Sisa']}
          rows={bills.map((b) => [b.number, b.deadline, rp(b.amount), rp(b.balance)])}
        />
      </Section>
      <Section title="Penerimaan dan rekonsiliasi biaya">
        <Table
          headers={[
            'Penerimaan',
            'Barang',
            'Diterima',
            'Rusak',
            'Ditolak',
            'Sementara',
            'Final cocok',
            'Koreksi stok',
          ]}
          rows={receipts.map((r) => {
            const links = d.matches.filter((m) => m.receipt === r.id);
            return [
              r.number,
              name(d, r.variant),
              number(r.quantity),
              number(r.damaged),
              r.original.rejected,
              rp(r.amount),
              links.length ? rp(total(links.map((m) => m.final))) : '—',
              rp(total(links.map((m) => m.adjustment))),
            ];
          })}
        />
      </Section>
      <Section title="Dokumen & lampiran">
        {error && <p role="alert">{error}</p>}
        <Table
          headers={['Tanggal', 'Petugas', 'Aktivitas', 'Referensi', 'Jumlah', 'Lampiran']}
          rows={docs.map(({ date, actor, command: c }) => [
            date,
            actor,
            (
              {
                supplier: 'Profil',
                direct: 'Pembelian',
                receipt: 'Penerimaan',
                invoice: 'Faktur',
                match: 'Pencocokan',
                advance: 'Uang muka',
                pay: 'Pembayaran',
                return: 'Retur',
                replacement: 'Pengganti',
                draft: 'Draf',
              } as Record<string, string>
            )[c.type],
            c.reference || c.number || c.delivery || '—',
            c.items ? rp(total(c.items.map((i) => i.amount))) : c.amount ? rp(c.amount) : '—',
            <div className="flex gap-2">
              {(
                [
                  ['Faktur', c.invoiceFile],
                  ['Surat jalan', c.deliveryFile],
                  ['Bukti', c.proof],
                ] as const
              ).map(
                ([label, file]) =>
                  file && (
                    <button
                      className="text-primary"
                      key={file}
                      onClick={() => {
                        void open(file);
                      }}
                    >
                      {label}
                    </button>
                  ),
              )}
            </div>,
          ])}
        />
      </Section>
    </>
  );
}
export function Comparison(p: Props) {
  const d = p.data;
  const [q, search] = useState(''),
    [high, only] = useState(false),
    [period, limit] = useState(true);
  const vendors = d.suppliers.filter((s) => s.active);
  const rows = unique(d).flatMap((v) => {
    if (!(v.name + ' ' + v.sku).toLowerCase().includes(q.toLowerCase())) return [];
    const matches = vendors
      .map((s) => prices(d, v.variant, s.supplier))
      .map((r) => (period && r.last && !recent(r.last.created) ? undefined : r));
    if (high && !matches.some((x) => x?.high)) return [];
    const lowest = Math.min(...matches.map((r) => Number(r?.last?.effective ?? Infinity)));
    return [
      [
        <b>
          {v.name} / {v.base}
        </b>,
        ...matches.map((r) =>
          !r?.last ? (
            '—'
          ) : (
            <div className="min-w-32">
              <b>{rp(r.last.effective)}</b>
              {Number(r.last.effective) === lowest && <div className="text-primary">Termurah</div>}
              <p className={muted}>
                {number(r.last.quantity)} {v.base} = {rp(r.last.amount)}
              </p>
              {r.change !== null && (
                <span className={r.high ? 'font-semibold text-amber-600' : muted}>
                  {r.change > 0 ? '+' : ''}
                  {number(Number(r.change.toFixed(2)))}%
                </span>
              )}
            </div>
          ),
        ),
      ],
    ];
  });
  return (
    <>
      <p className={muted}>
        Harga dinormalkan ke satuan dasar · peringatan jika naik &gt; {d.rules.rise}%
      </p>
      <Section title="Bandingkan harga pemasok">
        <div className="flex flex-wrap items-center gap-4">
          <input
            className={field + ' max-w-sm'}
            placeholder="Cari bahan"
            value={q}
            onChange={(e) => {
              search(e.target.value);
            }}
          />
          <label>
            <input
              type="checkbox"
              checked={period}
              onChange={(e) => {
                limit(e.target.checked);
              }}
            />{' '}
            90 hari terakhir
          </label>
          <label>
            <input
              type="checkbox"
              checked={high}
              onChange={(e) => {
                only(e.target.checked);
              }}
            />{' '}
            Naik &gt; {d.rules.rise}%
          </label>
        </div>
        <Table headers={['Bahan · satuan dasar', ...vendors.map((s) => s.name)]} rows={rows} />
      </Section>
      {p.owner && (
        <Section title="Kontrol pembelian">
          <form
            className={grid + ' items-end'}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              p.save({
                type: 'policy',
                rise: Number(f.get('rise')),
                threshold: str(f, 'threshold'),
              });
            }}
          >
            <label>
              Peringatan kenaikan (%)
              <input
                required
                type="number"
                min="0"
                name="rise"
                className={field}
                defaultValue={d.rules.rise}
              />
            </label>
            <label>
              Persetujuan mulai (Rp) · 0 untuk nonaktif
              <input
                name="threshold"
                type="number"
                min="0"
                className={field}
                required
                defaultValue={d.rules.threshold}
              />
            </label>
            <Button>Simpan aturan</Button>
          </form>
        </Section>
      )}
    </>
  );
}
export function Restock(p: Props) {
  const d = p.data;
  const [all, show] = useState(false);
  const [vendors, select] = useState<Record<string, string>>({});
  const [quantities, edit] = useState<Record<string, string>>({});
  return (
    <>
      <p className={muted}>
        Draf jumlah beli = target stok − (tersedia + dalam perjalanan). Stok Toko dan Gudang
        dihitung bersama.
      </p>
      <Section title="Saran restock">
        <label>
          <input
            type="checkbox"
            checked={all}
            onChange={(e) => {
              show(e.target.checked);
            }}
          />{' '}
          Semua barang
        </label>
        <Table
          headers={[
            'Barang',
            'Pemasok',
            'Target',
            'Tersedia',
            'Dalam perjalanan',
            'Saran beli',
            'Perkiraan biaya',
            'Draf',
          ]}
          empty="Belum ada kebutuhan pengadaan. Atur minimum dan target di Persediaan."
          rows={unique(d)
            .filter((x) => all || Number(x.suggestion) > 0)
            .map((x) => {
              const choices = d.suppliers
                .filter((s) => s.active)
                .map((s) => ({ s, price: prices(d, x.variant, s.supplier).last?.effective }))
                .sort((a, b) => Number(a.price ?? Infinity) - Number(b.price ?? Infinity));
              const first = choices.find((c) => c.s.supplier === vendors[x.variant]) ?? choices[0],
                form = 'draft-' + x.variant;
              return [
                x.name + ' / ' + x.base,
                <select
                  className={field + ' min-w-52'}
                  value={first?.s.supplier ?? ''}
                  onChange={(e) => {
                    select({ ...vendors, [x.variant]: e.target.value });
                  }}
                  name="supplier"
                  form={form}
                >
                  {choices.map(({ s, price }) => (
                    <option key={s.supplier} value={s.supplier}>
                      {s.name} · {price ? rp(price) : '—'}
                    </option>
                  ))}
                </select>,
                x.target,
                x.available,
                x.incoming,
                <input
                  name="quantity"
                  form={form}
                  className={field + ' min-w-20'}
                  required
                  type="number"
                  min="0.000001"
                  step="0.000001"
                  value={quantities[x.variant] ?? x.suggestion}
                  onChange={(e) => {
                    edit({ ...quantities, [x.variant]: e.target.value });
                  }}
                />,
                first?.price
                  ? rp(Number(first.price) * Number(quantities[x.variant] ?? x.suggestion))
                  : '—',
                <form
                  id={form}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    p.save({
                      type: 'draft',
                      variant: x.variant,
                      supplier: str(f, 'supplier'),
                      quantity: str(f, 'quantity'),
                    });
                  }}
                >
                  <Button disabled={!first || !p.can('purchasing.create')} tone="secondary">
                    Simpan
                  </Button>
                </form>,
              ];
            })}
        />
      </Section>
      <Section title="Draf pengadaan · belum dikirim">
        <Table
          headers={['Tanggal', 'Barang', 'Pemasok', 'Jumlah dasar']}
          rows={d.history.flatMap((h) =>
            h.command.type === 'draft'
              ? [
                  [
                    h.date,
                    name(d, h.command.variant ?? ''),
                    vendor(d, h.command.supplier ?? ''),
                    h.command.quantity,
                  ],
                ]
              : [],
          )}
        />
      </Section>
    </>
  );
}
