import { Link } from '@tanstack/react-router';
import { Card } from '../ui/kit';
import { visible } from './nav';
import { PageTitle } from './pages';
import { useApp } from './session';

/** Sapaan menurut jam WIB, seperti "Selamat siang, Sari". */
export function greeting(hour: number, tr: (id: string, en: string) => string) {
  if (hour < 11) return tr('Selamat pagi', 'Good morning');
  if (hour < 15) return tr('Selamat siang', 'Good afternoon');
  if (hour < 19) return tr('Selamat sore', 'Good evening');
  return tr('Selamat malam', 'Good evening');
}

/** Beranda sementara: ringkasan KPI dibangun pada tahap Beranda. */
export function Home() {
  const { session, tr, outlet, prefs } = useApp();
  const active = session?.active;
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  );
  const outletName = active?.outletNames[active.outlets.indexOf(outlet)] ?? '';
  const date = new Date().toLocaleDateString(prefs.locale === 'id' ? 'id-ID' : 'en-GB', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const first = session?.profile.full_name.split(/\s+/)[0] ?? '';
  return (
    <>
      <PageTitle
        title={`${greeting(hour, tr)}, ${first}`}
        sub={`${tr('Ringkasan', 'Summary of')} ${active?.name ?? ''} · ${outletName} · ${date}`}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visible(active)
          .filter((n) => n.key !== 'beranda' && !n.module)
          .map((n) => (
            <Link key={n.key} to={n.path}>
              <Card className="flex items-center gap-3 p-4 hover:border-[var(--pos-action-primary)]">
                <span className="grid size-10 place-items-center rounded-[var(--pos-radius-md)] bg-[var(--pos-action-secondary)] text-[var(--pos-action-primary)]">
                  <n.icon size={20} />
                </span>
                <span className="text-[15px] font-semibold">{tr(...n.label)}</span>
              </Card>
            </Link>
          ))}
      </div>
    </>
  );
}
