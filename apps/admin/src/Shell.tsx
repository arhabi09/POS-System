import { useState, type ReactNode } from 'react';
import { sections } from '@pos/contracts';
import { labels } from './labels';
import { Link } from '@tanstack/react-router';
import {
  Users,
  UserRound,
  CalendarDays,
  Receipt,
  Ticket,
  HardDrive,
  List,
  ShieldCheck,
  Network,
  TriangleAlert,
  Briefcase,
  RefreshCcw,
  History,
  ChartLine,
  Settings,
  Activity,
  LayoutGrid,
  LogOut,
  RefreshCw,
  Server,
  Store,
  TabletSmartphone,
  type LucideIcon,
} from 'lucide-react';
import { Alert, Modal, Avatar, Button, ThemeSwitch, cx } from '@pos/ui-web';
import { clock } from './format';
import { useConsole } from './session';

const NAV: { to: '/' | '/toko' | '/perangkat' | '/server'; label: string; icon: LucideIcon }[] = [
  { to: '/', label: 'Ringkasan', icon: LayoutGrid },
  { to: '/toko', label: 'Toko', icon: Store },
  { to: '/perangkat', label: 'Perangkat', icon: TabletSmartphone },
  { to: '/server', label: 'Server', icon: Server },
];
const icons = {
  users: Users,
  staff: UserRound,
  subscriptions: CalendarDays,
  billing: Receipt,
  vouchers: Ticket,
  storage: HardDrive,
  activity: List,
  security: ShieldCheck,
  requests: Network,
  errors: TriangleAlert,
  jobs: Briefcase,
  sync: RefreshCcw,
  audit: History,
  metrics: ChartLine,
  settings: Settings,
};
function MoreLinks() {
  return sections.map((section) => {
    const Icon = icons[section];
    return (
      <Link
        key={section}
        to="/ops/$section"
        params={{ section }}
        search={{}}
        activeOptions={{ includeSearch: false }}
        className="flex h-[38px] items-center gap-2.5 rounded-[var(--pos-radius-md)] px-2.5 text-sm"
        activeProps={{
          className: 'bg-[var(--pos-action-secondary)] font-bold text-[var(--pos-action-primary)]',
        }}
        inactiveProps={{ className: 'hover:bg-[var(--pos-bg-subtle)]' }}
      >
        <Icon size={18} />
        {labels[section]}
      </Link>
    );
  });
}
const brand = (
  <>
    <span className="grid size-9 shrink-0 place-items-center rounded-[var(--pos-radius-md)] bg-[var(--pos-action-primary)] text-[var(--pos-text-onPrimary)]">
      <Activity size={20} />
    </span>
    <span className="grid gap-px">
      <span className="text-[15px] font-bold">Konsol POS UMKM</span>
      <span className="text-xs text-[var(--pos-text-muted)]">Pemantauan platform</span>
    </span>
  </>
);

/** Sidebar, TopBar dan Bottom Nav memakai ukuran komponen dashboard. */
export function Shell({ children }: { children: ReactNode }) {
  const { admin, signOut, theme, setTheme } = useConsole();
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState('');
  const leave = () => {
    signOut().catch(() => {
      setError('Gagal keluar. Periksa koneksi lalu coba lagi.');
    });
  };
  const themes = (
    <ThemeSwitch
      value={theme}
      onChange={setTheme}
      label="Tema"
      names={{ light: 'Terang', dark: 'Gelap', system: 'Sistem' }}
    />
  );
  return (
    <div className="min-h-dvh lg:flex">
      <nav
        aria-label="Menu utama"
        className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)] lg:flex"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--pos-border-default)] p-4">
          {brand}
        </div>
        <div className="grid gap-0.5 overflow-y-auto px-2.5 py-3">
          {NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              activeOptions={{ exact: item.to === '/', includeSearch: false }}
              className="flex h-[38px] items-center gap-2.5 rounded-[var(--pos-radius-md)] px-2.5 text-sm"
              activeProps={{
                className:
                  'bg-[var(--pos-action-secondary)] font-bold text-[var(--pos-action-primary)]',
              }}
              inactiveProps={{ className: 'font-medium hover:bg-[var(--pos-bg-subtle)]' }}
            >
              <item.icon size={18} />
              {item.label}
            </Link>
          ))}
          <MoreLinks />
        </div>
      </nav>
      <div className="min-w-0 flex-1 pb-20 lg:pb-0">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)] px-4 lg:h-16 lg:px-6">
          <div className="flex items-center gap-2.5 max-sm:[&>span:last-child]:hidden lg:hidden">
            {brand}
          </div>
          <span className="flex-1" />
          {themes}
          <span className="hidden items-center gap-2 sm:flex">
            <Avatar name={admin?.name ?? ''} />
            <span className="text-[13px] font-semibold">{admin?.name}</span>
          </span>
          <button
            type="button"
            onClick={leave}
            aria-label="Keluar"
            title="Keluar"
            className="grid size-10 place-items-center rounded-[var(--pos-radius-md)] text-[var(--pos-text-secondary)] hover:bg-[var(--pos-bg-subtle)]"
          >
            <LogOut size={18} />
          </button>
        </header>
        <main className="mx-auto grid max-w-[1280px] gap-5 p-4 lg:p-6">
          <Alert text={error} />
          {children}
        </main>
      </div>
      <nav
        aria-label="Menu utama"
        className="fixed inset-x-0 bottom-0 z-20 flex h-[72px] overflow-x-auto border-t border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)] lg:hidden"
      >
        {NAV.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            activeOptions={{ exact: item.to === '/', includeSearch: false }}
            className="grid w-1/5 place-content-center justify-items-center gap-1 text-xs font-semibold"
            activeProps={{ className: 'text-[var(--pos-action-primary)]' }}
            inactiveProps={{ className: 'text-[var(--pos-text-secondary)]' }}
          >
            <item.icon size={22} />
            {item.label}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => {
            setMenu(true);
          }}
          className="grid w-1/5 place-content-center justify-items-center gap-1 text-xs font-semibold"
        >
          <List size={22} />
          Menu
        </button>
      </nav>
      <Modal
        open={menu}
        title="Menu platform"
        onClose={() => {
          setMenu(false);
        }}
      >
        <nav
          onClick={() => {
            setMenu(false);
          }}
        >
          <MoreLinks />
        </nav>
      </Modal>
    </div>
  );
}

/** Judul halaman, waktu data dan tombol muat ulang, lalu status memuat atau galat. */
export function Page({
  title,
  sub,
  live,
  tools,
  children,
}: {
  title: string;
  sub?: ReactNode;
  /** Pencarian dan saringan; tetap terpasang selama data dimuat. */
  tools?: ReactNode;
  live: { at: number; error: string; loading: boolean; reload: () => void; data: unknown };
  children: ReactNode;
}) {
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h1 className="text-[26px] font-bold break-words">{title}</h1>
          {sub && <div className="text-sm text-[var(--pos-text-secondary)]">{sub}</div>}
        </div>
        <div className="flex items-center gap-3">
          {live.at > 0 && (
            <span className="text-xs text-[var(--pos-text-muted)]">Data {clock(live.at)}</span>
          )}
          <Button tone="secondary" icon={RefreshCw} busy={live.loading} onClick={live.reload}>
            Muat ulang
          </Button>
        </div>
      </div>
      <Alert
        text={
          live.error && (live.at > 0 ? `${live.error} Data di bawah belum terbaru.` : live.error)
        }
      />
      {tools}
      {live.data === undefined ? !live.error && <Empty text="Memuat…" /> : children}
    </>
  );
}
export const Empty = ({ text }: { text: string }) => (
  <p className="py-10 text-center text-sm text-[var(--pos-text-secondary)]">{text}</p>
);
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid min-w-0 content-start gap-3">
      <h2 className="text-base font-bold">{title}</h2>
      {children}
    </section>
  );
}
export function Pager({
  page,
  pages,
  total,
  onPage,
}: {
  page: number;
  pages: number;
  total: number;
  onPage: (page: number) => void;
}) {
  if (pages < 2) return null;
  const go = (label: string, to: number) => (
    <Button
      tone="ghost"
      size={36}
      disabled={to < 1 || to > pages}
      onClick={() => {
        onPage(to);
      }}
    >
      {label}
    </Button>
  );
  return (
    <div className="flex items-center justify-end gap-2 text-sm">
      <span className="text-[var(--pos-text-secondary)]">
        Halaman {page} dari {pages} · {total} data
      </span>
      {go('Sebelumnya', page - 1)}
      {go('Berikutnya', page + 1)}
    </div>
  );
}
export function Chips<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | undefined;
  options: { key: T | undefined; text: string }[];
  onChange: (value: T | undefined) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.text}
          type="button"
          aria-pressed={value === option.key}
          onClick={() => {
            onChange(option.key);
          }}
          className={cx(
            'h-9 rounded-full border px-3 text-[13px] font-semibold',
            value === option.key
              ? 'border-[var(--pos-action-primary)] bg-[var(--pos-action-secondary)] text-[var(--pos-action-primary)]'
              : 'border-[var(--pos-border-strong)] bg-[var(--pos-bg-surface)]',
          )}
        >
          {option.text}
        </button>
      ))}
    </div>
  );
}
