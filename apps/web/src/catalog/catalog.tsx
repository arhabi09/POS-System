import { createPortal } from 'react-dom';
import { Promotions } from './Promotions';
import { useState, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  Plus,
  Barcode,
  Package,
  Tags,
  Layers,
  Search,
  Download,
  ScanLine,
  Printer,
  History,
} from 'lucide-react';
import {
  catalogSchema,
  offerSchema,
  groupNames,
  type Product,
  type Catalog,
  type Offer,
} from '@pos/contracts';
import JsBarcode from 'jsbarcode';
import { z } from 'zod';
import { Scan } from './Scan';
import { Modal, Field, Button, Alert } from '@pos/ui-web';
import { barcodeHit } from './model';
import { Editor } from './editor';
import { byUnit, blankProduct, rupiah, type Active, type Translate } from './model';
import { read, download, type preview } from './sheet';
import './catalog.css';

function Label({ value }: { value: string }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (ref.current)
      JsBarcode(ref.current, value, { format: 'CODE128', height: 55, width: 2, fontSize: 16 });
  }, [value]);
  return <svg aria-label={value} ref={ref} />;
}
type Props = {
  outlet: string;
  active: Active;
  initial: Catalog;
  tr: Translate;
  close: () => void;
  busy: boolean;
  error: string;
  api: (path: string, body?: unknown) => Promise<unknown>;
  run: (work: () => Promise<void>) => void;
};
const historySchema = z.array(
  z.object({
    variant: z.string(),
    unit: z.string(),
    actor: z.string().nullable(),
    date: z.string(),
    previous: z.object({ price: z.string(), rules: z.array(z.unknown()) }).nullable(),
    current: z.object({ price: z.string(), rules: z.array(z.unknown()) }),
    reason: z.string(),
  }),
);
export function CatalogScreen({
  outlet,
  active,
  initial,
  tr,
  close,
  busy,
  error,
  api,
  run,
}: Props) {
  const [data, update] = useState(initial);
  const [term, search] = useState('');
  const [category, filter] = useState('');
  const [edit, start] = useState<Product>();
  const [label, print] = useState<Product>();
  const [history, show] = useState<z.infer<typeof historySchema>>();
  const [tab, go] = useState('products');
  const [chosen, choose] = useState('');
  const [offers, results] = useState<Offer[]>();
  const [upload, review] = useState<ReturnType<typeof preview>>();
  const [notice, say] = useState('');
  const canAdd = active.permissions.includes('products.create'),
    canEdit = active.permissions.includes('products.update');
  const retail = active.business_type === 'retail';
  const [matched, match] = useState<ReturnType<typeof barcodeHit>>();
  const [adding, addStock] = useState(false);
  const [requestId, identify] = useState('');
  const outletName = active.outletNames[active.outlets.indexOf(outlet)] ?? '';
  function scanned(code: string) {
    const hit = barcodeHit(data.products, code);
    if (hit) {
      identify(crypto.randomUUID());
      addStock(false);
      match(hit);
      return;
    }
    if (!canAdd) {
      say(
        tr('Produk belum terdaftar. Hubungi pengelola.', 'Unknown product. Contact your manager.'),
      );
      return;
    }
    const unit = data.units.find((u) => u.code === 'PCS') ?? data.units[0];
    if (!unit) {
      change('units');
      say(tr('Tambahkan satuan pertama, misalnya PCS.', 'Add your first unit, e.g. PCS.'));
      return;
    }
    const product = blankProduct(unit.id);
    const pack = product.variants[0]?.units[0];
    if (pack) pack.supplier = [code];
    change('products');
    start(product);
  }
  const categories = tab === 'categories';
  const list = categories ? data.categories : data.units;
  const current = list.find((x) => x.id === chosen);
  const query = term.trim().toLowerCase();
  const matches = data.products.filter(
    (p) =>
      (!category || p.category === category) &&
      [
        p.name,
        ...p.variants.flatMap((v) => [
          v.name,
          v.sku,
          ...v.units.flatMap((u) => [u.internal, ...u.supplier]),
        ]),
      ].some((val) => val.toLowerCase().includes(query)),
  );
  const save = (
    products: Product[],
    reason: string,
    opening?: ReturnType<typeof preview>['opening'],
  ) => {
    run(async () => {
      await api('catalog/products', {
        products,
        reason,
        ...(opening?.length ? { opening: { outlet, lines: opening } } : {}),
      });
      update(catalogSchema.parse(await api('catalog')));
      start(undefined);
      review(undefined);
      go('products');
      filter('');
      search('');
      say(tr('Produk tersimpan.', 'Product saved.'));
    });
  };
  function change(next: string) {
    go(next);
    start(undefined);
    print(undefined);
    choose('');
    show(undefined);
    say('');
    results(undefined);
    review(undefined);
  }
  const names = new Map(data.categories.map((c) => [c.id, c.name]));
  const tabs = [
    ['products', tr('Produk', 'Products')],
    ['categories', tr('Kategori', 'Categories')],
    ['units', tr('Satuan', 'Units')],
    ['quote', tr('Cek harga', 'Price check')],
    ['file', 'Excel'],
    ['promo', tr('Promosi', 'Promotions')],
  ] as const;
  return (
    <main className="catalog">
      <div className="cat-row">
        <button className="back" onClick={close}>
          <ArrowLeft size={16} />
          {active.name}
        </button>
        <span>{tr('Master produk', 'Product catalog')}</span>
      </div>
      {matched &&
        createPortal(
          <Modal
            open
            title={tr('Barcode sudah terdaftar', 'Barcode already registered')}
            onClose={() => {
              if (!busy) match(undefined);
            }}
          >
            <strong>
              {matched.product.name} · {matched.variant.name}
            </strong>
            <p>
              {matched.variant.sku} · {byUnit(data, matched.pack.unit)} ·{' '}
              {rupiah(matched.pack.price)}
            </p>
            <Alert text={error} />
            {!edit && !adding && canEdit && (
              <Button
                tone="secondary"
                onClick={() => {
                  start(matched.product);
                  match(undefined);
                }}
              >
                {tr('Buka produk', 'Open product')}
              </Button>
            )}
            {matched.product.active &&
              matched.variant.active &&
              matched.product.tracked &&
              outlet &&
              ['inventory.read', 'inventory.adjust', 'products.view_cost'].every((code) =>
                active.permissions.includes(code),
              ) &&
              (adding ? (
                <form
                  className="grid gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const action = {
                      kind: 'in',
                      location: 'store',
                      variant: matched.variant.id,
                      requestId,
                      quantity: f.get('quantity'),
                      cost: f.get('cost'),
                      reason: 'Stok masuk dari pemindaian barcode',
                    };
                    run(async () => {
                      await api('inventory', { outlet, actions: [action] });
                      match(undefined);
                      say(tr('Stok toko ditambahkan.', 'Store stock added.'));
                    });
                  }}
                >
                  <p>
                    {outletName} · {tr('Stok Toko dalam satuan dasar', 'Store stock in base units')}{' '}
                    ({byUnit(data, matched.variant.units[0]?.unit)})
                  </p>
                  <Field
                    name="quantity"
                    required
                    label={tr('Jumlah masuk', 'Quantity received')}
                    type="number"
                    min="0.000001"
                    step="any"
                  />
                  <Field
                    name="cost"
                    required
                    label={tr('Biaya per satuan dasar (Rp)', 'Cost per base unit (Rp)')}
                    type="number"
                    min={0}
                    step="any"
                  />
                  <Button busy={busy}>{tr('Simpan stok masuk', 'Save stock receipt')}</Button>
                </form>
              ) : (
                <Button
                  onClick={() => {
                    addStock(true);
                  }}
                >
                  {tr('Tambah stok', 'Add stock')}
                </Button>
              ))}
          </Modal>,
          document.body,
        )}
      <fieldset disabled={busy}>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {edit ? (
          <Editor
            data={data}
            active={active}
            tr={tr}
            initial={edit}
            onExisting={scanned}
            outletName={outletName}
            close={() => {
              change('products');
            }}
            save={(p, r, lines) => {
              save([p], r, lines);
            }}
          />
        ) : label ? (
          <>
            <div className="cat-row no-print">
              <button
                onClick={() => {
                  change('products');
                }}
              >
                <ArrowLeft size={16} />
                {tr('Kembali', 'Back')}
              </button>
              {!history && (
                <button
                  className="primary"
                  onClick={() => {
                    window.print();
                  }}
                >
                  <Printer size={16} />
                  {tr('Cetak label', 'Print labels')}
                </button>
              )}
            </div>
            {history ? (
              <div className="cat-card">
                <h1>{label.name}</h1>
                {history.map((h, i) => (
                  <div key={i} className="cat-pack">
                    <strong>
                      {label.variants.find((v) => v.id === h.variant)?.name} ·{' '}
                      {byUnit(data, h.unit)} · {h.previous ? rupiah(h.previous.price) + ' → ' : ''}
                      {rupiah(h.current.price)}
                    </strong>
                    <p>
                      {h.reason} · {h.actor} · {new Date(h.date).toLocaleString('id-ID')}
                    </p>
                    {!!(h.previous?.rules.length || h.current.rules.length) && (
                      <details>
                        <summary>{tr('Aturan harga', 'Price rules')}</summary>
                        <p>
                          {JSON.stringify(h.previous?.rules ?? [])} →{' '}
                          {JSON.stringify(h.current.rules)}
                        </p>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="cat-labels">
                {label.variants.map((v) =>
                  v.units.map((u) => (
                    <article key={v.sku + u.unit}>
                      <strong>
                        {label.name} · {v.name}
                      </strong>
                      <Label value={u.internal} />
                      <p>
                        {v.sku} · {byUnit(data, u.unit)} · {rupiah(u.price)}
                      </p>
                    </article>
                  )),
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="cat-row">
              <h1>{tr('Katalog produk', 'Product catalog')}</h1>
              {canAdd && (
                <button
                  className="primary"
                  onClick={() => {
                    change('products');
                    if (data.units.length)
                      start(
                        blankProduct(
                          data.units.find((u) => u.code === 'PCS')?.id ?? data.units[0]?.id ?? '',
                        ),
                      );
                    else {
                      change('units');
                      say(
                        tr(
                          'Tambahkan satuan pertama, misalnya PCS.',
                          'Add your first unit, e.g. PCS.',
                        ),
                      );
                    }
                  }}
                >
                  <Plus size={18} />
                  {tr('Tambah produk', 'Add product')}
                </button>
              )}
            </div>
            <div className="cat-metrics">
              {[<Package />, <Layers />, <Tags />].map((icon, i) => (
                <div key={i}>
                  {icon}
                  <div>
                    <p>{[tr('Produk', 'Products'), 'SKU', tr('Kategori', 'Categories')][i]}</p>
                    <strong>
                      {
                        [
                          String(data.products.length) +
                            (data.limit ? ' / ' + String(data.limit) : ''),
                          data.products.reduce((n, p) => n + p.variants.length, 0),
                          data.categories.length,
                        ][i]
                      }
                    </strong>
                  </div>
                </div>
              ))}
            </div>
            <div className="cat-row cat-tabs">
              {tabs
                .filter(([key]) => key !== 'promo' || (active.is_owner && outlet))
                .map(([key, name]) => (
                  <button
                    key={key}
                    aria-pressed={tab === key}
                    onClick={() => {
                      change(key);
                    }}
                  >
                    {name}
                  </button>
                ))}
            </div>
            {tab === 'promo' && active.is_owner && outlet ? (
              <Promotions key={outlet} api={api} catalog={data} outlet={outlet} />
            ) : tab === 'products' ? (
              <div className="cat-card">
                <div className="cat-row">
                  {retail && <Scan tr={tr} read={scanned} />}
                  <Search size={18} />
                  <input
                    aria-label={tr('Cari produk', 'Search products')}
                    placeholder={tr('Nama, SKU, atau barcode', 'Name, SKU, or barcode')}
                    value={term}
                    onChange={(e) => {
                      search(e.target.value);
                    }}
                  />
                  <select
                    aria-label={tr('Filter kategori', 'Filter categories')}
                    value={category}
                    onChange={(e) => {
                      filter(e.target.value);
                    }}
                  >
                    <option value="">{tr('Semua kategori', 'All categories')}</option>
                    {data.categories.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </div>
                {!matches.length && (
                  <div className="cat-empty">
                    <Package size={38} />
                    <h2>
                      {data.products.length
                        ? tr('Produk tidak ditemukan', 'No results')
                        : tr('Belum ada produk', 'No products yet')}
                    </h2>
                    <p>
                      {tr(
                        'Gunakan tab Satuan dan Kategori untuk menyiapkan katalog.',
                        'Set up units and categories to get started.',
                      )}
                    </p>
                  </div>
                )}
                {matches.map((p) => (
                  <details key={p.id} className="cat-item">
                    <summary>
                      <span>
                        <strong>{p.name}</strong>
                        <small>
                          {names.get(p.category ?? '') ?? '—'} · {p.variants.length} SKU ·{' '}
                          {p.active ? tr('Aktif', 'Active') : tr('Nonaktif', 'Inactive')}
                        </small>
                      </span>
                      <span>
                        {p.variants.length > 1 ? '≈ ' : ''}
                        {rupiah(p.variants[0]?.units[0]?.price ?? '0')}
                      </span>
                    </summary>
                    <p>{p.description}</p>
                    {p.variants.map((v) => (
                      <div className="cat-pack" key={v.id}>
                        <strong>
                          {v.name} · {v.sku} {!v.active && tr('(Nonaktif)', '(Inactive)')}
                        </strong>
                        {v.units.map((u) => (
                          <div className="cat-row" key={u.unit}>
                            <span>
                              {byUnit(data, u.unit)} · {u.factor} {byUnit(data, v.units[0]?.unit)} ·{' '}
                              {[u.internal, ...u.supplier].join(' / ')}
                            </span>
                            <strong>{rupiah(u.price)}</strong>
                          </div>
                        ))}
                      </div>
                    ))}
                    <div className="cat-row">
                      {canEdit && (
                        <button
                          onClick={() => {
                            say('');
                            start(p);
                          }}
                        >
                          {tr('Ubah produk', 'Edit product')}
                        </button>
                      )}
                      <button
                        onClick={() => {
                          print(p);
                        }}
                      >
                        <Barcode size={18} />
                        {tr('Label barcode', 'Barcode labels')}
                      </button>
                      {canEdit && active.is_owner && (
                        <button
                          onClick={() => {
                            run(async () => {
                              show(
                                historySchema.parse(await api('catalog/history/' + String(p.id))),
                              );
                              print(p);
                            });
                          }}
                        >
                          <History size={16} />
                          {tr('Riwayat harga', 'Price history')}
                        </button>
                      )}
                    </div>
                  </details>
                ))}
              </div>
            ) : tab === 'quote' ? (
              <div className="cat-card">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const fields = Object.fromEntries(new FormData(e.currentTarget));
                    results(undefined);
                    run(async () => {
                      results(
                        offerSchema.array().parse(
                          await api('catalog/quote', {
                            ...fields,
                            date: fields['date'] || undefined,
                            outlet: fields['outlet'] || undefined,
                          }),
                        ),
                      );
                    });
                  }}
                >
                  <div className="cat-grid">
                    <label>
                      {tr('Nama, SKU, atau barcode', 'Name, SKU, or barcode')}
                      <input required name="query" />
                    </label>
                    <label>
                      {tr('Jumlah', 'Quantity')}
                      <input name="quantity" defaultValue="1" required />
                    </label>
                    <label>
                      Outlet
                      <select name="outlet">
                        <option value="">—</option>
                        {active.outlets.map((o, i) => (
                          <option key={o} value={o}>
                            {active.outletNames[i]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {tr('Grup', 'Group')}
                      <select name="group">
                        {groupNames.map((g) => (
                          <option key={g}>{g}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {tr('Tanggal', 'Date')}
                      <input type="date" name="date" />
                    </label>
                  </div>
                  <button className="primary">
                    <ScanLine size={18} />
                    {tr('Hitung harga', 'Calculate price')}
                  </button>
                </form>
                {offers?.length === 0 && <p>{tr('Tidak ditemukan', 'No results')}</p>}
                {offers?.map((o) => (
                  <div key={o.variantId + o.unitId} className="cat-pack">
                    <strong>
                      {o.name} · {o.variant} · {o.sku}
                    </strong>
                    <p>
                      {rupiah(o.price)} / {o.unit} · {o.baseQuantity} {o.baseUnit}
                    </p>
                    <h2>{rupiah(o.total)}</h2>
                  </div>
                ))}
              </div>
            ) : tab === 'file' ? (
              <div className="cat-card">
                <button
                  onClick={() => {
                    run(() => download(data));
                  }}
                >
                  <Download size={16} />
                  {tr('Ekspor katalog / template Excel', 'Export catalog / Excel template')}
                </button>
                {canAdd && (
                  <>
                    <p>
                      {tr(
                        'Impor produk baru. Gunakan satu baris per satuan, satuan dasar dulu. Samakan Grup untuk satu produk. Format barcode sebagai teks.',
                        'Import new products. One row per unit, base first. Use the same group for one product and format barcodes as text.',
                      )}
                    </p>
                    {active.is_owner && (
                      <p>
                        {tr(
                          'Stok awal opsional. Isi SKU, Stok Toko, Stok Gudang dan HPP per unit pada baris satuan dasar.',
                          'Optional opening stock. Enter SKU, store and warehouse quantities and unit cost on the base unit row.',
                        )}
                      </p>
                    )}
                    <input
                      type="file"
                      accept=".xlsx"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        review(undefined);
                        if (f)
                          run(async () => {
                            review(await read(data, f));
                          });
                      }}
                    />
                    {upload && (
                      <>
                        <h2>
                          {upload.products.length} {tr('produk', 'products')}
                        </h2>
                        {!!upload.opening.length && (
                          <p>
                            {active.is_owner
                              ? String(upload.opening.length) +
                                ' saldo awal · ' +
                                (active.outletNames[active.outlets.indexOf(outlet)] ?? '')
                              : 'Hanya pemilik dapat mengimpor stok awal.'}
                          </p>
                        )}
                        {upload.errors.map((x, i) => (
                          <p key={i} role="alert">
                            {x}
                          </p>
                        ))}
                        {upload.products.map((p, i) => (
                          <p key={i}>
                            {p.name} · {p.variants.length} SKU
                          </p>
                        ))}
                        <button
                          disabled={
                            !!upload.errors.length ||
                            (!!upload.opening.length && (!active.is_owner || !outlet))
                          }
                          className="primary"
                          onClick={() => {
                            save(upload.products, 'Impor Excel', upload.opening);
                          }}
                        >
                          {tr('Konfirmasi impor', 'Confirm import')}
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="cat-card">
                {(chosen ? canEdit : canAdd) && (
                  <form
                    key={chosen + tab}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = Object.fromEntries(new FormData(e.currentTarget));
                      const form = e.currentTarget;
                      run(async () => {
                        const master = await api('catalog/master', {
                          id: chosen || undefined,
                          name: f['name'],
                          ...(categories
                            ? { parent: f['parent'] || null }
                            : {
                                code: f['code'],
                                // Satuan baru tanpa centang mengikuti bawaan server (KG, liter, dst.).
                                fractional:
                                  f['fractional'] === 'on' || (chosen ? false : undefined),
                              }),
                        });
                        update(
                          catalogSchema.parse({
                            ...data,
                            ...z
                              .object({
                                categories: z.array(z.unknown()),
                                units: z.array(z.unknown()),
                              })
                              .parse(master),
                          }),
                        );
                        choose('');
                        form.reset();
                        say(tr('Tersimpan.', 'Saved.'));
                      });
                    }}
                  >
                    <div className="cat-grid">
                      <label>
                        {tr('Nama', 'Name')}
                        <input name="name" required defaultValue={current?.name} />
                      </label>
                      {categories ? (
                        <label>
                          {tr('Induk kategori', 'Parent category')}
                          <select
                            name="parent"
                            defaultValue={
                              current && 'parent' in current ? (current.parent ?? '') : ''
                            }
                          >
                            <option value="">—</option>
                            {data.categories
                              .filter((x) => x.id !== chosen)
                              .map((x) => (
                                <option key={x.id} value={x.id}>
                                  {x.name}
                                </option>
                              ))}
                          </select>
                        </label>
                      ) : (
                        <label>
                          {tr('Kode satuan', 'Unit code')}
                          <input
                            required
                            name="code"
                            placeholder="PCS"
                            defaultValue={current && 'code' in current ? current.code : ''}
                          />
                        </label>
                      )}
                      {!categories && (
                        <div>
                          <label>
                            <input
                              type="checkbox"
                              name="fractional"
                              aria-describedby="fractional-hint"
                              defaultChecked={
                                !!current && 'fractional' in current && current.fractional
                              }
                            />{' '}
                            {tr('Boleh dijual pecahan', 'Allow fractional quantity')}
                          </label>
                          <p className="cat-hint" id="fractional-hint">
                            {tr(
                              'Untuk barang timbang atau curah, misalnya 0,5 kg. KG, GR, L, ML dan M baru otomatis boleh.',
                              'For weighed or bulk goods, e.g. 0.5 kg. New KG, GR, L, ML and M units allow it automatically.',
                            )}
                          </p>
                        </div>
                      )}
                    </div>
                    <button className="primary">{tr('Simpan', 'Save')}</button>
                    {chosen && (
                      <button
                        type="button"
                        onClick={() => {
                          choose('');
                        }}
                      >
                        {tr('Batal', 'Cancel')}
                      </button>
                    )}
                  </form>
                )}
                {list.map((x) => (
                  <div className="cat-row cat-item" key={x.id}>
                    <strong>
                      {'code' in x
                        ? x.code + ' · '
                        : x.parent
                          ? String(names.get(x.parent)) + ' / '
                          : ''}
                      {x.name}
                      {'fractional' in x && x.fractional
                        ? ' · ' + tr('boleh pecahan', 'fractional')
                        : ''}
                    </strong>
                    {canEdit && (
                      <button
                        onClick={() => {
                          choose(x.id);
                          say('');
                        }}
                      >
                        {tr('Ubah', 'Edit')}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </fieldset>
    </main>
  );
}
