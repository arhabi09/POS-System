import { useEffect, useState, useRef, type ReactNode } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import { kitchenCommand, sellsFood, type KitchenView, type DiningTable } from '@pos/contracts';
import { useApp } from '../app/session';
import { Button, Card } from '../ui/kit';
import { field } from '../cash/model';
import { Section, Stats, Table, grid, muted } from '../purchasing/Shared';
import { Recipes, Batches, type Props, rp } from './Forms';
const tabs = ['Menu & Resep', 'Produksi', 'Meja', 'Analisis menu'];
export function KitchenPage() {
  const { outlet, session, tr } = useApp();
  const route = useRouterState({ select: (s) => s.location.hash });
  const active = session?.active;
  if (active && !sellsFood(active.business_type))
    return (
      <Card className="grid justify-items-center gap-3 p-10 text-center">
        <h1 className="text-lg font-bold">{tr('F&B belum aktif', 'F&B is not enabled')}</h1>
        <p className="max-w-md text-sm text-[var(--pos-text-secondary)]">
          {active.is_owner
            ? tr(
                'Usaha ini terdaftar sebagai Retail. Ubah jenis usaha ke Campuran untuk memakai menu, resep dan meja.',
                'This business is set to Retail. Change its type to Mixed to use menus, recipes and tables.',
              )
            : tr(
                'Usaha ini terdaftar sebagai Retail. Minta pemilik mengaktifkan F&B di Pengaturan.',
                'This business is set to Retail. Ask the owner to enable F&B in Settings.',
              )}
        </p>
        {active.is_owner && (
          <Link className="text-primary text-sm font-semibold" to="/pengaturan">
            {tr('Buka Pengaturan', 'Open Settings')}
          </Link>
        )}
      </Card>
    );
  return <Workspace key={outlet + route} route={route} />;
}
function Workspace({ route }: { route: string }) {
  const { session, outlet, api } = useApp();
  const [tab, go] = useState(() =>
      Math.max(
        0,
        tabs.findIndex((x) => x === route || encodeURIComponent(x) === route),
      ),
    ),
    [v, set] = useState<KitchenView>(),
    [message, show] = useState(''),
    [busy, lock] = useState(false),
    [rev, refresh] = useState(0);
  const pending = useRef<{ id: string; key: string } | null>(null);
  const url = 'fnb/' + outlet;
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const data = (await api(url)) as KitchenView;
        if (live) {
          set(data);
          show('');
        }
      } catch {
        if (live)
          show(
            navigator.onLine
              ? 'Gagal memuat data F&B.'
              : 'Offline · Hubungkan internet untuk memuat F&B.',
          );
      }
    }
    void load();
    const timer = window.setInterval(() => {
      if (tab === 2) void load();
    }, 15000);
    return () => {
      live = false;
      clearInterval(timer);
    };
    // Session creates the API function on render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, rev, tab]);
  if (!outlet || !session?.active?.permissions.includes('products.view_cost'))
    return <p>Akses F&B tidak tersedia.</p>;
  const save = (body: Record<string, unknown>) => {
    if (busy) return;
    const key = JSON.stringify(body);
    if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
    const c = kitchenCommand.safeParse({ ...body, id: pending.current.id });
    if (!c.success) {
      show('Periksa isian ' + c.error.issues.map((i) => i.path.join(' ')).join(', '));
      return;
    }
    lock(true);
    show('');
    void api(url, c.data)
      .then(() => {
        pending.current = null;
        set(undefined);
        refresh((x) => x + 1);
      })
      .catch((e: unknown) => {
        show(e instanceof Error ? e.message : 'Gagal menyimpan.');
      })
      .finally(() => {
        lock(false);
      });
  };
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm">
      <p className={muted}>F&B / {tabs[tab]}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{tabs[tab]}</h1>
        <Button
          tone="secondary"
          onClick={() => {
            set(undefined);
            refresh((x) => x + 1);
          }}
        >
          Muat ulang
        </Button>
      </div>
      <nav className="flex flex-wrap gap-2">
        {tabs.map((x, i) => (
          <Button
            key={x}
            tone={i === tab ? 'primary' : 'secondary'}
            onClick={() => {
              go(i);
            }}
          >
            {x}
          </Button>
        ))}
      </nav>
      {message && (
        <p role="alert" className="sticky top-1 z-20 rounded-lg bg-red-100 p-3 text-red-900">
          {message}
        </p>
      )}
      {!v && !message && <p>Memuat F&B…</p>}
      {v &&
        (tab === 0 ? (
          <Recipes v={v} save={save} />
        ) : tab === 1 ? (
          <Batches v={v} save={save} />
        ) : tab === 2 ? (
          <Tables v={v} save={save} />
        ) : (
          <Analysis v={v} />
        ))}
    </fieldset>
  );
}
function Tables({ v, save }: Props) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => {
      tick(Date.now());
    }, 15000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  const [edit, select] = useState<DiningTable>(),
    [area, filter] = useState(''),
    [editing, toggle] = useState(false);
  const open = v.bills.filter((x) => x.status === 'open');
  const tables = v.tables
    .filter((t) => !area || area === t.area)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const occupied = (t: DiningTable) => open.find((b) => b.table === t.number);
  const count = tables.filter((t) => occupied(t)).length;
  return (
    <>
      <Stats
        stats={[
          ['Kosong', String(tables.filter((t) => !occupied(t) && t.status === 'Kosong').length)],
          ['Terisi', String(count)],
          ['Tagihan berjalan', rp(open.reduce((s, b) => s + b.total, 0))],
          ['Menunggu bayar', String(open.filter((b) => b.parts.length > 1).length)],
        ]}
      />
      <Section title={editing ? 'Atur denah meja' : 'Status meja'}>
        <div className="flex flex-wrap gap-2">
          <Button
            tone="secondary"
            onClick={() => {
              toggle(!editing);
              select(undefined);
            }}
          >
            {editing ? 'Status meja' : 'Atur denah'}
          </Button>
          {['', ...new Set(v.tables.map((t) => t.area))].map((a) => (
            <Button
              key={a}
              tone={a === area ? 'primary' : 'secondary'}
              onClick={() => {
                filter(a);
              }}
            >
              {a || 'Semua area'}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tables.map((t, index) => {
            const b = occupied(t);
            return (
              <button
                key={t.number}
                draggable={editing}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', t.number);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = tables.find(
                    (x) => x.number === e.dataTransfer.getData('text/plain'),
                  );
                  if (from && editing) {
                    const move = { ...from, x: index % 4, y: Math.floor(index / 4), id: undefined };
                    save(move);
                  }
                }}
                className={
                  'border p-4 text-left ' +
                  (b ? 'border-primary bg-primary/10' : 'border-[var(--pos-border-default)]') +
                  (t.shape === 'Bundar' ? ' rounded-3xl' : ' rounded-xl')
                }
                onClick={() => {
                  select(t);
                  toggle(true);
                }}
              >
                <b className="block text-xl">{t.number}</b>
                <span className={muted}>
                  {t.area} · {t.seats} kursi
                </span>
                <p>{b ? (b.parts.length > 1 ? 'Tagihan dibagi' : 'Terisi') : t.status}</p>
                {b ? (
                  <>
                    <p>
                      {b.guests} tamu ·{' '}
                      {Math.max(0, Math.floor((now - Date.parse(b.opened)) / 60000))} mnt
                    </p>
                    <b>{rp(b.total)}</b>
                  </>
                ) : (
                  t.note
                )}
              </button>
            );
          })}
        </div>
        {!tables.length && <p>Belum ada meja. Pilih Atur denah untuk menambahkan meja.</p>}
      </Section>
      {editing && (
        <Section title={edit ? 'Meja ' + edit.number : 'Tambah meja'}>
          <form
            key={edit?.id ?? 'new'}
            className={grid}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              save({
                type: 'table',
                ...Object.fromEntries(f),
                seats: Number(f.get('seats')),
                x: Number(f.get('x')),
                y: Number(f.get('y')),
              });
            }}
          >
            <label>
              Nomor
              <input
                className={field}
                name="number"
                readOnly={!!edit}
                required
                defaultValue={edit?.number}
              />
            </label>
            <label>
              Area
              <input
                className={field}
                name="area"
                required
                defaultValue={edit?.area ?? (area || 'Indoor')}
              />
            </label>
            {(['seats', 'x', 'y'] as const).map((key, i) => (
              <label key={key}>
                {['Kursi', 'Kolom', 'Baris'][i]}
                <input
                  type="number"
                  className={field}
                  name={key}
                  defaultValue={
                    edit?.[key] ?? [4, tables.length % 4, Math.floor(tables.length / 4)][i]
                  }
                />
              </label>
            ))}
            <label>
              Bentuk
              <select name="shape" className={field} defaultValue={edit?.shape}>
                {['Kotak', 'Bundar', 'Sofa'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select name="status" className={field} defaultValue={edit?.status}>
                {['Kosong', 'Dipesan', 'Dibersihkan', 'Nonaktif'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Catatan / reservasi
              <input className={field} name="note" defaultValue={edit?.note} />
            </label>
            <Button>Simpan meja</Button>
            <Button
              type="button"
              tone="secondary"
              onClick={() => {
                select(undefined);
              }}
            >
              Tambah meja
            </Button>
          </form>
        </Section>
      )}
    </>
  );
}
const ratio = (x: number, y: number) =>
  y ? (x / y).toLocaleString('id-ID', { style: 'percent', maximumFractionDigits: 1 }) : '—';
function Analysis({ v }: { v: KitchenView }) {
  const [from, start] = useState(v.date.slice(0, 7) + '01'),
    [to, end] = useState(v.date),
    [sort, rank] = useState(false);
  const bills = v.bills.filter((b) => b.closed && b.closed >= from && b.closed <= to);
  const batches = v.batches.filter((b) => b.date >= from && b.date <= to);
  const rows = bills.filter((b) => b.status === 'paid').flatMap((b) => b.items);
  const waste = bills
    .filter((b) => b.status === 'cancelled')
    .flatMap((b) => b.items.filter((i) => b.wasted?.includes(i.id)));
  const costs = rows.reduce((s, x) => s + (x.cost ?? 0), 0),
    net = rows.reduce((s, x) => s + x.net, 0);
  const outputs = batches.flatMap((b) => b.outputs);
  const results = v.menu
    .map((m) => {
      const lines = rows.filter((i) => i.variant === m.variant);
      const qty = lines.reduce((s, i) => s + i.qty, 0),
        sales = lines.reduce((s, i) => s + i.net, 0),
        cost = lines.reduce((s, i) => s + (i.cost ?? 0), 0);
      return { name: m.name, qty, sales, cost, profit: sales - cost };
    })
    .filter((x) => x.qty)
    .sort((a, b) => (sort ? b.profit - a.profit : b.qty - a.qty));
  const ingredients: ReactNode[][] = [];
  for (const m of v.menu) {
    const base = rows
      .flatMap((l) => l.ingredients)
      .filter((x) => x.variant === m.variant)
      .reduce((s, i) => s + i.qty, 0);
    const lost = waste
      .flatMap((l) => l.ingredients)
      .filter((x) => x.variant === m.variant)
      .reduce((s, i) => s + i.qty, 0);
    const inputs = batches.flatMap((b) => b.inputs).filter((i) => i.variant === m.variant);
    const standard = inputs.reduce((s, i) => s + i.standard, base),
      actual = inputs.reduce((s, i) => s + i.qty, base + lost);
    if (actual || standard)
      ingredients.push([
        m.name,
        standard,
        actual,
        actual - standard,
        rp((actual - standard) * (m.cost ?? 0)),
        m.label,
      ]);
  }
  return (
    <>
      <Card className="flex flex-wrap gap-2 p-3">
        <input
          aria-label="Mulai"
          type="date"
          value={from}
          onChange={(e) => {
            start(e.target.value);
          }}
        />{' '}
        sampai{' '}
        <input
          aria-label="Akhir"
          type="date"
          value={to}
          onChange={(e) => {
            end(e.target.value);
          }}
        />
      </Card>
      <Stats
        stats={[
          ['Food cost aktual', ratio(costs, net)],
          [
            'Standar',
            ratio(
              rows.reduce((s, x) => s + (x.standard ?? 0), 0),
              net,
            ),
          ],
          [
            'Yield produksi',
            ratio(
              outputs.reduce((s, i) => s + i.qty, 0),
              outputs.reduce((s, i) => s + i.target, 0),
            ),
          ],
          [
            'Limbah dan kerugian',
            rp(
              waste.reduce((s, i) => s + (i.cost ?? 0), 0) +
                batches.reduce((s, b) => s + b.loss, 0),
            ),
          ],
        ]}
      />
      <Section title="Bahan · standar vs aktual">
        <Table
          headers={['Bahan', 'Standar', 'Aktual', 'Selisih', 'Nilai selisih', 'Satuan']}
          rows={ingredients}
        />
      </Section>
      <Section title="Profitabilitas per menu">
        <Button
          tone="secondary"
          onClick={() => {
            rank(!sort);
          }}
        >
          {sort ? 'Laba tertinggi' : 'Terlaris'}
        </Button>
        <Table
          headers={['Menu', 'Terjual', 'Penjualan bersih', 'HPP', 'Laba kotor', 'Margin']}
          rows={results.map((r) => [
            r.name,
            r.qty,
            rp(r.sales),
            rp(r.cost),
            rp(r.profit),
            ratio(r.profit, r.sales),
          ])}
        />
      </Section>
    </>
  );
}
