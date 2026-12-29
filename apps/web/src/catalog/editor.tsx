import { Scan } from './Scan';
import { barcodeHit, duplicateBarcode } from './model';
import { type preview } from './sheet';
import { useState } from 'react';
import type { Catalog, Product, Variant, Pack, PriceRule } from '@pos/contracts';
import { productTypes, groupNames } from '@pos/contracts';
import { Plus, Trash2, RefreshCw, ArrowLeft } from 'lucide-react';
import {
  type Active,
  type Translate,
  blankPack,
  blankVariant,
  combinations,
  variantsFrom,
  validate,
  byUnit,
} from './model';
type Props = {
  data: Catalog;
  active: Active;
  tr: Translate;
  onExisting: (code: string) => void;
  initial: Product;
  close: () => void;
  outletName: string;
  save: (p: Product, reason: string, lines?: ReturnType<typeof preview>['opening']) => void;
};
export function Editor({ data, active, tr, initial, onExisting, outletName, close, save }: Props) {
  const [p, set] = useState(initial);
  const [reason, why] = useState('');
  const [axes, options] = useState('');
  const [error, fail] = useState('');
  const [index, select] = useState(0);
  const retail = active.business_type === 'retail';
  const [quantity, qty] = useState(''),
    [cost, price] = useState('');
  const opening =
    retail && active.is_owner && !!outletName && !p.id && p.tracked && p.variants.length === 1;
  const v = p.variants[index];
  if (!v) return null;
  const patch = (values: Partial<Product>) => {
    set({ ...p, ...values });
  };
  const change = (values: Partial<Variant>) => {
    patch({ variants: p.variants.map((x, i) => (i === index ? { ...x, ...values } : x)) });
  };
  const pack = (i: number, values: Partial<Pack>) => {
    change({ units: v.units.map((x, j) => (i === j ? { ...x, ...values } : x)) });
  };
  const assign = (i: number, code: string) => {
    const unit = v.units[i];
    if (!unit) return;
    const hit = barcodeHit([p], code);
    if (hit) {
      fail(
        tr('Barcode sudah digunakan', 'Barcode already used') +
          ' · ' +
          hit.variant.name +
          ' · ' +
          byUnit(data, hit.pack.unit),
      );
      return;
    }
    fail('');
    const existing = barcodeHit(data.products, code);
    if (existing && existing.product.id !== p.id) {
      onExisting(code);
      return;
    }
    pack(i, { supplier: [...unit.supplier.filter((x) => x.trim()), code] });
  };
  const names = combinations(axes);
  const physical = !['service', 'bundle', 'composite'].includes(p.type);
  const flags = [
    ['active', tr('Aktif', 'Active')],
    ['sellable', tr('Dijual', 'For sale')],
    ['purchasable', tr('Dibeli', 'Purchased')],
    ['tracked', tr('Lacak stok', 'Track stock')],
    ['ingredient', tr('Bahan resep', 'Ingredient')],
  ] as const;
  const typeLabels = [
    tr('Barang biasa', 'Standard'),
    tr('Bahan baku', 'Raw material'),
    tr('Hasil produksi', 'Manufactured'),
    tr('Racikan', 'Composite'),
    tr('Jasa', 'Service'),
    tr('Paket', 'Bundle'),
  ];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const msg = validate(p);
        if (msg) {
          fail(msg);
          return;
        }
        const duplicate = duplicateBarcode(data.products, p);
        if (duplicate) {
          fail(tr('Barcode sudah digunakan', 'Barcode already used') + ' · ' + duplicate);
          return;
        }
        if (opening && quantity) {
          const sku = v.sku.trim() || 'SKU-' + crypto.randomUUID().slice(0, 12).toUpperCase();
          save({ ...p, variants: [{ ...v, sku }] }, 'Produk baru', [
            { sku, quantity, cost, location: 'store' },
          ]);
          return;
        }
        save(p, reason || 'Produk baru');
      }}
    >
      <div className="cat-row">
        <button type="button" onClick={close}>
          <ArrowLeft size={17} />
          {tr('Batal', 'Cancel')}
        </button>
        <h1>{p.id ? tr('Ubah produk', 'Edit product') : tr('Produk baru', 'New product')}</h1>
      </div>
      {retail && !p.id && (
        <div className="cat-row">
          <Scan
            tr={tr}
            read={(code) => {
              assign(0, code);
            }}
          />
          <span>
            {tr('Barcode satuan dasar', 'Base unit barcode')} ·{' '}
            {v.units[0]?.supplier.join(', ') || '—'}
          </span>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="cat-card cat-grid">
        <label>
          {tr('Nama produk', 'Product name')}
          <input
            required
            maxLength={255}
            value={p.name}
            onChange={(e) => {
              patch({ name: e.target.value });
            }}
          />
        </label>
        <label>
          {tr('Kategori', 'Category')}
          <select
            value={p.category ?? ''}
            onChange={(e) => {
              patch({ category: e.target.value || null });
            }}
          >
            <option value="">—</option>
            {data.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tr('Jenis', 'Type')}
          <select
            value={p.type}
            onChange={(e) => {
              const type = e.target.value as Product['type'];
              patch({
                type,
                tracked: !['service', 'bundle', 'composite'].includes(type),
                ingredient: type === 'raw_material',
              });
            }}
          >
            {productTypes.map((x, i) => (
              <option key={x} value={x}>
                {typeLabels[i]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tr('Deskripsi', 'Description')}
          <input
            maxLength={2000}
            value={p.description}
            onChange={(e) => {
              patch({ description: e.target.value });
            }}
          />
        </label>
        <div className="cat-row span">
          {flags.map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                disabled={!physical && (key === 'ingredient' || key === 'tracked')}
                checked={p[key]}
                onChange={(e) => {
                  patch({ [key]: e.target.checked });
                }}
              />
              {label}
            </label>
          ))}
        </div>
      </div>
      <div className="cat-card">
        <div className="cat-row">
          <h2>
            {tr('Varian', 'Variants')} · {p.variants.length}
          </h2>
          <button
            type="button"
            onClick={() => {
              select(p.variants.length);
              patch({
                variants: [...p.variants, { ...blankVariant(v.units[0]?.unit ?? ''), name: '' }],
              });
            }}
          >
            <Plus size={16} />
            {tr('Tambah varian', 'Add variant')}
          </button>
        </div>
        {!p.id && p.variants.length === 1 && (
          <details>
            <summary>
              {tr('Buat kombinasi warna, ukuran atau atribut lain', 'Generate combinations')}
            </summary>
            <p>
              {tr(
                'Pisahkan pilihan dengan koma dan atribut dengan titik koma. Satuan dan harga disalin, SKU serta barcode dibuat ulang.',
                'Use commas for choices and semicolons between attributes. Copies prices and units with fresh codes.',
              )}
            </p>
            <div className="cat-row">
              <input
                aria-label="Kombinasi"
                placeholder="Merah, Biru; S, M, L"
                value={axes}
                onChange={(e) => {
                  options(e.target.value);
                }}
              />
              <button
                type="button"
                disabled={!names.length}
                onClick={() => {
                  patch({ variants: variantsFrom(names, v) });
                  select(0);
                }}
              >
                {tr('Buat', 'Generate')} {names.length} SKU
              </button>
            </div>
          </details>
        )}
        {p.variants.length > 1 && (
          <div className="cat-row cat-tabs">
            {p.variants.map((x, i) => (
              <button
                type="button"
                aria-pressed={i === index}
                key={i}
                onClick={() => {
                  select(i);
                }}
              >
                {x.name || '#' + String(i + 1)}
                {x.units.some((u) => !u.price) ? ' *' : ''}
              </button>
            ))}
          </div>
        )}
        <div className="cat-grid">
          <label>
            {tr('Nama varian', 'Variant name')}
            <input
              required
              value={v.name}
              onChange={(e) => {
                change({ name: e.target.value });
              }}
            />
          </label>
          <label>
            SKU
            <input
              placeholder={tr('Otomatis', 'Automatic')}
              value={v.sku}
              onChange={(e) => {
                change({ sku: e.target.value });
              }}
            />
          </label>
        </div>
        <div className="cat-row">
          <label>
            <input
              type="checkbox"
              checked={v.active}
              onChange={(e) => {
                change({ active: e.target.checked });
              }}
            />
            {tr('Varian aktif', 'Active variant')}
          </label>
          {!v.id && p.variants.length > 1 && (
            <button
              type="button"
              onClick={() => {
                patch({ variants: p.variants.filter((_, j) => j !== index) });
                select(0);
              }}
            >
              {tr('Hapus varian', 'Remove variant')}
            </button>
          )}
        </div>
        {v.units.map((u, i) => {
          const rule = (j: number, fields: Partial<PriceRule>) => {
            pack(i, { rules: u.rules.map((r, k) => (j === k ? { ...r, ...fields } : r)) });
          };
          return (
            <div className="cat-pack" key={i}>
              <div className="cat-row">
                <h3>
                  {i ? tr('Satuan tambahan', 'Additional unit') : tr('Satuan dasar', 'Base unit')}
                </h3>
                {i > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      change({ units: v.units.filter((_, k) => i !== k) });
                    }}
                  >
                    <Trash2 size={15} />
                    {tr('Hapus satuan', 'Remove unit')}
                  </button>
                )}
              </div>
              <div className="cat-grid">
                <label>
                  {tr('Satuan', 'Unit')}
                  <select
                    required
                    value={u.unit}
                    onChange={(e) => {
                      pack(i, { unit: e.target.value });
                    }}
                  >
                    <option value="">—</option>
                    {data.units.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.code} · {x.name}
                      </option>
                    ))}
                  </select>
                </label>
                {i > 0 && (
                  <label>
                    {tr('Isi per satuan', 'Units per pack')} ({byUnit(data, v.units[0]?.unit)})
                    <input
                      required
                      inputMode="decimal"
                      value={u.factor}
                      onChange={(e) => {
                        pack(i, { factor: e.target.value.replace(',', '.') });
                      }}
                    />
                  </label>
                )}
                <label>
                  {tr('Harga jual (Rp)', 'Selling price (Rp)')}
                  <input
                    required
                    inputMode="decimal"
                    placeholder="20000"
                    value={u.price}
                    onChange={(e) => {
                      pack(i, { price: e.target.value.replace(',', '.') });
                    }}
                  />
                </label>
                <label>
                  Barcode internal
                  <div className="cat-row">
                    <input
                      placeholder={tr('Otomatis', 'Automatic')}
                      value={u.internal}
                      onChange={(e) => {
                        pack(i, { internal: e.target.value });
                      }}
                    />
                    <button
                      title={tr('Buat ulang saat disimpan', 'Generate on save')}
                      type="button"
                      onClick={() => {
                        pack(i, { internal: '' });
                      }}
                    >
                      <RefreshCw size={16} />
                    </button>
                  </div>
                </label>
                <label>
                  {tr('Barcode pemasok (pisahkan koma)', 'Supplier codes (comma separated)')}
                  <input
                    value={u.supplier.join(',')}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.preventDefault();
                    }}
                    onChange={(e) => {
                      pack(i, { supplier: e.target.value ? e.target.value.split(',') : [] });
                    }}
                  />
                </label>
                {retail && (
                  <Scan
                    tr={tr}
                    unit={byUnit(data, u.unit)}
                    read={(code) => {
                      assign(i, code);
                    }}
                  />
                )}
              </div>
              {u.rules.map((r, j) => (
                <div key={j} className="cat-grid tier">
                  <label>
                    {tr('Min. beli', 'Min. qty')}
                    <input
                      required
                      value={r.min}
                      onChange={(e) => {
                        rule(j, { min: e.target.value });
                      }}
                    />
                  </label>
                  <label>
                    {tr('Harga (Rp)', 'Price (Rp)')}
                    <input
                      required
                      value={r.price}
                      onChange={(e) => {
                        rule(j, { price: e.target.value });
                      }}
                    />
                  </label>
                  <label>
                    Outlet
                    <select
                      value={r.outlet ?? ''}
                      onChange={(e) => {
                        rule(j, { outlet: e.target.value || null });
                      }}
                    >
                      <option value="">{tr('Semua', 'All')}</option>
                      {active.outlets.map((o, k) => (
                        <option key={o} value={o}>
                          {active.outletNames[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {tr('Pelanggan', 'Customer')}
                    <select
                      value={r.group}
                      onChange={(e) => {
                        rule(j, { group: e.target.value as PriceRule['group'] });
                      }}
                    >
                      {groupNames.map((g) => (
                        <option key={g} value={g}>
                          {g === 'all' ? tr('Semua', 'All') : g}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {tr('Mulai', 'From')}
                    <input
                      type="date"
                      value={r.start ?? ''}
                      onChange={(e) => {
                        rule(j, { start: e.target.value || null });
                      }}
                    />
                  </label>
                  <label>
                    {tr('Sampai', 'Until')}
                    <input
                      type="date"
                      value={r.end ?? ''}
                      onChange={(e) => {
                        rule(j, { end: e.target.value || null });
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      pack(i, { rules: u.rules.filter((_, k) => k !== j) });
                    }}
                  >
                    {tr('Hapus harga', 'Remove price')}
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  pack(i, {
                    rules: [
                      ...u.rules,
                      { min: '10', price: '', outlet: null, group: 'all', start: null, end: null },
                    ],
                  });
                }}
              >
                <Plus size={16} />
                {tr('Harga grosir / khusus', 'Wholesale / special price')}
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => {
            change({ units: [...v.units, blankPack('')] });
          }}
        >
          <Plus size={16} />
          {tr('Tambah satuan', 'Add unit')}
        </button>
      </div>
      {opening && (
        <div className="cat-card">
          <h2>
            {tr('Stok awal Toko (opsional)', 'Opening store stock (optional)')} · {outletName}
          </h2>
          <div className="cat-grid">
            <label>
              {tr('Jumlah awal', 'Opening quantity')} ({byUnit(data, v.units[0]?.unit)})
              <input
                type="number"
                min="0.000001"
                step="any"
                required={!!cost}
                value={quantity}
                onChange={(e) => {
                  qty(e.target.value);
                }}
              />
            </label>
            <label>
              {tr('Harga beli per satuan dasar (Rp)', 'Cost per base unit (Rp)')}
              <input
                type="number"
                min="0"
                step="any"
                required={!!quantity}
                value={cost}
                onChange={(e) => {
                  price(e.target.value);
                }}
              />
            </label>
          </div>
        </div>
      )}
      {p.id && (
        <label>
          {tr('Alasan perubahan', 'Reason for change')}
          <input
            required
            value={reason}
            onChange={(e) => {
              why(e.target.value);
            }}
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="primary">{tr('Simpan produk', 'Save product')}</button>
    </form>
  );
}
