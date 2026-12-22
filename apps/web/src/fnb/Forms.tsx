import { useState } from 'react';
import type { KitchenView, MenuItem } from '@pos/contracts';
import { Button } from '../ui/kit';
import { field } from '../cash/model';
import { Section, Table, Stats, grid, muted } from '../purchasing/Shared';
export type Props = { v: KitchenView; save: (body: Record<string, unknown>) => void };
export const rp = (n: number) => 'Rp' + n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
const name = (menu: MenuItem[], id: string) => menu.find((m) => m.variant === id)?.name ?? id;
const text = (f: FormData, k: string) => {
  const x = f.get(k);
  return typeof x === 'string' ? x : '';
};
function Product({
  menu,
  k,
  initial,
  optional = false,
}: {
  menu: MenuItem[];
  k: string;
  initial?: string | undefined;
  optional?: boolean;
}) {
  return (
    <select
      aria-label={k}
      className={field + ' min-w-36'}
      required={!optional}
      name={k}
      defaultValue={initial}
    >
      <option value="">Pilih varian</option>
      {menu.map((m) => (
        <option key={m.variant} value={m.variant}>
          {m.sku} · {m.name} ({m.label})
        </option>
      ))}
    </select>
  );
}
function Num({ k, value = 0, min = 0 }: { k: string; value?: number; min?: number }) {
  return (
    <input
      aria-label={k}
      name={k}
      className={field + ' min-w-24'}
      type="number"
      step="any"
      min={min}
      defaultValue={value}
      required
    />
  );
}
const range = (n: number) => Array.from({ length: n }, (_, i) => String(i));
function Count({ count, set, label }: { count: number; set: (n: number) => void; label: string }) {
  return (
    <div className="flex gap-2">
      <Button
        type="button"
        tone="secondary"
        onClick={() => {
          set(count + 1);
        }}
      >
        + {label}
      </Button>
      <Button
        type="button"
        tone="secondary"
        disabled={count <= (label === 'Modifier' ? 0 : 1)}
        onClick={() => {
          set(count - 1);
        }}
      >
        −
      </Button>
    </div>
  );
}
export function Recipes({ v, save }: Props) {
  const [variant, choose] = useState(v.recipes[0]?.variant ?? v.menu[0]?.variant ?? '');
  const versions = v.recipes.filter((r) => r.variant === variant);
  const [version, pick] = useState('');
  const r =
    versions.find((r) => r.id === version) ??
    versions.find((r) => r.effective <= v.date) ??
    versions[0];
  const m = v.menu.find((p) => p.variant === variant);
  const [count, set] = useState(r?.materials.length ?? 1),
    [options, change] = useState(r?.options.length ?? 0);
  const unitCost = (p: MenuItem | undefined) => p?.estimated ?? p?.cost ?? 0;
  const cost =
    r?.materials.reduce(
      (s, i) => s + i.qty * unitCost(v.menu.find((p) => p.variant === i.variant)),
      0,
    ) ?? 0;
  function reset(key: string, id = '') {
    choose(key);
    pick(id);
    const list = v.recipes.filter((r) => r.variant === key);
    const base =
      list.find((x) => x.id === id) ?? list.find((x) => x.effective <= v.date) ?? list[0];
    set(base?.materials.length ?? 1);
    change(base?.options.length ?? 0);
  }
  return (
    <>
      <Section title="Menu & resep">
        <select
          className={field}
          aria-label="Menu"
          value={variant}
          onChange={(e) => {
            reset(e.target.value);
          }}
        >
          {v.menu.map((p) => (
            <option key={p.variant} value={p.variant}>
              {p.sku} · {p.name}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-2">
          {versions.map((x, i) => (
            <Button
              key={x.id}
              tone={r === x ? 'primary' : 'secondary'}
              onClick={() => {
                reset(variant, x.id);
              }}
            >
              v{versions.length - i} · {x.effective}
              {x.effective > v.date ? ' · terjadwal' : ''}
            </Button>
          ))}
        </div>
        {m && (
          <Stats
            stats={[
              ['Harga jual', rp(m.price)],
              ['HPP resep per porsi', rp(cost)],
              ['Laba kotor', rp(m.price - cost)],
              [
                'Kapasitas saat ini',
                String(m.capacity ?? m.available) + (m.limiting ? ' · ' + m.limiting : ''),
              ],
            ]}
          />
        )}
        <Table
          headers={[
            'Bahan per porsi',
            'Qty',
            'Satuan dasar',
            'Konversi pembelian',
            'Biaya / satuan',
            'Biaya / porsi',
            'Stok Toko',
          ]}
          rows={(r?.materials ?? []).map((i) => {
            const p = v.menu.find((x) => x.variant === i.variant);
            return [
              p?.name,
              i.qty,
              p?.label,
              p?.units.map((u) => u.name + ' × ' + String(u.factor)).join(', '),
              rp(unitCost(p)),
              rp(i.qty * unitCost(p)),
              p?.capacity ?? p?.available,
            ];
          })}
        />
      </Section>
      <form
        key={r?.id ?? variant}
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          save({
            type: 'recipe',
            variant,
            effective: f.get('effective'),
            station: f.get('station'),
            mode: f.get('mode'),
            materials: range(count).map((i) => ({
              variant: f.get('b' + i),
              qty: Number(f.get('q' + i)),
            })),
            options: range(options).map((i) => ({
              group: f.get('g' + i),
              name: f.get('n' + i),
              required: f.has('r' + i),
              max: Number(f.get('m' + i)),
              price: Number(f.get('p' + i)),
              changes: ['a', 'z'].flatMap((k) =>
                f.get(k + i) ? [{ variant: f.get(k + i), qty: Number(f.get(k + 'q' + i)) }] : [],
              ),
            })),
          });
        }}
      >
        <Section title="Versi & tanggal berlaku">
          <div className={grid}>
            <label>
              Berlaku mulai
              <input
                className={field}
                name="effective"
                required
                type="date"
                defaultValue={v.date}
              />
            </label>
            <label>
              Jenis
              <select className={field} name="mode" defaultValue={r?.mode}>
                <option value="fresh">Racikan</option>
                <option value="bundle">Paket</option>
                <option value="batch">Produksi / setengah jadi</option>
              </select>
            </label>
            <label>
              Stasiun
              <input
                className={field}
                name="station"
                defaultValue={r?.station ?? 'Dapur'}
                required
              />
            </label>
          </div>
          <p className={muted}>
            Masukkan takaran per porsi dalam satuan dasar. Versi lama tetap tersimpan.
          </p>
          {range(count).map((i) => (
            <div className="grid gap-2 sm:grid-cols-[2fr_1fr]" key={i}>
              <Product menu={v.menu} k={'b' + i} initial={r?.materials[Number(i)]?.variant} />
              <Num k={'q' + i} value={r?.materials[Number(i)]?.qty ?? 1} min={0.000001} />
            </div>
          ))}
          <Count count={count} set={set} label="Bahan" />
        </Section>
        <Section title="Modifier">
          {range(options).map((i) => {
            const o = r?.options[Number(i)];
            return (
              <div key={i} className={grid + ' border-b border-[var(--pos-border-default)] pb-3'}>
                <label>
                  Grup
                  <input className={field} name={'g' + i} defaultValue={o?.group} required />
                </label>
                <label>
                  Pilihan
                  <input className={field} name={'n' + i} defaultValue={o?.name} required />
                </label>
                <label>
                  Harga tambahan
                  <Num k={'p' + i} value={o?.price ?? 0} />
                </label>
                <label>
                  Maksimum grup
                  <Num k={'m' + i} min={1} value={o?.max ?? 1} />
                </label>
                <label>
                  <input type="checkbox" name={'r' + i} defaultChecked={o?.required} /> Wajib pilih
                </label>
                <span />
                {['a', 'z'].map((k, n) => (
                  <label key={k}>
                    Bahan {n + 1} · perubahan ±
                    <Product menu={v.menu} k={k + i} optional initial={o?.changes[n]?.variant} />
                    <Num k={k + 'q' + i} min={-1e8} value={o?.changes[n]?.qty ?? 0} />
                  </label>
                ))}
              </div>
            );
          })}
          <Count count={options} set={change} label="Modifier" />
          <Button disabled={!m}>Simpan versi baru</Button>
        </Section>
      </form>
    </>
  );
}

export function Batches({ v, save }: Props) {
  const menu = v.menu.filter((m) => m.tracked);
  const [size, inputs] = useState(1),
    [n, outputs] = useState(1),
    [id, select] = useState(''),
    [target, plan] = useState(100);
  const recipes = v.recipes.filter((x) => x.mode === 'batch' && x.effective <= v.date);
  const recipe = recipes.find((x) => x.id === id);
  return (
    <>
      <form
        className="space-y-4"
        key={id}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          save({
            type: 'batch',
            recipe: id || undefined,
            date: f.get('date'),
            name: f.get('name'),
            note: f.get('note'),
            location: f.get('location'),
            method: f.get('method'),
            weight: Number(f.get('weight')),
            waste: Number(f.get('waste')),
            overhead: Number(f.get('overhead')),
            loss: Number(f.get('loss')),
            inputs: range(size).map((i) => ({
              variant: text(f, 'b' + i),
              standard: Number(f.get('s' + i)),
              qty: Number(f.get('a' + i)),
            })),
            outputs: range(n).map((i) => ({
              variant: text(f, 'o' + i),
              target: Number(f.get('t' + i)),
              qty: Number(f.get('q' + i)),
              weight: Number(f.get('w' + i)),
              share: Number(f.get('p' + i)),
            })),
          });
        }}
      >
        <Section title={n > 1 ? 'Produksi multi-hasil' : 'Order produksi'}>
          <div className={grid}>
            <label>
              Resep
              <select
                className={field}
                value={id}
                onChange={(e) => {
                  const val = e.target.value;
                  select(val);
                  inputs(recipes.find((x) => x.id === val)?.materials.length ?? 1);
                  outputs(1);
                }}
              >
                <option value="">Manual</option>
                {recipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {name(menu, r.variant)} · {r.effective}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Target utama
              <input
                className={field}
                type="number"
                min="1"
                value={target}
                onChange={(e) => {
                  plan(Number(e.target.value));
                }}
              />
            </label>
            <label>
              Nama produksi
              <input
                name="name"
                className={field}
                defaultValue={recipe ? name(menu, recipe.variant) : ''}
                required
              />
            </label>
            <label>
              Tanggal
              <input
                name="date"
                className={field}
                type="date"
                max={v.date}
                defaultValue={v.date}
                required
              />
            </label>
            <label>
              Sumber bahan
              <select name="location" className={field}>
                <option value="warehouse">Gudang</option>
                <option value="store">Toko</option>
              </select>
            </label>
          </div>
          <h3>Bahan yang dipakai</h3>
          <div key={String(target)}>
            <Table
              headers={['Bahan', 'Standar', 'Aktual']}
              rows={range(size).map((i) => {
                const x = recipe?.materials[Number(i)],
                  q = x ? Math.round(x.qty * target * 1e6) / 1e6 : 1;
                return [
                  <Product menu={menu} k={'b' + i} initial={x?.variant} />,
                  <Num k={'s' + i} value={q} />,
                  <Num k={'a' + i} value={q} />,
                ];
              })}
            />
          </div>
          <Count count={size} set={inputs} label="Bahan" />
        </Section>
        <Section title="Hasil & alokasi nilai">
          <label>
            Metode alokasi
            <select name="method" className={field}>
              <option value="weight">Berat</option>
              <option value="price">Harga jual relatif</option>
              <option value="manual">Persentase manual</option>
            </select>
          </label>
          <div key={String(target)}>
            <Table
              headers={['Hasil ke Toko', 'Target', 'Hasil baik', 'Berat (g)', 'Harga / %']}
              rows={range(n).map((i) => [
                <Product
                  menu={menu}
                  k={'o' + i}
                  initial={i === '0' ? recipe?.variant : undefined}
                />,
                <Num k={'t' + i} value={i === '0' ? target : 1} />,
                <Num k={'q' + i} value={i === '0' ? target : 1} />,
                <Num k={'w' + i} />,
                <Num k={'p' + i} />,
              ])}
            />
          </div>
          <Count count={n} set={outputs} label="Hasil" />
          <div className={grid}>
            <label>
              Berat masuk (g)
              <Num k="weight" />
            </label>
            <label>
              Susut (g)
              <Num k="waste" />
            </label>
            <label>
              Overhead (Rp)
              <Num k="overhead" />
            </label>
            <label>
              Kerugian abnormal (Rp)
              <Num k="loss" />
            </label>
            <label>
              Catatan / alasan
              <input name="note" className={field} />
            </label>
          </div>
          <p className={muted}>
            Periksa jumlah aktual. Konfirmasi akan mengurangi bahan dan menambah stok hasil di Toko.
          </p>
          <Button>Selesaikan produksi</Button>
        </Section>
      </form>
      <Section title="Rekonsiliasi produksi">
        <Table
          headers={[
            'Tanggal',
            'Produksi',
            'Hasil',
            'Target',
            'Aktual',
            'Yield',
            'Alokasi',
            'HPP / unit',
            'Kerugian batch',
          ]}
          rows={v.batches.flatMap((b) =>
            b.outputs.map((o, i) => [
              b.date,
              b.name,
              name(menu, o.variant),
              o.target,
              o.qty,
              ((o.qty * 100) / o.target).toFixed(1) + '%',
              rp(b.values[i] ?? 0),
              o.qty ? rp((b.values[i] ?? 0) / o.qty) : '—',
              rp(b.loss),
            ]),
          )}
        />
      </Section>
    </>
  );
}
