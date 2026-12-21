import { useEffect, useState } from 'react';
import { promotionSchema, type Catalog, type Promotion } from '@pos/contracts';
import type { App } from '../app/session';
import { Button, Card } from '../ui/kit';
import { byUnit, rupiah } from './model';
export function Promotions({
  catalog,
  outlet,
  api,
}: {
  catalog: Catalog;
  outlet: string;
  api: App['api'];
}) {
  const path = 'sales/' + outlet + '/promotions';
  const [rules, set] = useState<Promotion[]>();
  const [error, fail] = useState('');
  const [busy, lock] = useState(false);
  const [selected, pick] = useState('');
  const options = catalog.products.flatMap((p) =>
    p.variants.flatMap(({ id, units, sku }) =>
      id
        ? units.map((u) => ({
            id: id + '-' + u.unit,
            variant: id,
            unit: u.unit,
            name: p.name + ' · ' + sku + ' · ' + byUnit(catalog, u.unit),
            price: Number(u.price),
          }))
        : [],
    ),
  );
  const current = options.find((o) => o.id === selected) ?? options[0];
  const rule = rules?.find((r) => r.variant === current?.variant && r.unit === current.unit);
  useEffect(() => {
    let live = true;
    void api(path)
      .then((data) => {
        if (live) set(promotionSchema.array().parse(data));
      })
      .catch(() => {
        if (live)
          fail(
            navigator.onLine
              ? 'Gagal memuat promo.'
              : 'Offline. Hubungkan perangkat untuk mengatur promo.',
          );
      });
    return () => {
      live = false;
    };
    // Session refresh recreates the API function.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  async function save(f: FormData) {
    if (!current) return;
    lock(true);
    fail('');
    try {
      const result = await api(path, {
        variant: current.variant,
        unit: current.unit,
        buy: f.get('buy'),
        free: f.get('free'),
        start: f.get('start'),
        end: f.get('end'),
        enabled: f.has('enabled'),
        allowOrderDiscount: f.has('allowOrderDiscount'),
        allowLineDiscount: f.has('allowLineDiscount'),
      });
      set(promotionSchema.array().parse(result));
    } catch {
      fail('Promo belum disimpan. Periksa jadwal dan jumlah produk.');
    } finally {
      lock(false);
    }
  }
  return (
    <section className="space-y-4 promo-editor">
      <h2 className="text-xl font-bold">Promosi</h2>
      {error && <p role="alert">{error}</p>}
      {!rules && !error && <p>Memuat promosi…</p>}
      {rules && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="space-y-3 p-5">
            <h3 className="font-semibold">Promo per varian dan satuan</h3>
            {!rules.length && <p>Belum ada promosi.</p>}
            {rules.map((r) => (
              <button
                key={r.id}
                className="grid w-full gap-1 border-b border-[var(--pos-border-default)] py-3 text-left"
                onClick={() => {
                  pick(r.variant + '-' + r.unit);
                }}
              >
                <strong>
                  Beli {r.buy} gratis {r.free} ·{' '}
                  {options.find((o) => o.variant === r.variant && o.unit === r.unit)?.name ??
                    'Produk tidak aktif'}
                </strong>
                <span>{r.enabled ? r.start + ' – ' + r.end : 'Nonaktif'}</span>
              </button>
            ))}
          </Card>
          <Card className="p-5">
            {current ? (
              <form
                key={rule?.id ?? current.id}
                className="grid gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save(new FormData(e.currentTarget));
                }}
              >
                <h3 className="font-semibold">
                  {rule ? 'Ubah promosi' : 'Tambah promosi'} · Beli X gratis Y
                </h3>
                <select
                  value={current.id}
                  aria-label="Produk dan satuan"
                  onChange={(e) => {
                    pick(e.target.value);
                  }}
                >
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-3">
                  {(['buy', 'free'] as const).map((k) => (
                    <label key={k}>
                      {k === 'buy' ? 'Beli' : 'Gratis'}
                      <input
                        required
                        name={k}
                        type="number"
                        min="1"
                        max="99999"
                        defaultValue={rule?.[k] ?? (k === 'buy' ? 2 : 1)}
                      />
                    </label>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {(['start', 'end'] as const).map((k) => (
                    <label key={k}>
                      {k === 'start' ? 'Mulai' : 'Berakhir'}
                      <input required type="date" name={k} defaultValue={rule?.[k]} />
                    </label>
                  ))}
                </div>
                <label>
                  <input
                    type="checkbox"
                    name="allowLineDiscount"
                    defaultChecked={rule?.allowLineDiscount}
                  />{' '}
                  Bisa digabung dengan diskon produk
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="allowOrderDiscount"
                    defaultChecked={rule?.allowOrderDiscount}
                  />{' '}
                  Bisa digabung dengan diskon transaksi
                </label>
                <label>
                  <input type="checkbox" name="enabled" defaultChecked={rule?.enabled ?? true} />{' '}
                  Aktifkan promo
                </label>
                {rule && (
                  <p>
                    Contoh di kasir · {Number(rule.buy) + Number(rule.free)} unit seharga{' '}
                    {rupiah(String(Math.round(current.price * Number(rule.buy))))} sebelum pajak dan
                    diskon lain.
                  </p>
                )}
                <Button busy={busy}>Simpan promosi</Button>
              </form>
            ) : (
              <p>Tambahkan produk terlebih dahulu.</p>
            )}
          </Card>
        </div>
      )}
    </section>
  );
}
