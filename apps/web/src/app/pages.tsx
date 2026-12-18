import { useEffect, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { Link, useNavigate } from '@tanstack/react-router';
import { Construction, Plus, Store, TabletSmartphone } from 'lucide-react';
import {
  catalogSchema,
  inventorySchema,
  salesDaySchema,
  type Catalog,
  type Inventory,
  type SalesDay,
} from '@pos/contracts';
import { CatalogScreen } from '../catalog/catalog';
import { InventoryScreen } from '../inventory/screen';
import { SalesScreen } from '../sales/screen';
import { Preferences } from '../preferences';
import { Alert, Button, Card, Field } from '../ui/kit';
import { NAV } from './nav';
import { toSession, useApp } from './session';
import { Team } from './team';
import '../account.css';

/** Judul halaman dashboard: 24/700 dengan subjudul. */
export function PageTitle({
  title,
  sub,
  actions,
}: {
  title: string;
  sub?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {sub && <p className="text-sm text-[var(--pos-text-secondary)]">{sub}</p>}
      </div>
      {actions}
    </div>
  );
}

/** Halaman modul roadmap yang belum dibangun: menu tetap ada, isinya "segera hadir". */
export function ComingSoon({ menu }: { menu: string }) {
  const { tr } = useApp();
  const item = NAV.find((n) => n.key === menu);
  if (!item) return null;
  return (
    <>
      <PageTitle title={tr(...item.label)} />
      <Card className="grid justify-items-center gap-3 p-10 text-center">
        <span className="grid size-14 place-items-center rounded-[var(--pos-radius-lg)] bg-[var(--pos-bg-subtle)] text-[var(--pos-text-secondary)]">
          <Construction size={28} />
        </span>
        <h2 className="text-lg font-bold">{tr('Segera hadir', 'Coming soon')}</h2>
        <p className="max-w-md text-sm text-[var(--pos-text-secondary)]">
          {tr(
            `Fitur ${item.label[0]} dibangun pada modul ${item.module ?? '-'} roadmap. Data transaksi Anda sudah dicatat dan akan tampil di sini.`,
            `${item.label[1]} ships in roadmap module ${item.module ?? '-'}. Your transactions are already recorded and will appear here.`,
          )}
        </p>
      </Card>
    </>
  );
}

/** Pembungkus layar lama: muat data awal lalu tampilkan dengan gaya lama sampai dirombak. */
function Legacy<T>({
  load,
  children,
}: {
  load: () => Promise<T>;
  children: (data: T) => ReactNode;
}) {
  const { tr, session } = useApp();
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState('');
  useEffect(() => {
    let live = true;
    load().then(
      (d) => {
        if (live) setData(d);
      },
      (err: unknown) => {
        if (live)
          setFailed(err instanceof Error ? err.message : tr('Gagal memuat.', 'Failed to load.'));
      },
    );
    return () => {
      live = false;
    };
    // Dimuat ulang saat usaha aktif berganti.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.active?.id]);
  if (failed) return <Alert text={failed} />;
  if (data === undefined)
    return <p className="text-sm text-[var(--pos-text-secondary)]">{tr('Memuat…', 'Loading…')}</p>;
  return <div className="account legacy">{children(data)}</div>;
}

const jakarta = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

export function SalesPage() {
  const { session, outlet, api, tr, busy, error, run } = useApp();
  const navigate = useNavigate();
  const active = session?.active;
  if (!active || !outlet) return <NoOutlet />;
  const date = jakarta();
  return (
    <Legacy<SalesDay>
      key={outlet}
      load={async () => salesDaySchema.parse(await api(`sales/${outlet}?date=${date}`))}
    >
      {(initial) => (
        <SalesScreen
          key={active.id}
          active={{ ...active, outlets: [outlet, ...active.outlets.filter((o) => o !== outlet)] }}
          initial={initial}
          date={date}
          tr={tr}
          close={() => void navigate({ to: '/' })}
          busy={busy}
          error={error}
          api={api}
          run={run}
        />
      )}
    </Legacy>
  );
}

export function InventoryPage() {
  const { session, outlet, api, tr, busy, error, run } = useApp();
  const navigate = useNavigate();
  const active = session?.active;
  if (!active || !outlet) return <NoOutlet />;
  return (
    <Legacy<Inventory>
      key={outlet}
      load={async () => inventorySchema.parse(await api('inventory/' + outlet))}
    >
      {(initial) => (
        <InventoryScreen
          key={active.id}
          active={{ ...active, outlets: [outlet, ...active.outlets.filter((o) => o !== outlet)] }}
          initial={initial}
          tr={tr}
          close={() => void navigate({ to: '/' })}
          busy={busy}
          error={error}
          api={api}
          run={run}
        />
      )}
    </Legacy>
  );
}

export function CatalogPage() {
  const { session, api, tr, busy, error, run } = useApp();
  const navigate = useNavigate();
  const active = session?.active;
  if (!active) return null;
  return (
    <Legacy<Catalog> load={async () => catalogSchema.parse(await api('catalog'))}>
      {(initial) => (
        <CatalogScreen
          key={active.id}
          initial={initial}
          active={active}
          tr={tr}
          close={() => void navigate({ to: '/' })}
          busy={busy}
          error={error}
          api={api}
          run={run}
        />
      )}
    </Legacy>
  );
}

export function TeamPage() {
  const { tr } = useApp();
  return (
    <>
      <PageTitle title={tr('Staf & Akses', 'Staff & Access')} />
      <Team />
    </>
  );
}

export function SettingsPage() {
  const { tr } = useApp();
  return (
    <>
      <PageTitle
        title={tr('Pengaturan', 'Settings')}
        sub={tr('Outlet, keamanan dan tampilan', 'Outlets, security and display')}
      />
      <div className="grid gap-5">
        <Outlets />
        <Sessions />
        <div className="account legacy">
          <Preferences />
        </div>
      </div>
    </>
  );
}

/** Daftar outlet dan tambah outlet (pemilik, paket di atas Starter). */
function Outlets() {
  const { tr, session, api, run, busy, enter, setNotice } = useApp();
  const active = session?.active;
  const [name, setName] = useState('');
  if (!active) return null;
  const canAdd = active.is_owner && active.plan !== 'Starter';
  return (
    <Card className="grid gap-4 p-5">
      <h2 className="text-lg font-bold">Outlet</h2>
      <ul className="grid gap-2">
        {active.outlets.map((id, i) => (
          <li
            key={id}
            className="flex items-center gap-3 rounded-[var(--pos-radius-md)] bg-[var(--pos-bg-subtle)] px-3 py-2.5 text-sm"
          >
            <Store size={16} className="text-[var(--pos-text-secondary)]" />
            <span className="flex-1 font-semibold">{active.outletNames[i]}</span>
            <span className="text-xs text-[var(--pos-text-muted)]">WIB</span>
          </li>
        ))}
      </ul>
      {canAdd ? (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              enter(toSession(await api('outlets', { name: name.trim() })));
              setName('');
              setNotice(tr('Outlet dibuat.', 'Outlet created.'));
            });
          }}
        >
          <div className="min-w-60 flex-1">
            <Field
              label={tr('Nama outlet baru', 'New outlet name')}
              height={44}
              required
              maxLength={120}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
              }}
            />
          </div>
          <Button size={44} icon={Plus} busy={busy}>
            {tr('Tambah outlet', 'Add outlet')}
          </Button>
        </form>
      ) : (
        <p className="text-[13px] text-[var(--pos-text-muted)]">
          {active.is_owner
            ? tr(
                'Tambah outlet tersedia mulai paket Business.',
                'More outlets need the Business plan.',
              )
            : tr('Hanya pemilik yang dapat menambah outlet.', 'Only owners can add outlets.')}
        </p>
      )}
    </Card>
  );
}

const sessionList = z.array(
  z.object({ id: z.string(), current: z.boolean(), issued_at: z.string() }),
);
/** Sesi masuk aktif: cabut per sesi atau keluar dari semua perangkat. */
function Sessions() {
  const { tr, api, run, busy, signOut, prefs } = useApp();
  const [list, setList] = useState<z.infer<typeof sessionList>>();
  return (
    <Card className="grid gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{tr('Sesi aktif', 'Active sessions')}</h2>
        <Button
          tone="secondary"
          busy={busy && !list}
          onClick={() => {
            run(async () => {
              setList(sessionList.parse(await api('identity/sessions')));
            });
          }}
        >
          {list ? tr('Muat ulang', 'Reload') : tr('Lihat sesi aktif', 'View active sessions')}
        </Button>
      </div>
      {list?.map((item) => (
        <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {new Date(item.issued_at).toLocaleString(prefs.locale === 'id' ? 'id-ID' : 'en-GB')} ·{' '}
            <span className="font-mono text-xs text-[var(--pos-text-muted)]">
              {item.id.slice(0, 8)}
            </span>
          </span>
          {item.current ? (
            <span className="text-xs font-semibold text-[var(--pos-status-success)]">
              {tr('Sesi ini', 'This session')}
            </span>
          ) : (
            <Button
              tone="ghost"
              size={36}
              onClick={() => {
                run(async () => {
                  await api('identity/revoke', { id: item.id });
                  setList(list.filter((entry) => entry.id !== item.id));
                });
              }}
            >
              {tr('Cabut', 'Revoke')}
            </Button>
          )}
        </div>
      ))}
      <div>
        <Button
          tone="danger"
          busy={busy}
          onClick={() => {
            if (confirm(tr('Keluar dari semua perangkat?', 'Sign out on every device?')))
              signOut(true);
          }}
        >
          {tr('Keluar dari semua perangkat', 'Sign out everywhere')}
        </Button>
      </div>
    </Card>
  );
}

/** Perangkat & Sinkronisasi dirombak di tahap Penjualan & Perangkat; sementara arahkan ke status perangkat. */
export function DevicesPage() {
  const { tr } = useApp();
  return (
    <>
      <PageTitle title={tr('Perangkat & Sinkronisasi', 'Devices & Sync')} />
      <Card className="grid justify-items-start gap-3 p-6">
        <TabletSmartphone size={24} className="text-[var(--pos-action-primary)]" />
        <p className="text-sm text-[var(--pos-text-secondary)]">
          {tr(
            'Status perangkat, antrean tinjau dan konflik sementara ada di halaman Penjualan.',
            'Device status, the review queue and conflicts are on the Sales page for now.',
          )}
        </p>
        <Link to="/penjualan">
          <Button tone="secondary">{tr('Buka Penjualan', 'Open Sales')}</Button>
        </Link>
      </Card>
    </>
  );
}

function NoOutlet() {
  const { tr } = useApp();
  return (
    <Alert
      tone="info"
      text={tr(
        'Belum ada outlet. Buat outlet di Pengaturan.',
        'No outlet yet. Create one in Settings.',
      )}
    />
  );
}
