import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';
import {
  Bell,
  Calendar,
  ChevronDown,
  ChevronsUpDown,
  LayoutGrid,
  LogOut,
  MailOpen,
  PanelLeftClose,
  PanelLeftOpen,
  Repeat,
  Store,
  X,
} from 'lucide-react';
import { Avatar, BizLogo, cx } from '../ui/kit';
import { BOTTOM, current, visible, type NavItem } from './nav';
import { useApp } from './session';
import { LangSwitch, ThemeSwitch } from './switches';

const COLLAPSE_KEY = 'pos.sidebar.collapsed';
function subscribeOnline(listener: () => void) {
  addEventListener('online', listener);
  addEventListener('offline', listener);
  return () => {
    removeEventListener('online', listener);
    removeEventListener('offline', listener);
  };
}

/** Komponen LiveIndicator: titik hijau "Langsung" saat online, abu-abu "Offline" saat terputus. */
export function Live() {
  const { tr } = useApp();
  const on = useSyncExternalStore(subscribeOnline, () => navigator.onLine);
  return (
    <span
      role="status"
      className={cx(
        'inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-semibold',
        on
          ? 'bg-[var(--pos-status-success-soft)] text-[var(--pos-status-success)]'
          : 'bg-[var(--pos-status-offline-soft)] text-[var(--pos-status-offline)]',
      )}
    >
      <span className="relative grid size-3 place-items-center">
        <span className="absolute inset-0 rounded-full bg-current opacity-30" />
        <span className="size-1.5 rounded-full bg-current" />
      </span>
      {on ? tr('Langsung', 'Live') : 'Offline'}
    </span>
  );
}

const today = (locale: 'id' | 'en') =>
  new Date().toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-GB', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

function NavLink({
  item,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  const { tr } = useApp();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const on = current(path) === item.key;
  const label = tr(...item.label);
  if (collapsed)
    return (
      <Link
        to={item.path}
        title={label}
        aria-label={label}
        aria-current={on ? 'page' : undefined}
        onClick={onNavigate}
        className={cx(
          'grid h-11 w-12 place-items-center rounded-[var(--pos-radius-md)]',
          on
            ? 'bg-[var(--pos-action-secondary)] text-[var(--pos-action-primary)]'
            : 'text-[var(--pos-text-secondary)] hover:bg-[var(--pos-bg-subtle)]',
        )}
      >
        <item.icon size={20} />
      </Link>
    );
  return (
    <>
      <Link
        to={item.path}
        aria-current={on ? 'page' : undefined}
        onClick={onNavigate}
        className={cx(
          'flex h-[38px] items-center gap-2.5 rounded-[var(--pos-radius-md)] px-2.5 text-sm',
          on
            ? 'bg-[var(--pos-action-secondary)] font-bold text-[var(--pos-action-primary)]'
            : 'font-medium text-[var(--pos-text-primary)] hover:bg-[var(--pos-bg-subtle)]',
        )}
      >
        <item.icon
          size={18}
          className={on ? 'text-[var(--pos-action-primary)]' : 'text-[var(--pos-text-secondary)]'}
        />
        <span className="flex-1 truncate">{label}</span>
        {item.children && <ChevronDown size={14} className="text-[var(--pos-text-muted)]" />}
      </Link>
      {item.children?.map((child) => (
        <Link
          key={child[0]}
          hash={child[0]}
          to={item.path}
          onClick={onNavigate}
          className="flex h-8 items-center rounded-[var(--pos-radius-md)] pr-2.5 pl-10 text-[13px] font-medium text-[var(--pos-text-secondary)] hover:bg-[var(--pos-bg-subtle)]"
        >
          {tr(...child)}
        </Link>
      ))}
    </>
  );
}

/** Komponen "Sidebar" (256 px) dan "Sidebar Collapsed" (72 px). */
function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { session, tr } = useApp();
  const active = session?.active;
  const items = visible(active);
  if (collapsed)
    return (
      <nav
        aria-label={tr('Menu utama', 'Main menu')}
        className="sticky top-0 hidden h-dvh w-[72px] shrink-0 flex-col items-center gap-1.5 overflow-y-auto border-r border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)] py-4 lg:flex"
      >
        <Link to="/pilih-usaha" title={active?.name}>
          <BizLogo name={active?.name ?? 'POS'} size={40} />
        </Link>
        <span className="h-2.5" />
        {items.map((item) => (
          <NavLink key={item.key} item={item} collapsed />
        ))}
        <span className="flex-1" />
        <button
          type="button"
          onClick={onToggle}
          aria-label={tr('Lebarkan menu', 'Expand menu')}
          className="grid h-11 w-12 place-items-center rounded-[var(--pos-radius-md)] text-[var(--pos-text-secondary)] hover:bg-[var(--pos-bg-subtle)]"
        >
          <PanelLeftOpen size={18} />
        </button>
      </nav>
    );
  return (
    <nav
      aria-label={tr('Menu utama', 'Main menu')}
      className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)] lg:flex"
    >
      <Link
        to="/pilih-usaha"
        className="flex items-center gap-2.5 border-b border-[var(--pos-border-default)] p-4 hover:bg-[var(--pos-bg-subtle)]"
      >
        <BizLogo name={active?.name ?? 'POS'} />
        <span className="grid min-w-0 flex-1 gap-px">
          <span className="truncate text-[15px] font-bold">{active?.name}</span>
          <span className="truncate text-xs text-[var(--pos-text-muted)]">
            {active
              ? `${active.business_type.toUpperCase()} · ${tr('Paket', 'Plan')} ${active.plan}`
              : ''}
          </span>
        </span>
        <ChevronsUpDown size={16} className="text-[var(--pos-text-muted)]" />
      </Link>
      <div className="grid flex-1 content-start gap-0.5 overflow-y-auto px-2.5 py-3">
        {items.map((item) => (
          <NavLink key={item.key} item={item} />
        ))}
      </div>
      <button
        type="button"
        onClick={onToggle}
        className="flex items-center gap-2 border-t border-[var(--pos-border-default)] px-4 py-3 text-[13px] font-medium text-[var(--pos-text-secondary)] hover:bg-[var(--pos-bg-subtle)]"
      >
        <PanelLeftClose size={18} />
        {tr('Ciutkan menu', 'Collapse menu')}
      </button>
    </nav>
  );
}

function OutletSelect({ compact }: { compact?: boolean }) {
  const { session, outlet, setOutlet, tr } = useApp();
  const active = session?.active;
  if (!active?.outlets.length) return null;
  return (
    <label
      className={cx(
        'relative flex items-center gap-2 rounded-[var(--pos-radius-md)]',
        compact
          ? 'text-xs font-medium text-[var(--pos-text-muted)]'
          : 'h-10 border border-[var(--pos-border-strong)] px-3 text-sm font-semibold',
      )}
    >
      {!compact && <Store size={16} className="text-[var(--pos-text-secondary)]" />}
      <span className="sr-only">Outlet</span>
      <select
        value={outlet}
        onChange={(e) => {
          setOutlet(e.target.value);
        }}
        className="cursor-pointer appearance-none bg-transparent pr-5 outline-none"
      >
        {active.outlets.map((id, i) => (
          <option key={id} value={id}>
            {active.outletNames[i]} · WIB
          </option>
        ))}
      </select>
      <ChevronDown
        size={compact ? 12 : 14}
        className="pointer-events-none absolute right-2 text-[var(--pos-text-muted)]"
      />
      <span className="sr-only">{tr('Pilih outlet', 'Choose outlet')}</span>
    </label>
  );
}

/** Menu pengguna di TopBar: ganti usaha, terima undangan, keluar. */
function UserMenu({ compact }: { compact?: boolean }) {
  const { session, tr, signOut, busy } = useApp();
  const [open, setOpen] = useState(false);
  const name = session?.profile.full_name ?? '';
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    addEventListener('keydown', close);
    return () => {
      removeEventListener('keydown', close);
    };
  }, [open]);
  const item =
    'flex w-full items-center gap-2.5 rounded-[var(--pos-radius-sm)] px-3 py-2 text-left text-sm font-medium hover:bg-[var(--pos-bg-subtle)]';
  return (
    <div className="relative">
      <button
        type="button"
        aria-controls="user-menu"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
        className={cx(
          'flex items-center gap-2 rounded-full',
          !compact && 'border border-[var(--pos-border-default)] py-1 pr-2 pl-1',
        )}
      >
        <Avatar name={name} />
        {!compact && (
          <>
            <span className="text-[13px] font-semibold">{name.split(/\s+/)[0]}</span>
            <ChevronDown size={14} className="text-[var(--pos-text-muted)]" />
          </>
        )}
      </button>
      {open && (
        <>
          <button
            type="button"
            aria-label={tr('Tutup menu', 'Close menu')}
            tabIndex={-1}
            className="fixed inset-0 z-30 cursor-default"
            onClick={() => {
              setOpen(false);
            }}
          />
          <div
            id="user-menu"
            className="absolute right-0 z-40 mt-2 grid w-64 gap-0.5 rounded-[var(--pos-radius-lg)] border border-[var(--pos-border-default)] bg-[var(--pos-bg-elevated)] p-1.5 shadow-[var(--pos-shadow-md)]"
          >
            <div className="px-3 py-2">
              <p className="text-sm font-semibold text-[var(--pos-text-primary)]">{name}</p>
              <p className="truncate text-xs text-[var(--pos-text-muted)]">
                {session?.profile.email}
              </p>
            </div>
            <Link
              to="/pilih-usaha"
              className={item}
              onClick={() => {
                setOpen(false);
              }}
            >
              <Repeat size={16} />
              {tr('Ganti usaha', 'Switch business')}
            </Link>
            <Link
              to="/undangan"
              className={item}
              onClick={() => {
                setOpen(false);
              }}
            >
              <MailOpen size={16} />
              {tr('Terima undangan', 'Accept invitation')}
            </Link>
            <button
              type="button"
              disabled={busy}
              className={item}
              onClick={() => {
                signOut();
              }}
            >
              <LogOut size={16} />
              {tr('Keluar', 'Sign out')}
            </button>
            <button
              type="button"
              disabled={busy}
              className={cx(item, 'text-[var(--pos-status-danger)]')}
              onClick={() => {
                if (confirm(tr('Keluar dari semua perangkat?', 'Sign out on every device?')))
                  signOut(true);
              }}
            >
              <LogOut size={16} />
              {tr('Keluar dari semua perangkat', 'Sign out everywhere')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function BellButton({ size = 40 }: { size?: number }) {
  const { tr } = useApp();
  return (
    <Link
      to="/laporan"
      hash="alerts"

      title={tr('Pusat notifikasi', 'Notification center')}
      aria-label={tr('Notifikasi', 'Notifications')}
      style={{ width: size, height: size }}
      className="grid place-items-center rounded-[var(--pos-radius-md)] text-[var(--pos-text-primary)] opacity-60"
    >
      <Bell size={size > 40 ? 22 : 20} />
    </Link>
  );
}

/** Komponen "TopBar" desktop (64 px). */
function TopBar() {
  const { tr, prefs } = useApp();
  return (
    <header className="sticky top-0 z-20 hidden h-16 items-center gap-3 border-b border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)] px-6 lg:flex">
      <OutletSelect />
      <span className="flex h-10 items-center gap-2 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-strong)] px-3 text-sm font-semibold">
        <Calendar size={16} className="text-[var(--pos-text-secondary)]" />
        {tr('Hari ini', 'Today')} · {today(prefs.locale)}
      </span>
      <Live />
      <span className="flex-1" />
      <LangSwitch />
      <ThemeSwitch />
      <BellButton />
      <UserMenu />
    </header>
  );
}

/** Komponen "Mobile TopBar" (56 px + baris filter). */
function MobileTopBar() {
  const { session, tr } = useApp();
  const active = session?.active;
  return (
    <header className="sticky top-0 z-20 border-b border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)] lg:hidden">
      <div className="flex h-14 items-center gap-2.5 px-4">
        <Link to="/pilih-usaha" aria-label={tr('Ganti usaha', 'Switch business')}>
          <BizLogo name={active?.name ?? 'POS'} size={32} />
        </Link>
        <div className="grid min-w-0 flex-1">
          <span className="truncate text-[15px] font-bold">{active?.name}</span>
          <OutletSelect compact />
        </div>
        <BellButton size={44} />
        <UserMenu compact />
      </div>
      <div className="flex items-center gap-2 px-4 pb-3">
        <span className="flex h-9 items-center gap-1.5 rounded-full border border-[var(--pos-border-strong)] px-3 text-[13px] font-semibold">
          <Calendar size={14} className="text-[var(--pos-text-secondary)]" />
          {tr('Hari ini', 'Today')}
        </span>
        <span className="flex-1" />
        <Live />
      </div>
    </header>
  );
}

/** Komponen "Bottom Nav" (72 px) dengan sheet "Lainnya" untuk menu sisanya. */
function BottomNav() {
  const { session, tr } = useApp();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [more, setMore] = useState(false);
  const items = visible(session?.active);
  useEffect(() => {
    if (!more) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMore(false);
    };
    addEventListener('keydown', close);
    return () => {
      removeEventListener('keydown', close);
    };
  }, [more]);
  const main = BOTTOM.map((k) => items.find((n) => n.key === k)).filter((n): n is NavItem => !!n);
  const rest = items.filter((n) => !BOTTOM.includes(n.key));
  const on = current(path);
  const cell = (key: string, label: string, Icon: NavItem['icon'], active: boolean) => (
    <>
      <span
        className={cx(
          'grid h-7 w-14 place-items-center rounded-full',
          active
            ? 'bg-[var(--pos-action-secondary)] text-[var(--pos-action-primary)]'
            : 'text-[var(--pos-text-secondary)]',
        )}
      >
        <Icon size={20} />
      </span>
      <span
        className={cx(
          'text-[11px]',
          active
            ? 'font-bold text-[var(--pos-action-primary)]'
            : 'font-medium text-[var(--pos-text-secondary)]',
        )}
      >
        {label}
      </span>
    </>
  );
  return (
    <>
      <nav
        aria-label={tr('Menu utama', 'Main menu')}
        className="fixed inset-x-0 bottom-0 z-20 flex h-[72px] border-t border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)] px-2 pt-1.5 pb-2.5 lg:hidden"
      >
        {main.map((n) => (
          <Link
            key={n.key}
            to={n.path}
            aria-current={on === n.key ? 'page' : undefined}
            className="flex flex-1 flex-col items-center justify-center gap-1"
          >
            {cell(n.key, tr(...n.label), n.icon, on === n.key)}
          </Link>
        ))}
        <button
          type="button"
          aria-expanded={more}
          onClick={() => {
            setMore(true);
          }}
          className="flex flex-1 flex-col items-center justify-center gap-1"
        >
          {cell('lainnya', tr('Lainnya', 'More'), LayoutGrid, !main.some((n) => n.key === on))}
        </button>
      </nav>
      {more && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={tr('Menu lainnya', 'More menu')}
        >
          <button
            type="button"
            aria-label={tr('Tutup', 'Close')}
            tabIndex={-1}
            className="absolute inset-0 bg-[#0E112080]"
            onClick={() => {
              setMore(false);
            }}
          />
          <div className="absolute inset-x-0 bottom-0 grid max-h-[80dvh] gap-1 overflow-y-auto rounded-t-[20px] bg-[var(--pos-bg-elevated)] p-4 pb-8">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-lg font-bold">{tr('Lainnya', 'More')}</span>
              <button
                type="button"
                aria-label={tr('Tutup', 'Close')}
                autoFocus
                onClick={() => {
                  setMore(false);
                }}
              >
                <X size={22} className="text-[var(--pos-text-secondary)]" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {rest.map((n) => (
                <Link
                  key={n.key}
                  to={n.path}
                  onClick={() => {
                    setMore(false);
                  }}
                  className={cx(
                    'grid justify-items-center gap-1.5 rounded-[var(--pos-radius-md)] p-3 text-center text-xs font-semibold',
                    on === n.key
                      ? 'bg-[var(--pos-action-secondary)] text-[var(--pos-action-primary)]'
                      : 'bg-[var(--pos-bg-subtle)] text-[var(--pos-text-primary)]',
                  )}
                >
                  <n.icon size={22} />
                  {tr(...n.label)}
                </Link>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-between">
              <LangSwitch />
              <ThemeSwitch />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** Kerangka dashboard: Sidebar + TopBar di desktop, Mobile TopBar + Bottom Nav di ponsel. */
export function Shell({ children }: { children: ReactNode }) {
  const notice = useApp().session?.active?.billingNotice;
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');
  return (
    <div className="flex min-h-dvh bg-[var(--pos-bg-canvas)] text-[var(--pos-text-primary)]">
      <Sidebar
        collapsed={collapsed}
        onToggle={() => {
          localStorage.setItem(COLLAPSE_KEY, collapsed ? '0' : '1');
          setCollapsed(!collapsed);
        }}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <MobileTopBar />
        {notice && (
          <Link
            to="/langganan"
            className="bg-amber-100 px-5 py-2 text-center text-sm font-semibold text-amber-950"
          >
            {notice} · Lihat langganan →
          </Link>
        )}
        <main className="flex-1 px-4 pt-4 pb-24 lg:px-8 lg:pt-6 lg:pb-10">{children}</main>
      </div>
      <BottomNav />
    </div>
  );
}
