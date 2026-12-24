import { ThemeSwitch as Switch } from '@pos/ui-web';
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
  return (
    <Switch
      value={prefs.theme}
      onChange={(theme) => {
        setPrefs({ ...prefs, theme });
      }}
      label={tr('Tema', 'Theme')}
      names={{
        light: tr('Terang', 'Light'),
        dark: tr('Gelap', 'Dark'),
        system: tr('Sistem', 'System'),
      }}
    />
  );
}
