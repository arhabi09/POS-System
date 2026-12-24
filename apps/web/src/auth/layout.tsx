import type { ReactNode } from 'react';
import { BookCheck, Boxes, Store, WifiOff } from 'lucide-react';
import { useApp } from '../app/session';
import { LangSwitch } from '../app/switches';

/** Frame Auth desktop: panel merek 560 px di kiri, formulir 440 px di tengah kanan. */
export function AuthLayout({ children }: { children: ReactNode }) {
  const { tr } = useApp();
  const points = [
    {
      icon: WifiOff,
      text: tr('Kasir tetap jalan walau internet putus', 'The register keeps working offline'),
    },
    {
      icon: BookCheck,
      text: tr('Jurnal akuntansi tercatat otomatis', 'Accounting journals post automatically'),
    },
    {
      icon: Boxes,
      text: tr('Stok Toko & Gudang selalu sinkron', 'Store & warehouse stock stay in sync'),
    },
  ];
  return (
    <div className="grid min-h-dvh bg-[var(--pos-bg-canvas)] lg:grid-cols-[560px_1fr]">
      <aside className="hidden flex-col justify-between bg-[var(--pos-action-primary)] p-14 text-[var(--pos-text-onPrimary)] lg:flex">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-[var(--pos-radius-md)] bg-[var(--pos-accent)] text-white">
            <Store size={22} />
          </span>
          <span className="text-xl font-extrabold">POS UMKM</span>
        </div>
        <div className="grid gap-5">
          <p className="text-4xl leading-tight font-bold text-[var(--pos-text-onPrimary)]">
            {tr(
              'Jualan, stok, dan pembukuan — beres dalam satu aplikasi.',
              'Sales, stock and bookkeeping — sorted in one app.',
            )}
          </p>
          {points.map((p) => (
            <div key={p.text} className="flex items-center gap-3 text-base font-medium">
              <p.icon size={20} className="text-[var(--pos-accent-soft)]" />
              {p.text}
            </div>
          ))}
        </div>
        <p className="text-[13px] text-[var(--pos-text-onPrimary)] opacity-75">
          © 2026 POS UMKM · {tr('Kebijakan privasi', 'Privacy policy')} · {tr('Bantuan', 'Help')}
        </p>
      </aside>
      <main className="flex flex-col px-5 py-6 lg:px-10">
        <div className="flex items-center justify-between lg:justify-end">
          <div className="flex items-center gap-2.5 lg:hidden">
            <span className="grid size-9 place-items-center rounded-[var(--pos-radius-md)] bg-[var(--pos-action-primary)] text-[var(--pos-text-onPrimary)]">
              <Store size={20} />
            </span>
            <span className="text-base font-extrabold">POS UMKM</span>
          </div>
          <LangSwitch />
        </div>
        <div className="flex flex-1 items-center justify-center py-8">
          <div className="grid w-full max-w-[440px] gap-5">{children}</div>
        </div>
      </main>
    </div>
  );
}

export function Head({ title, sub }: { title: string; sub?: string | undefined }) {
  return (
    <div className="grid gap-1.5">
      <h1 className="text-[26px] font-bold tracking-tight text-[var(--pos-text-primary)]">
        {title}
      </h1>
      {sub && <p className="text-[15px] text-[var(--pos-text-secondary)]">{sub}</p>}
    </div>
  );
}
