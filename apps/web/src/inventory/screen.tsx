import { useState, type SubmitEvent } from 'react';
import {
  ArrowLeft,
  RefreshCw,
  Warehouse,
  Truck,
  ClipboardList,
  Search,
  ArrowRight,
  TriangleAlert,
} from 'lucide-react';
import {
  inventorySchema,
  stockCardSchema,
  type StockItem,
  type Inventory,
  type Place,
  type StockAction,
} from '@pos/contracts';
import { type Active, type Translate, rupiah } from '../catalog/model';
import type { z } from 'zod';
import './stock.css';

type Props = {
  active: Active;
  initial: Inventory;
  tr: Translate;
  close: () => void;
  busy: boolean;
  error: string;
  api: (path: string, body?: unknown) => Promise<unknown>;
  run: (work: () => Promise<void>) => void;
};
type Tab = 'stock' | 'orders' | 'counts' | 'card';
const locations = ['store', 'warehouse'] as const;
const opposite = (x: Place) => (x === 'warehouse' ? 'store' : 'warehouse');
type Action = StockAction['kind'];
type Card = z.infer<typeof stockCardSchema>;
const field = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === 'string' ? v.trim() : '';
};
const num = (form: FormData, key: string) => field(form, key).replace(',', '.');
export function InventoryScreen({ active, initial, tr, close, busy, error, api, run }: Props) {
  const [outlet, select] = useState(active.outlets[0] ?? '');
  const [data, update] = useState(initial);
  const [tab, open] = useState<Tab>('stock');
  const [query, search] = useState('');
  const [low, onlyLow] = useState(false);
  const [notice, say] = useState('');
  const [variant, choose] = useState('');
  const [card, history] = useState<Card>([]);
  const [place, locate] = useState<Place>('store');
  const [kind, mode] = useState<Action>('request');
  const [batch, session] = useState(() => crypto.randomUUID());
  const [retry, reuse] = useState<{ key: string; id: string }>();
  const can = (code: string) => active.permissions.includes('inventory.' + code);
  const costs = active.permissions.includes('products.view_cost');
  const name = (p: Place) => (p === 'store' ? tr('Toko', 'Store') : tr('Gudang', 'Warehouse'));
  const label: Record<Action, string> = {
    opening: tr('Stok awal', 'Opening stock'),
    in: tr('Koreksi masuk', 'Positive adjustment'),
    out: tr('Pemakaian internal', 'Internal use'),
    request: tr('Minta perpindahan', 'Request transfer'),
    reserve: tr('Reservasi', 'Reserve'),
    cancel: tr('Batalkan', 'Cancel'),
    send: tr('Kirim', 'Dispatch'),
    receive: tr('Terima', 'Receive'),
    damage: tr('Tandai rusak', 'Mark damaged'),
    restore: tr('Pulihkan', 'Restore'),
    rules: tr('Minimum, rak & bin', 'Minimum, shelf & bin'),
    count: tr('Opname', 'Count'),
    approve: tr('Setujui', 'Approve'),
    reject: tr('Tolak', 'Reject'),
  };
  const ledgerLabels: Record<string, string> = {
    ...label,
    purchase: tr('Penerimaan pembelian', 'Purchase receipt'),
    purchase_cost: tr('Koreksi biaya pembelian', 'Purchase cost adjustment'),
    purchase_return: tr('Retur pembelian', 'Purchase return'),
    sale: tr('Penjualan', 'Sale'),
    return: tr('Retur penjualan', 'Sales return'),
  };
  const options: Action[] = [];
  if (can('request')) options.push('request', 'reserve');
  if (can('adjust')) {
    if (costs) options.push('opening', 'in');
    options.push('out', 'damage', 'restore', 'rules');
  }
  const item = data.items.find((x) => x.variant === variant);
  const orders = data.documents.filter((d) => d.kind !== 'count');
  const observations = data.documents.filter((d) => d.kind === 'count');
  const items = data.items.filter(
    (i) =>
      (tab !== 'stock' || !low || i.store.low || i.warehouse.low) &&
      [i.name, i.category, i.sku, i[place].rack, i[place].bin].some((v) =>
        v.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  const tabs: [Tab, string][] = [
    ['stock', tr('Stok', 'Stock')],
    [
      'orders',
      tr('Perpindahan & reservasi', 'Transfers & holds') + ' (' + String(orders.length) + ')',
    ],
  ];
  if (can('adjust') || can('approve')) tabs.push(['counts', label.count]);
  function go(next: Tab) {
    open(next);
    search('');
    say('');
    reuse(undefined);
    session(crypto.randomUUID());
  }
  const list = async (id: string) => inventorySchema.parse(await api('inventory/' + id));
  const entries = async (id: string) =>
    stockCardSchema.parse(await api('inventory/' + outlet + '/' + id));
  function reload(id: string) {
    run(async () => {
      update(await list(id));
      if (id !== outlet) {
        select(id);
        go('stock');
        onlyLow(false);
      } else if (tab === 'card') history(await entries(variant));
    });
  }
  function detail(i: StockItem, source: Place) {
    run(async () => {
      history(await entries(i.variant));
      choose(i.variant);
      locate(source);
      mode(options[0] ?? 'request');
      go('card');
    });
  }
  function send(payload: Record<string, unknown>, after?: () => void) {
    const key = JSON.stringify([outlet, payload]);
    const id = retry?.key === key ? retry.id : crypto.randomUUID();
    reuse({ key, id });
    say('');
    run(async () => {
      await api('inventory', { outlet, actions: [{ ...payload, requestId: id }] });
      update(await list(outlet));
      if (tab === 'card') history(await entries(variant));
      after?.();
      reuse(undefined);
      say(tr('Tersimpan.', 'Saved.'));
    });
  }
  const locationSelect = (
    <select
      aria-label={tr('Lokasi', 'Location')}
      value={place}
      onChange={(e) => {
        locate(e.target.value as Place);
        session(crypto.randomUUID());
      }}
    >
      {locations.map((l) => (
        <option key={l} value={l}>
          {name(l)}
        </option>
      ))}
    </select>
  );
  const find = (
    <div className="cat-row">
      <Search size={18} />
      <input
        aria-label={tr('Cari stok', 'Find inventory')}
        placeholder={tr(
          'Cari produk, SKU, kategori, rak atau bin',
          'Search product, SKU, category, shelf or bin',
        )}
        value={query}
        onChange={(e) => {
          search(e.target.value);
        }}
      />
      {locationSelect}
    </div>
  );
  const quantity = (value = '', text = tr('Jumlah', 'Quantity')) => (
    <label>
      {text}
      <input required inputMode="decimal" name="quantity" defaultValue={value} placeholder="0" />
    </label>
  );
  const reason = (
    <label>
      {tr('Alasan / referensi', 'Reason / reference')}
      <input name="reason" maxLength={250} required />
    </label>
  );
  const cost = (required: boolean) => (
    <label>
      {tr('Modal per satuan dasar (Rp)', 'Unit cost (Rp)')}
      <input
        name="cost"
        inputMode="decimal"
        required={required}
        placeholder={required ? '10000' : tr('Kosong = rata-rata', 'Blank = average')}
      />
    </label>
  );
  function mutate(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const base = { variant, kind, location: place };
    if (kind === 'rules')
      send({
        ...base,
        minimum: num(f, 'minimum'),
        target: num(f, 'target'),
        rack: field(f, 'rack'),
        bin: field(f, 'bin'),
      });
    else
      send(
        {
          ...base,
          quantity: num(f, 'quantity'),
          reason: field(f, 'reason'),
          cost: num(f, 'cost') || undefined,
        },
        () => {
          form.reset();
        },
      );
  }
  function documents(docs: Inventory['documents']) {
    return docs.map((d) => {
      const i = data.items.find((s) => s.variant === d.variant);
      if (!i) return null;
      const source = d.location,
        dest = opposite(source);
      const act = (action: Action, qty?: string) => {
        send({
          variant: d.variant,
          kind: action,
          location: action === 'receive' ? dest : source,
          reference: d.id,
          quantity: qty,
        });
      };
      const canApprove = can('approve') && (active.is_owner || active.mid !== d.mid);
      const sent = d.status === 'sent';
      return (
        <article className="cat-card" key={d.id}>
          <div className="cat-row">
            <h2>
              {i.name} · {i.sku}
            </h2>
            <b>
              {label[d.kind]} · {name(source)}
              {d.kind === 'request' && (
                <>
                  {' '}
                  <ArrowRight size={16} /> {name(dest)}
                </>
              )}
            </b>
          </div>
          <p>
            {d.actor} · {new Date(d.created).toLocaleString()} · {d.reason} · #{d.id.slice(-8)}
          </p>
          {d.kind === 'count' ? (
            <>
              <p>
                {tr('Acuan', 'Expected')} {d.expected} · {tr('Fisik', 'Counted')} {d.quantity} ·{' '}
                {tr('Selisih', 'Difference')} {d.difference} {i.unit}
              </p>
              {canApprove && (
                <div className="cat-row">
                  <button
                    onClick={() => {
                      act('reject');
                    }}
                  >
                    {label.reject}
                  </button>
                  <button
                    className="primary"
                    onClick={() => {
                      act('approve');
                    }}
                  >
                    {label.approve}
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="cat-row">
                <strong>
                  {d.remaining} / {d.quantity} {i.unit} ·{' '}
                  {sent ? tr('Dalam perjalanan', 'In transit') : tr('Direservasi', 'Reserved')}
                </strong>
                <span>{[i[source].rack, i[source].bin].filter(Boolean).join(' / ')}</span>
              </div>
              {!sent && (
                <div className="cat-row">
                  {(d.mid === active.mid || can('adjust')) && (
                    <button
                      onClick={() => {
                        act('cancel');
                      }}
                    >
                      {label.cancel}
                    </button>
                  )}
                  {d.kind === 'request' && can(source === 'store' ? 'send_store' : 'send') && (
                    <button
                      className="primary"
                      onClick={() => {
                        act('send');
                      }}
                    >
                      {label.send}
                    </button>
                  )}
                </div>
              )}
              {sent && can(dest === 'store' ? 'receive_store' : 'receive_warehouse') && (
                <form
                  key={d.remaining}
                  className="cat-grid"
                  onSubmit={(e) => {
                    e.preventDefault();
                    act('receive', num(new FormData(e.currentTarget), 'quantity'));
                  }}
                >
                  {quantity(d.remaining, tr('Diterima sekarang', 'Receive now'))}
                  <button className="primary">{label.receive}</button>
                </form>
              )}
            </>
          )}
        </article>
      );
    });
  }
  return (
    <main className="catalog inventory">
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
            reload(e.target.value);
          }}
        >
          {active.outlets.map((o, i) => (
            <option key={o} value={o}>
              {active.outletNames[i]}
            </option>
          ))}
        </select>
        <button
          disabled={busy}
          title={tr('Muat ulang', 'Refresh')}
          onClick={() => {
            reload(outlet);
          }}
        >
          <RefreshCw size={18} />
        </button>
      </div>
      <fieldset disabled={busy}>
        <h1>{tr('Persediaan', 'Inventory')}</h1>
        {tab !== 'counts' && (
          <div className="cat-metrics">
            {[<Warehouse />, <Truck />, <TriangleAlert />].map((icon, i) => (
              <div key={i}>
                {icon}
                <div>
                  <p>
                    {
                      [
                        tr('SKU dilacak', 'Tracked SKUs'),
                        tr('Kiriman aktif', 'In transit'),
                        tr('SKU di batas minimum', 'Low stock SKUs'),
                      ][i]
                    }
                  </p>
                  <strong>
                    {
                      [
                        data.items.length,
                        orders.filter((d) => d.status === 'sent').length,
                        data.items.filter((x) => x.store.low || x.warehouse.low).length,
                      ][i]
                    }
                  </strong>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="cat-tabs cat-row">
          {tabs.map(([key, title]) => (
            <button
              key={key}
              aria-pressed={tab === key}
              onClick={() => {
                go(key);
              }}
            >
              {title}
            </button>
          ))}
        </div>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {tab === 'stock' && (
          <div className="cat-card">
            {find}
            <label>
              <input
                type="checkbox"
                checked={low}
                onChange={(e) => {
                  onlyLow(e.target.checked);
                }}
              />
              {tr('Hanya stok minimum', 'Low stock only')}
            </label>
            {!items.length && (
              <p>
                {tr(
                  'Tidak ada SKU yang cocok. Aktifkan Lacak stok di katalog.',
                  'No matches. Enable stock tracking in the catalog.',
                )}
              </p>
            )}
            {items.map((i) => (
              <div className="stock-line" key={i.variant}>
                <div>
                  <button
                    onClick={() => {
                      detail(i, place);
                    }}
                  >
                    {i.name}
                  </button>
                  <p>
                    {i.sku} · {i.unit}
                  </p>
                </div>
                {locations.map((l) => (
                  <div key={l}>
                    <p>
                      {name(l)} · {tr('tersedia', 'available')}
                    </p>
                    <button
                      onClick={() => {
                        detail(i, l);
                      }}
                    >
                      {i[l].available}
                      {i[l].low && <TriangleAlert size={16} />}
                    </button>
                  </div>
                ))}
                <div>
                  <p>{tr('Transit', 'In transit')}</p>
                  {i.transit}
                </div>
                <div>
                  <p>Total</p>
                  <strong>{i.total}</strong>
                </div>
                <button
                  onClick={() => {
                    detail(i, place);
                  }}
                >
                  <ClipboardList size={17} />
                  {tr('Kartu stok', 'Stock card')}
                </button>
              </div>
            ))}
          </div>
        )}
        {tab === 'orders' &&
          (orders.length ? (
            documents(orders)
          ) : (
            <div className="cat-card">
              {tr(
                'Belum ada permintaan. Buka kartu stok untuk membuat permintaan.',
                'Open a stock card to request stock.',
              )}
            </div>
          ))}
        {tab === 'counts' && (
          <>
            {can('adjust') && (
              <div className="cat-card">
                <h2>
                  {tr('Hitung buta', 'Blind count')} · #{batch.slice(-8)}
                </h2>
                <p>
                  {tr(
                    'Pilih lokasi. Simpan tiap hasil segera setelah dihitung. Selisih baru diterapkan setelah persetujuan.',
                    'Choose a location and submit each count immediately. Differences are applied after approval.',
                  )}
                </p>
                {find}
                {items.map((i) => (
                  <div key={i.variant + place} className="cat-pack">
                    <strong>
                      {i.name} · {i.sku} · {i.unit} · {i[place].rack} {i[place].bin}
                    </strong>
                    {observations.some((d) => d.variant === i.variant && d.location === place) ? (
                      <p>{tr('Menunggu persetujuan', 'Pending approval')}</p>
                    ) : (
                      <form
                        className="cat-grid"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          send({
                            kind: 'count',
                            location: place,
                            variant: i.variant,
                            batch,
                            reason: field(f, 'reason'),
                            quantity: num(f, 'quantity'),
                            cost: num(f, 'cost') || undefined,
                          });
                        }}
                      >
                        {quantity('', tr('Jumlah fisik', 'Physical count'))}
                        {reason}
                        {costs && cost(false)}
                        <button className="primary">{tr('Catat hasil', 'Record count')}</button>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            )}
            {!!observations.length && (
              <details>
                <summary>
                  {tr('Tinjau opname', 'Review counts')} ({observations.length})
                </summary>
                {documents(observations)}
              </details>
            )}
          </>
        )}
        {tab === 'card' && item && (
          <>
            <div className="cat-card">
              <div className="cat-row">
                <h2>
                  {item.name} · {item.sku} · {item.unit}
                </h2>
                {locationSelect}
              </div>
              <div className="cat-grid">
                {locations.map((l) => {
                  const b = item[l];
                  return (
                    <div className="cat-pack" key={l}>
                      <strong>
                        {name(l)} · {b.available} {tr('tersedia', 'available')}
                      </strong>
                      <p>
                        {tr('Fisik', 'Physical')} {b.physical} · {tr('Dipesan', 'Reserved')}{' '}
                        {b.reserved} · {tr('Rusak', 'Damaged')} {b.damaged}
                      </p>
                      <p>
                        Min {b.minimum} · Target {b.target} · {tr('Menunggu', 'Incoming')}{' '}
                        {b.incoming}
                      </p>
                      <p>
                        {tr('Rak', 'Shelf')} {b.rack || '—'} · Bin {b.bin || '—'}
                      </p>
                      {b.low && (
                        <button
                          disabled={!can('request') || b.suggested === '0'}
                          onClick={() => {
                            send({
                              kind: 'request',
                              variant,
                              location: opposite(l),
                              quantity: b.suggested,
                              reason: 'Isi ulang ' + name(l),
                            });
                          }}
                        >
                          {tr('Minta isi ulang', 'Request refill')} · {b.suggested} {item.unit}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <p>
                Total {item.total} {item.unit} · Transit {item.transit}{' '}
                {item.value !== undefined && item.average !== undefined && (
                  <>
                    {' '}
                    · {tr('Nilai', 'Value')} {rupiah(item.value)} · {tr('Rata-rata', 'Average')}{' '}
                    {rupiah(item.average)}
                  </>
                )}
              </p>
              {!!options.length && (
                <form key={kind + place} onSubmit={mutate}>
                  <div className="cat-grid">
                    <label>
                      {tr('Tindakan', 'Action')}
                      <select
                        value={kind}
                        onChange={(e) => {
                          mode(e.target.value as Action);
                        }}
                      >
                        {options.map((o) => (
                          <option key={o} value={o}>
                            {label[o]}
                          </option>
                        ))}
                      </select>
                    </label>
                    {kind === 'rules' ? (
                      (['minimum', 'target', 'rack', 'bin'] as const).map((k, i) => (
                        <label key={k}>
                          {['Minimum', 'Target', tr('Rak', 'Shelf'), 'Bin'][i]}
                          <input name={k} defaultValue={item[place][k]} required={i < 2} />
                        </label>
                      ))
                    ) : (
                      <>
                        {quantity()}
                        {(kind === 'opening' || kind === 'in') && cost(true)}
                        {reason}
                      </>
                    )}
                  </div>
                  <button className="primary">
                    {label[kind]} · {name(place)}
                    {kind === 'request' ? ' → ' + name(opposite(place)) : ''}
                  </button>
                </form>
              )}
            </div>
            <div className="cat-card">
              <h2>
                {tr('Kartu stok', 'Stock card')} · {name(place)}
              </h2>
              {card
                .filter((h) => h.location === place)
                .map((h) => (
                  <div key={h.id} className="cat-pack">
                    <div className="cat-row">
                      <strong>
                        {ledgerLabels[h.kind] ?? h.kind} · {h.before} → {h.after} ({h.delta})
                      </strong>
                      <span>#{(h.reference ?? h.id).slice(-8)}</span>
                    </div>
                    <p>
                      {h.actor} · {new Date(h.created).toLocaleString()} · {h.reason}
                    </p>
                    <p>
                      Δ {tr('reservasi', 'reserved')} {h.reserved} · Δ {tr('rusak', 'damaged')}{' '}
                      {h.damaged} · Δ transit {h.transit}
                      {h.value !== undefined && (
                        <>
                          {' '}
                          · Δ {tr('nilai', 'value')} {rupiah(h.value)}
                          {Number(h.correction)
                            ? ` (${tr('koreksi HPP', 'cost correction')} ${rupiah(h.correction ?? '0')})`
                            : ''}{' '}
                          {h.journal
                            ? ' · ' + tr('Jurnal', 'Journal') + ' #' + h.journal.slice(-8)
                            : ''}
                        </>
                      )}
                    </p>
                  </div>
                ))}
            </div>
          </>
        )}
      </fieldset>
    </main>
  );
}
