import { useState } from 'react';
import { Button } from '../ui/kit';
import { field, rp } from '../cash/model';
import {
  balance,
  outstanding,
  total,
  str,
  name,
  number,
  unique,
  vendor,
  type Props,
} from './model';
import { Section, Table, Location, Methods, Upload, Vendor, grid, muted, Stats } from './Shared';

export function Debts(p: Props) {
  const { data: d, supplier } = p;
  const [mode, select] = useState('Lunasi');
  const advance = mode === 'Uang muka';
  const bills = outstanding(d, supplier);
  const all = outstanding(d);
  const age = (lower: number, upper: number) =>
    rp(total(all.filter((b) => b.late > lower && b.late <= upper).map((b) => b.balance)));
  const funds = (kind: string) =>
    rp(d.funds.find((f) => f.supplier === supplier && f.kind === kind)?.balance ?? '0');
  const due = all.filter((b) => b.late >= 0);
  return (
    <>
      <p className={muted}>
        {rp(balance(d))} ke {new Set(all.map((b) => b.supplier)).size} pemasok
      </p>
      <Stats
        stats={[
          ['Belum jatuh tempo', age(-Infinity, 0)],
          ['1–30 hari', age(0, 30)],
          ['31–60 hari', age(30, 60)],
          ['> 60 hari', age(60, Infinity)],
        ]}
      />
      {due.length > 0 && (
        <p role="status" className="rounded-lg border border-amber-500 p-3">
          {due.length} faktur jatuh tempo hari ini atau terlambat ·{' '}
          {rp(total(due.map((x) => x.balance)))}
        </p>
      )}
      <div className="grid items-start gap-4 2xl:grid-cols-2">
        <Section title="Utang per pemasok">
          <Table
            headers={['Pemasok', 'Faktur', 'Belum JT', 'Lewat JT', 'Total']}
            rows={d.suppliers
              .filter((s) => balance(d, s.supplier) > 0)
              .map((s) => {
                const list = outstanding(d, s.supplier);
                return [
                  <button
                    className="text-left font-semibold text-primary"
                    onClick={() => {
                      p.choose(s.supplier);
                    }}
                  >
                    {s.name}
                  </button>,
                  list.length,
                  rp(total(list.filter((x) => x.late <= 0).map((x) => x.balance))),
                  rp(total(list.filter((x) => x.late > 0).map((x) => x.balance))),
                  rp(balance(d, s.supplier)),
                ];
              })}
          />
        </Section>
        <Section title={'Bayar · ' + vendor(d, supplier)}>
          <Vendor p={p} />
          <p>
            Total utang {rp(balance(d, supplier))} · Deposit {funds('deposit')} · Nota kredit{' '}
            {funds('credit')}
          </p>
          <div className="flex flex-wrap gap-2">
            {['Lunasi', 'Cicilan', 'Uang muka'].map((x) => (
              <Button
                key={x}
                tone={mode === x ? 'primary' : 'secondary'}
                onClick={() => {
                  select(x);
                }}
              >
                {x}
              </Button>
            ))}
          </div>
          <form
            key={mode + supplier}
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const values = advance
                ? { type: 'advance', amount: str(f, 'amount') }
                : {
                    type: 'pay',
                    items: bills
                      .filter((b) => Number(f.get(b.id)) > 0)
                      .map((b) => ({ invoice: b.id, amount: str(f, b.id) })),
                  };
              p.save(
                { ...values, supplier, reference: str(f, 'reference'), method: str(f, 'method') },
                f,
              );
            }}
          >
            {advance ? (
              <label>
                Uang muka (Rp)
                <input required name="amount" type="number" min="1" className={field} />
              </label>
            ) : (
              <>
                <p className={muted}>Alokasi ke faktur · jatuh tempo terdekat dulu</p>
                <Table
                  headers={['Faktur', 'Sisa', 'Bayar']}
                  empty="Tidak ada tagihan terbuka."
                  rows={bills.map((b) => [
                    <div>
                      {b.number}
                      <p className={b.late > 0 ? 'text-amber-600' : muted}>JT {b.deadline}</p>
                    </div>,
                    rp(b.balance),
                    <input
                      className={field + ' min-w-28'}
                      name={b.id}
                      type="number"
                      min="0"
                      max={b.balance}
                      defaultValue={mode === 'Lunasi' ? b.balance : '0'}
                    />,
                  ])}
                />
              </>
            )}
            <Methods credit={!advance} />
            <label className="block">
              Referensi pembayaran
              <input required className={field} name="reference" />
            </label>
            <Upload name="proof" title="Bukti pembayaran" />
            <Button disabled={!p.can('suppliers.pay') || (!advance && !bills.length)}>
              Konfirmasi pembayaran
            </Button>
          </form>
        </Section>
      </div>
    </>
  );
}

export function Returns(p: Props) {
  const { data: d, supplier } = p;
  const [receipt, pick] = useState(''),
    [outcome, set] = useState('deduct'),
    [qty, amount] = useState('1'),
    [bad, damage] = useState(false);
  const list = d.items.filter(
    (x) =>
      x.side === 'receipt' &&
      x.supplier === supplier &&
      Number(x.quantity) > Number(x.returned) &&
      !Number(x.remaining),
  );
  const row = list.find((x) => x.id === receipt);
  const linked = new Set(d.matches.filter((m) => m.receipt === receipt).map((m) => m.invoice));
  const invoices = new Set(d.items.filter((i) => linked.has(i.id)).map((i) => i.source));
  const bills = outstanding(d, supplier).filter((b) => invoices.has(b.id));
  const damaged = row ? Number(row.damaged) - Number(row.bad_returned) : 0;
  const max = row ? (bad ? damaged : Number(row.quantity) - Number(row.returned) - damaged) : 0;
  const value = row
    ? Math.round(
        (Number(row.final) * (Number(qty) + Number(row.returned))) / Number(row.quantity),
      ) - Number(row.refunded)
    : 0;
  const history = d.returns.filter((r) => r.supplier === supplier);
  return (
    <>
      <Section title="Barang diretur">
        <p className={muted}>
          Pilih penerimaan yang sudah dicocokkan dengan faktur. Retur tidak bisa melebihi jumlah
          diterima dikurangi retur sebelumnya.
        </p>
        <div className={grid}>
          <Vendor p={p} />
          <label className="sm:col-span-2">
            Penerimaan asal
            <select
              className={field}
              value={row?.id ?? ''}
              onChange={(e) => {
                pick(e.target.value);
                damage(false);
                amount('1');
              }}
            >
              <option value="">Pilih barang</option>
              {list.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.number} · {name(d, i.variant)} · {i.location === 'store' ? 'Toko' : 'Gudang'} ·
                  #{i.position + 1}
                </option>
              ))}
            </select>
          </label>
        </div>
        {row && (
          <form
            key={row.id}
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              p.save({
                type: 'return',
                receipt,
                supplier,
                outcome,
                reason: str(f, 'reason'),
                shipment: str(f, 'shipment'),
                quantity: qty,
                damaged: bad,
                method: str(f, 'method') || undefined,
                replacement: str(f, 'replacement') || undefined,
                expected: str(f, 'expected') || undefined,
                invoice: str(f, 'invoice') || undefined,
              });
            }}
          >
            <Table
              headers={[
                'Barang',
                'Diterima',
                'Sudah diretur',
                'Sisa kondisi ini',
                'Retur sekarang',
                'Nilai',
              ]}
              rows={[
                [
                  name(d, row.variant),
                  number(row.quantity),
                  number(row.returned),
                  number(max),
                  <input
                    className={field + ' min-w-24'}
                    type="number"
                    min="0.000001"
                    step="0.000001"
                    max={max.toFixed(6)}
                    required
                    value={qty}
                    onChange={(e) => {
                      amount(e.target.value);
                    }}
                  />,
                  rp(value),
                ],
              ]}
            />
            <label>
              <input
                type="checkbox"
                checked={bad}
                onChange={(e) => {
                  damage(e.target.checked);
                }}
              />{' '}
              Ambil dari stok rusak ({number(damaged)})
            </label>
            <div className={grid}>
              <label>
                Alasan
                <input name="reason" required className={field} />
              </label>
              <label>
                No. pengiriman retur
                <input required className={field} name="shipment" />
              </label>
              <label>
                Penyelesaian
                <select
                  className={field}
                  value={outcome}
                  onChange={(e) => {
                    set(e.target.value);
                  }}
                >
                  <option value="deduct">Potong utang</option>
                  <option value="credit">Nota kredit</option>
                  <option value="refund">Uang kembali</option>
                  <option value="replace">Penggantian SKU sama</option>
                  <option value="exchange">Tukar barang</option>
                </select>
              </label>
              {outcome === 'deduct' && (
                <label>
                  Faktur asal
                  <select required name="invoice" className={field}>
                    {!bills.length && <option value="">Tidak ada utang terkait</option>}
                    {bills.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.number} · {rp(b.balance)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {outcome === 'refund' && <Methods />}
              {outcome === 'exchange' && (
                <>
                  <label>
                    Barang pengganti
                    <select required className={field} name="replacement">
                      {unique(d)
                        .filter((x) => x.variant !== row.variant)
                        .map((x) => (
                          <option key={x.variant} value={x.variant}>
                            {x.name} / {x.base}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Jumlah pengganti
                    <input
                      type="number"
                      required
                      min="0.000001"
                      step="0.000001"
                      name="expected"
                      className={field}
                    />
                  </label>
                </>
              )}
            </div>
            <p>
              Nilai retur <b>{rp(value)}</b> · Stok berkurang saat pengiriman dikonfirmasi.
            </p>
            <Button
              disabled={
                !p.can('purchasing.approve') ||
                (['refund', 'deduct'].includes(outcome) && !p.can('suppliers.pay'))
              }
            >
              Setujui & catat pengiriman
            </Button>
          </form>
        )}
      </Section>
      <Section title="Riwayat retur">
        <Table
          headers={[
            'Pengiriman',
            'Alasan',
            'Nilai asal',
            'Nilai persediaan',
            'Selisih',
            'Penyelesaian',
          ]}
          rows={history.map((r) => [
            r.shipment,
            r.reason,
            rp(r.amount),
            rp(r.stock_value),
            rp(Number(r.amount) - Number(r.stock_value)),
            r.received
              ? 'Pengganti diterima'
              : (
                  {
                    refund: 'Uang kembali',
                    credit: 'Nota kredit',
                    deduct: 'Potong utang',
                    exchange: 'Tukar barang',
                    replace: 'Penggantian',
                  } as Record<string, string>
                )[r.outcome],
          ])}
        />
      </Section>
      {history
        .filter((r) => r.variant && !r.received)
        .map((r) => (
          <Section
            key={r.id}
            title={
              'Terima pengganti · ' +
              r.shipment +
              ' · ' +
              name(d, r.variant ?? '') +
              ' × ' +
              (r.expected ?? '')
            }
          >
            <form
              className={grid + ' items-end'}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                p.save({
                  type: 'replacement',
                  supplier,
                  source: r.id,
                  location: str(f, 'location'),
                  delivery: str(f, 'delivery'),
                });
              }}
            >
              <Location />
              <label>
                Surat jalan
                <input name="delivery" required className={field} />
              </label>
              <Button disabled={!p.can('purchasing.receive')}>Terima barang</Button>
            </form>
          </Section>
        ))}
    </>
  );
}
