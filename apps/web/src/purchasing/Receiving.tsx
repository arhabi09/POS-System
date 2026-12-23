import { useState } from 'react';
import type { z } from 'zod';
import { Button } from '../ui/kit';
import { field, rp } from '../cash/model';
import { previewSchema, today, name, number, str, type Props } from './model';
import { Section, Table, Location, Methods, Upload, Vendor, grid, muted } from './Shared';

function Discount({ suffix }: { suffix: string }) {
  return (
    <label>
      Diskon
      <div className="flex gap-1">
        <input
          className={field}
          type="number"
          min="0"
          name={'discount' + suffix}
          defaultValue="0"
        />
        <select className="w-16 rounded-lg border bg-transparent" name={'kind' + suffix}>
          <option value="amount">Rp</option>
          <option value="percent">%</option>
        </select>
      </div>
    </label>
  );
}
function build(f: FormData, supplier: string, ids: string[]) {
  const type = str(f, 'type');
  const discount = (key: string) => ({
    kind: str(f, 'kind' + key),
    value: str(f, 'discount' + key) || '0',
  });
  return {
    type,
    supplier,
    number: str(f, 'number'),
    location: str(f, 'location'),
    delivery: str(f, 'delivery'),
    pay: str(f, 'method') || undefined,
    due: str(f, 'due') || undefined,
    received: [today(), ''].includes(str(f, 'received')) ? undefined : str(f, 'received'),
    basis: str(f, 'basis'),
    freight: str(f, 'freight') || '0',
    handling: str(f, 'handling') || '0',
    discount: discount(''),
    lines: ids.map((key) => {
      const get = (s: string) => str(f, s + key);
      const [variant, unit] = get('product').split('/');
      return {
        variant,
        unit,
        quantity: get('quantity'),
        received: get('received') || undefined,
        bonus: get('bonus') || '0',
        price: get('price'),
        discount: discount(key),
        damaged: get('damaged') || '0',
        rejected: get('rejected') || '0',
        weight: get('weight') || '0',
        manual: get('manual') || '0',
        link: get('link') || undefined,
      };
    }),
  };
}
function Row({ p, k, type, basis }: { p: Props; k: string; type: string; basis: string }) {
  const [sku, pick] = useState('');
  const options = p.data.items.filter(
    (x) =>
      x.supplier === p.supplier && x.side !== type && x.variant === sku && Number(x.remaining) > 0,
  );
  const qty = (label: string, key: string, value?: string) => (
    <label>
      {label}
      <input
        className={field}
        type="number"
        required={key === 'quantity' || key === 'price'}
        name={key + k}
        defaultValue={value}
        min="0"
        step={key === 'price' || key === 'manual' ? 1 : '0.000001'}
      />
    </label>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
      <label className="sm:col-span-2">
        Barang · satuan beli
        <select
          className={field}
          required
          defaultValue=""
          name={'product' + k}
          onChange={(e) => {
            pick(e.target.value.split('/')[0] ?? '');
          }}
        >
          <option value="" disabled>
            Pilih barang
          </option>
          {p.data.catalog.map((x) => (
            <option key={x.variant + x.unit} value={x.variant + '/' + x.unit}>
              {x.name} · {x.code} ({x.factor} {x.base})
            </option>
          ))}
        </select>
      </label>
      {qty(type === 'receipt' ? 'Diterima tanpa bonus' : 'Dibeli', 'quantity', '1')}
      {qty('Bonus', 'bonus', '0')}
      {qty('Harga satuan (Rp)', 'price')}
      <Discount suffix={k} />
      {type === 'direct' && (
        <label>
          Diterima + bonus
          <input
            placeholder="Semua"
            type="number"
            className={field}
            min="0.000001"
            step="0.000001"
            name={'received' + k}
          />
        </label>
      )}
      {type !== 'invoice' && (
        <>
          {qty('Rusak dari diterima', 'damaged', '0')}
          {qty('Ditolak (di luar)', 'rejected', '0')}
        </>
      )}
      {basis === 'manual' && qty('Alokasi (Rp)', 'manual', '0')}
      {basis === 'weight' && qty('Berat total (kg)', 'weight')}
      {type !== 'direct' && (
        <label className="sm:col-span-2">
          Tautkan {type === 'invoice' ? 'penerimaan' : 'faktur'}
          <select className={field} name={'link' + k} key={sku + p.supplier}>
            <option value="">Cocokkan nanti</option>
            {options.map((x) => (
              <option key={x.id} value={x.id}>
                {x.number} · baris {x.position + 1} · sisa {number(x.remaining)} dasar
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
export function Receiving(p: Props) {
  const [type, set] = useState('direct'),
    [basis, allocate] = useState('value'),
    [ids, rows] = useState(['a']);
  const [quote, show] = useState<z.infer<typeof previewSchema>>(),
    [issue, fail] = useState(''),
    [checking, check] = useState(false);
  const [terms, tempo] = useState(true);
  const [arrived, arrive] = useState(today);
  const warning = quote?.comparison.some((x) => x.warning);
  const permitted =
    (type === 'invoice' || p.can('purchasing.receive')) &&
    (type === 'receipt' || p.can('purchasing.create'));
  async function submit(f: FormData) {
    const body = build(f, p.supplier, ids);
    if (quote) {
      p.save({ ...body, ack: quote.ack }, f);
      return;
    }
    check(true);
    fail('');
    try {
      show(
        previewSchema.parse(await p.api(p.path + '/preview', { ...body, id: crypto.randomUUID() })),
      );
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Tidak dapat menghitung pembelian.');
    } finally {
      check(false);
    }
  }
  return (
    <>
      <p className={muted}>Pembelian langsung tanpa PO · stok bertambah saat barang diterima.</p>
      {p.can('purchasing.create') && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(new FormData(e.currentTarget));
          }}
          onChange={() => {
            show(undefined);
            fail('');
          }}
        >
          <fieldset disabled={checking} className="min-w-0 space-y-4">
            <Section title="Pemasok & faktur">
              <div className={grid}>
                <Vendor p={p} />
                <label>
                  Dokumen
                  <select
                    name="type"
                    className={field}
                    value={type}
                    onChange={(e) => {
                      set(e.target.value);
                      tempo(true);
                    }}
                  >
                    <option value="direct">Faktur dan penerimaan</option>
                    <option value="receipt">Barang tiba lebih dulu / susulan</option>
                    <option value="invoice">Faktur saja</option>
                  </select>
                </label>
                <Location />
                <label>
                  {type === 'receipt' ? 'No. surat jalan' : 'No. faktur'}
                  <input key={type} required className={field} name="number" />
                </label>
                {type === 'direct' && (
                  <label>
                    No. surat jalan
                    <input name="delivery" className={field} />
                  </label>
                )}
                {type !== 'invoice' && (
                  <label>
                    Tanggal terima
                    <input
                      required
                      type="date"
                      name="received"
                      className={field}
                      max={today()}
                      value={arrived}
                      onChange={(e) => {
                        arrive(e.target.value);
                      }}
                    />
                  </label>
                )}
                {type !== 'receipt' && <Upload name="invoiceFile" title="Faktur" />}
                {type !== 'invoice' && <Upload name="deliveryFile" title="Surat jalan" />}
              </div>
              {type !== 'invoice' && arrived && arrived < today() && (
                <p role="status" className="font-semibold text-amber-600">
                  Stok dan jurnal dicatat pada tanggal terima. HPP penjualan, retur dan produksi
                  sejak tanggal itu dihitung ulang lewat jurnal koreksi.
                </p>
              )}
            </Section>
            <Section title={type === 'invoice' ? 'Barang ditagih' : 'Barang diterima'}>
              <p className={muted}>
                Harga dibandingkan per satuan dasar. Isi jumlah diterima untuk kiriman parsial. Sisa
                faktur tercatat menunggu kiriman.
              </p>
              {ids.map((k) => (
                <div key={k} className="space-y-2 border-b border-[var(--pos-border-default)] pb-4">
                  <Row key={type} p={p} k={k} type={type} basis={basis} />
                  {ids.length > 1 && (
                    <button
                      type="button"
                      className="text-primary"
                      onClick={() => {
                        rows(ids.filter((i) => i !== k));
                        show(undefined);
                      }}
                    >
                      Hapus baris
                    </button>
                  )}
                </div>
              ))}
              <Button
                type="button"
                tone="secondary"
                onClick={() => {
                  rows([...ids, crypto.randomUUID()]);
                  show(undefined);
                }}
              >
                + Tambah barang
              </Button>
            </Section>
            <Section title="Biaya tambahan & pembayaran">
              <div className={grid}>
                <Discount suffix="" />
                <label>
                  Ongkir (Rp)
                  <input className={field} type="number" min="0" name="freight" defaultValue="0" />
                </label>
                <label>
                  Bongkar muat (Rp)
                  <input className={field} type="number" min="0" name="handling" defaultValue="0" />
                </label>
                <label>
                  Alokasi biaya
                  <select
                    className={field}
                    name="basis"
                    value={basis}
                    onChange={(e) => {
                      allocate(e.target.value);
                    }}
                  >
                    <option value="value">Nilai bersih</option>
                    <option value="quantity">Kuantitas</option>
                    <option value="weight">Berat</option>
                    <option value="manual">Manual</option>
                  </select>
                </label>
                {type !== 'receipt' && (
                  <>
                    {p.can('suppliers.pay') && (
                      <div
                        key={type}
                        onChange={(e) => {
                          if (e.target instanceof HTMLSelectElement) tempo(!e.target.value);
                        }}
                      >
                        <Methods terms />
                      </div>
                    )}
                    {terms && (
                      <label>
                        Jatuh tempo · otomatis sesuai termin
                        <input type="date" className={field} name="due" />
                      </label>
                    )}
                  </>
                )}
              </div>
              {quote && (
                <>
                  <Table
                    headers={[
                      'Barang',
                      'Diterima / total dasar',
                      'Biaya',
                      'Harga efektif',
                      'Subtotal',
                    ]}
                    rows={quote.lines.map((l) => [
                      name(p.data, l.variant),
                      type === 'invoice' ? l.quantity : l.received + ' / ' + l.quantity,
                      rp(l.fee),
                      rp(l.effective),
                      rp(l.amount),
                    ])}
                  />
                  {quote.comparison.map((x) => (
                    <p
                      key={x.variant}
                      className={x.warning ? 'font-semibold text-amber-600' : muted}
                    >
                      {name(p.data, x.variant)} ·{' '}
                      {x.previous
                        ? rp(x.previous) + ' → ' + rp(x.effective)
                        : 'Belum ada pembanding'}{' '}
                      {x.warning ? ' · Harga naik di atas ambang. Perlu konfirmasi Owner.' : ''}
                    </p>
                  ))}
                  {quote.approval && (
                    <p>Nominal memerlukan persetujuan Owner atau Admin berizin.</p>
                  )}
                  <p className="text-lg font-semibold">Total {rp(quote.total)}</p>
                </>
              )}
              {issue && <p role="alert">{issue}</p>}
              <Button
                busy={checking}
                disabled={
                  !permitted ||
                  !!(warning && !p.owner) ||
                  !!(quote?.approval && !p.can('purchasing.approve'))
                }
              >
                {quote
                  ? warning
                    ? 'Setujui kenaikan & konfirmasi'
                    : 'Konfirmasi pembelian'
                  : 'Periksa harga & alokasi'}
              </Button>
            </Section>
          </fieldset>
        </form>
      )}
      <Reconcile {...p} />
    </>
  );
}
function Reconcile(p: Props) {
  const [receipt, pick] = useState('');
  const list = p.data.items.filter((x) => Number(x.remaining) > 0 && x.supplier === p.supplier);
  const selected = list.find((i) => i.id === receipt);
  return (
    <Section title="Pencocokan dokumen">
      <Vendor p={p} />
      <Table
        headers={['Dokumen', 'Barang', 'Status', 'Sisa satuan dasar']}
        rows={list.map((i) => [
          i.number,
          name(p.data, i.variant),
          i.side === 'invoice' ? 'Menunggu kiriman' : 'Belum ditagih',
          number(i.remaining),
        ])}
        empty="Tidak ada sisa pencocokan."
      />
      {p.can('purchasing.receive') && list.some((i) => i.side === 'receipt') && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            p.save({
              type: 'match',
              supplier: p.supplier,
              invoice: str(f, 'invoice'),
              receipt,
              quantity: str(f, 'quantity'),
            });
          }}
        >
          <div className={grid}>
            <label>
              Penerimaan
              <select
                required
                className={field}
                value={selected?.id ?? ''}
                onChange={(e) => {
                  pick(e.target.value);
                }}
              >
                <option value="">Pilih penerimaan</option>
                {list
                  .filter((x) => x.side === 'receipt')
                  .map((i) => (
                    <option value={i.id} key={i.id}>
                      {i.number} · {name(p.data, i.variant)} · #{i.position + 1}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Faktur
              <select key={receipt} required name="invoice" className={field}>
                <option value="">Pilih faktur</option>
                {list
                  .filter((x) => x.side === 'invoice' && x.variant === selected?.variant)
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.number} · #{i.position + 1} · {i.remaining}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Jumlah dasar
              <input
                className={field}
                name="quantity"
                type="number"
                min="0.000001"
                step="0.000001"
                required
              />
            </label>
          </div>
          <Button>Cocokkan</Button>
        </form>
      )}
    </Section>
  );
}
