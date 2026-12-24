import { IncentiveSettings } from '../settings/Incentive';
import { SecuritySettings } from '../settings/Security';
import { QrisSettings } from '../settings/Qris';
import { useEffect, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { useNavigate } from '@tanstack/react-router';
import { Check, Construction, Pencil, Plus, Store, X } from 'lucide-react';
import {
  businessTypes,
  catalogSchema,
  inventorySchema,
  sellsFood,
  type BusinessType,
  type Catalog,
  type Inventory,
} from '@pos/contracts';
import { CatalogScreen } from '../catalog/catalog';
import { InventoryScreen } from '../inventory/screen';
import { Alert, Button, Card, Field, Select, Soon } from '../ui/kit';
import { NAV } from './nav';
import { toSession, useApp } from './session';
import { LangSwitch, ThemeSwitch } from './switches';
import { Team } from './team';
import { CheckoutSettings } from '../settings/Checkout';
import '../account.css';
import '../legacy.css';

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
  const { session, outlet, api, tr, busy, error, run } = useApp();
  const navigate = useNavigate();
  const active = session?.active;
  if (!active) return null;
  return (
    <Legacy<Catalog> load={async () => catalogSchema.parse(await api('catalog'))}>
      {(initial) => (
        <CatalogScreen
          outlet={outlet}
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
  return <Team />;
}

export function SettingsPage() {
  const { tr, error, notice } = useApp();
  return (
    <>
      <div className="pointer-events-none sticky top-28 z-20 lg:top-20 [&>p]:mb-4 [&>p]:shadow-[var(--pos-shadow-lg)]">
        <Alert text={error} />
        <Alert text={notice} tone="success" />
      </div>
      <PageTitle
        title={tr('Pengaturan', 'Settings')}
        sub={tr('Outlet, kasir, tampilan dan keamanan', 'Outlets, checkout, display and security')}
      />
      <div className="grid gap-5">
        <Profile />
        <Outlets />
        <CheckoutSettings />
        <QrisSettings />
        <IncentiveSettings />
        <Display />
        <SecuritySettings />
        <Sessions />
      </div>
    </>
  );
}

/** Frame "Pengaturan · Tampilan": bahasa dan tema, berlaku langsung dan tersimpan di peramban. */
function Display() {
  const { tr, prefsSaved } = useApp();
  return (
    <Card className="grid gap-4 p-5">
      <h2 className="text-lg font-bold">{tr('Tampilan', 'Display')}</h2>
      <div className="flex flex-wrap items-center gap-6">
        <div className="grid gap-2">
          <span className="text-[13px] font-semibold">{tr('Bahasa', 'Language')}</span>
          <LangSwitch />
        </div>
        <div className="grid gap-2">
          <span className="text-[13px] font-semibold">{tr('Tema', 'Theme')}</span>
          <ThemeSwitch />
        </div>
      </div>
      <p className="text-[13px] text-[var(--pos-text-muted)]">
        {prefsSaved
          ? tr(
              'Pilihan tersimpan di peramban ini dan langsung diterapkan.',
              'Saved in this browser and applied immediately.',
            )
          : tr(
              'Peramban memblokir penyimpanan; pilihan hanya berlaku di tab ini.',
              'Storage is blocked; the choice only applies to this tab.',
            )}
      </p>
    </Card>
  );
}

/** Daftar outlet dan tambah outlet (pemilik, paket di atas Starter). */
function Outlets() {
  const { tr, session, api, run, busy, enter, setNotice } = useApp();
  const active = session?.active;
  const [name, setName] = useState('');
  if (!active) return null;
  const canAdd = active.is_owner && active.outlets.length < (active.outletCapacity ?? Infinity);
  return (
    <Card className="grid gap-4 p-5">
      <h2 className="text-lg font-bold">Outlet</h2>
      <ul className="grid gap-2">
        {active.outlets.map((id, i) => (
          <OutletRow
            key={id}
            id={id}
            name={active.outletNames[i] ?? ''}
            editable={active.is_owner}
          />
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
                'Kuota outlet penuh. Ubah paket atau tambah kapasitas.',
                'Outlet limit reached. Change the plan or add capacity.',
              )
            : tr('Hanya pemilik yang dapat menambah outlet.', 'Only owners can add outlets.')}
        </p>
      )}
    </Card>
  );
}

/** Satu outlet: nama dapat diubah pemilik di tempat. */
function OutletRow({ id, name, editable }: { id: string; name: string; editable: boolean }) {
  const { tr, api, run, busy, enter, setNotice } = useApp();
  const [draft, setDraft] = useState<string>();
  if (draft !== undefined)
    return (
      <li>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              enter(toSession(await api('outlets/' + id, { name: draft.trim() })));
              setDraft(undefined);
              setNotice(tr('Nama outlet disimpan.', 'Outlet name saved.'));
            });
          }}
        >
          <div className="min-w-60 flex-1">
            <Field
              label={tr('Nama outlet', 'Outlet name')}
              height={44}
              required
              maxLength={120}
              autoFocus
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
              }}
            />
          </div>
          <Button size={44} icon={Check} busy={busy} disabled={!draft.trim()}>
            {tr('Simpan', 'Save')}
          </Button>
          <Button
            type="button"
            size={44}
            tone="ghost"
            icon={X}
            onClick={() => {
              setDraft(undefined);
            }}
          >
            {tr('Batal', 'Cancel')}
          </Button>
        </form>
      </li>
    );
  return (
    <li className="flex items-center gap-3 rounded-[var(--pos-radius-md)] bg-[var(--pos-bg-subtle)] px-3 py-2.5 text-sm">
      <Store size={16} className="text-[var(--pos-text-secondary)]" />
      <span className="flex-1 font-semibold">{name}</span>
      <span className="text-xs text-[var(--pos-text-muted)]">WIB</span>
      {editable && (
        <button
          type="button"
          aria-label={`${tr('Ubah nama', 'Rename')} ${name}`}
          className="grid size-8 place-items-center rounded-[var(--pos-radius-sm)] text-[var(--pos-text-secondary)] hover:bg-[var(--pos-bg-surface)]"
          onClick={() => {
            setDraft(name);
          }}
        >
          <Pencil size={14} />
        </button>
      )}
    </li>
  );
}

const TYPES: Record<BusinessType, [string, string]> = {
  retail: ['Retail', 'Retail'],
  fnb: ['F&B', 'F&B'],
  hybrid: ['Campuran', 'Mixed'],
};
/** Frame "Pengaturan · Profil usaha & outlet", kartu Profil usaha: nama dan jenis usaha dapat diubah pemilik. */
function Profile() {
  const { tr, session, api, run, busy, enter, setNotice } = useApp();
  const active = session?.active;
  const [name, setName] = useState<{ id: string; value: string }>();
  const [picked, setPicked] = useState<{ id: string; value: string }>();
  if (!active) return null;
  const value = name?.id === active.id ? name.value : active.name;
  const type = picked?.id === active.id ? picked.value : active.business_type;
  return (
    <Card className="grid gap-4 p-5">
      <div className="grid gap-1">
        <h2 className="text-lg font-bold">{tr('Profil usaha', 'Business profile')}</h2>
        <p className="text-[13px] text-[var(--pos-text-secondary)]">
          {tr('Muncul di struk, laporan, dan faktur', 'Shown on receipts, reports and invoices')}
        </p>
      </div>
      <form
        className="grid items-start gap-4 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            enter(
              toSession(await api('workspace/profile', { name: value.trim(), businessType: type })),
            );
            setName(undefined);
            setPicked(undefined);
            setNotice(tr('Profil usaha disimpan.', 'Business profile saved.'));
          });
        }}
      >
        <Field
          label={tr('Nama usaha', 'Business name')}
          height={44}
          required
          maxLength={120}
          disabled={!active.is_owner}
          value={value}
          onChange={(e) => {
            setName({ id: active.id, value: e.target.value });
          }}
        />
        <div className="grid content-start gap-1.5">
          <Select
            label={tr('Jenis usaha', 'Business type')}
            height={44}
            disabled={!active.is_owner}
            value={type}
            onChange={(e) => {
              setPicked({ id: active.id, value: e.target.value });
            }}
          >
            {businessTypes.map((key) => (
              <option key={key} value={key}>
                {tr(...TYPES[key])}
              </option>
            ))}
          </Select>
          <p className="text-xs text-[var(--pos-text-muted)]">
            {sellsFood(type)
              ? tr(
                  'Menu, resep dan meja tampil di dashboard dan kasir.',
                  'Menus, recipes and tables show in the dashboard and cashier app.',
                )
              : tr(
                  'Menu F&B disembunyikan. Resep, meja dan riwayat tetap tersimpan.',
                  'F&B menus are hidden. Recipes, tables and history are kept.',
                )}
          </p>
        </div>
        <Field label="NPWP" height={44} disabled placeholder={tr('Segera hadir', 'Coming soon')} />
        <Field
          label={tr('No. HP usaha', 'Business phone')}
          height={44}
          disabled
          placeholder={tr('Segera hadir', 'Coming soon')}
        />
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          {active.is_owner ? (
            <Button
              size={44}
              icon={Check}
              busy={busy}
              disabled={
                !value.trim() || (value.trim() === active.name && type === active.business_type)
              }
            >
              {tr('Simpan perubahan', 'Save changes')}
            </Button>
          ) : (
            <p className="text-[13px] text-[var(--pos-text-muted)]">
              {tr('Hanya pemilik yang dapat mengubah profil.', 'Only owners can edit the profile.')}
            </p>
          )}
          <Soon label={tr('Logo usaha · segera hadir', 'Business logo · coming soon')} />
        </div>
      </form>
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
