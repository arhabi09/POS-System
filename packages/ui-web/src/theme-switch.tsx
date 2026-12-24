import { Monitor, Moon, Sun } from 'lucide-react';
import { cx } from './kit';

export type ThemeChoice = 'light' | 'dark' | 'system';
const icons = { light: Sun, dark: Moon, system: Monitor };

/** Komponen "Theme Switch" desain: terang, gelap, sistem. */
export function ThemeSwitch({
  value,
  onChange,
  label,
  names,
}: {
  value: ThemeChoice;
  onChange: (next: ThemeChoice) => void;
  label: string;
  names: Record<ThemeChoice, string>;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex gap-0.5 rounded-[var(--pos-radius-md)] bg-[var(--pos-bg-subtle)] p-[3px]"
    >
      {(['light', 'dark', 'system'] as const).map((key) => {
        const Icon = icons[key];
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={value === key}
            aria-label={names[key]}
            title={names[key]}
            onClick={() => {
              onChange(key);
            }}
            className={cx(
              'grid h-8 w-9 place-items-center rounded-[var(--pos-radius-sm)] text-xs focus-visible:outline-2 focus-visible:outline-[var(--pos-focus-ring)]',
              value === key
                ? 'bg-[var(--pos-bg-surface)] text-[var(--pos-text-primary)]'
                : 'text-[var(--pos-text-secondary)]',
            )}
          >
            <Icon size={16} />
          </button>
        );
      })}
    </div>
  );
}
