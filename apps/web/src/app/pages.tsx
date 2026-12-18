import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Construction, TabletSmartphone } from 'lucide-react';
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
import { Alert, Button, Card } from '../ui/kit';
import { NAV } from './nav';
import { useApp } from './session';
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
        sub={tr('Tampilan dan bahasa', 'Display and language')}
      />
      <div className="account legacy">
        <Preferences />
      </div>
    </>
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
