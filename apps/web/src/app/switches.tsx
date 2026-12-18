import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '@pos/constants';
import { cx } from '../ui/kit';
import { useApp } from './session';

const segment =
  'grid h-8 w-9 place-items-center rounded-[var(--pos-radius-sm)] text-xs focus-visible:outline-2 focus-visible:outline-[var(--pos-focus-ring)]';

/** Komponen "Lang Switch" desain: ID / EN. */
export function LangSwitch() {
  const { prefs, setPrefs } = useApp();
  return (
    <div
      role="radiogroup"
      aria-label="Bahasa / Language"
      className="flex gap-0.5 rounded-[var(--pos-radius-md)] bg-[var(--pos-bg-subtle)] p-[3px]"
    >
      {(['id', 'en'] as const).map((locale) => {
        const on = prefs.locale === locale;
        return (
          <button
            key={locale}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => {
              setPrefs({ ...prefs, locale });
            }}
            className={cx(
              segment,
              on
                ? 'bg-[var(--pos-bg-surface)] font-bold text-[var(--pos-text-primary)]'
                : 'font-medium text-[var(--pos-text-secondary)]',
            )}
          >
            {locale.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}

/** Komponen "Theme Switch" desain: terang, gelap, sistem. */
export function ThemeSwitch() {
  const { prefs, setPrefs, tr } = useApp();
  const options: { key: ThemePreference; icon: typeof Sun; label: string }[] = [
    { key: 'light', icon: Sun, label: tr('Terang', 'Light') },
    { key: 'dark', icon: Moon, label: tr('Gelap', 'Dark') },
    { key: 'system', icon: Monitor, label: tr('Sistem', 'System') },
  ];
  return (
    <div
      role="radiogroup"
      aria-label={tr('Tema', 'Theme')}
      className="flex gap-0.5 rounded-[var(--pos-radius-md)] bg-[var(--pos-bg-subtle)] p-[3px]"
    >
      {options.map((o) => {
        const on = prefs.theme === o.key;
        return (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.label}
            title={o.label}
            onClick={() => {
              setPrefs({ ...prefs, theme: o.key });
            }}
            className={cx(
              segment,
              on
                ? 'bg-[var(--pos-bg-surface)] text-[var(--pos-text-primary)]'
                : 'text-[var(--pos-text-secondary)]',
            )}
          >
            <o.icon size={16} />
          </button>
        );
      })}
    </div>
  );
}
