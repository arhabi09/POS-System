import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { useId, useState } from 'react';
import { Eye, EyeOff, LoaderCircle, type LucideIcon } from 'lucide-react';

/** Gabungkan kelas yang ada. */
export const cx = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(' ');

type Tone = 'primary' | 'secondary' | 'ghost' | 'danger';
const tones: Record<Tone, string> = {
  primary:
    'bg-[var(--pos-action-primary)] text-[var(--pos-text-onPrimary)] hover:bg-[var(--pos-action-primary-hover)]',
  secondary: 'bg-[var(--pos-action-secondary)] text-[var(--pos-action-primary)]',
  ghost: 'bg-transparent text-[var(--pos-text-primary)] hover:bg-[var(--pos-bg-subtle)]',
  danger: 'bg-[var(--pos-action-danger)] text-[var(--pos-text-onPrimary)]',
};

/** Komponen Button desain: tinggi 40 (default), 44 atau 48, radius md, label 14–15/600. */
export function Button({
  tone = 'primary',
  icon: Glyph,
  trailing: Trailing,
  busy,
  size = 40,
  block,
  children,
  className,
  ...rest
}: {
  tone?: Tone;
  icon?: LucideIcon | undefined;
  trailing?: LucideIcon | undefined;
  busy?: boolean | undefined;
  size?: 36 | 40 | 44 | 48;
  block?: boolean;
  children: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || busy}
      aria-busy={busy || undefined}
      style={{ height: size }}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-[var(--pos-radius-md)] px-4 font-semibold transition-colors',
        size >= 48 ? 'text-[15px]' : 'text-sm',
        'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--pos-focus-ring)]',
        'disabled:cursor-not-allowed disabled:opacity-50',
        block && 'w-full',
        tones[tone],
        className,
      )}
    >
      {busy ? <LoaderCircle size={16} className="animate-spin" /> : Glyph && <Glyph size={16} />}
      {children}
      {Trailing && <Trailing size={16} />}
    </button>
  );
}

/** Komponen Input desain: label 13/600, kotak 44–48 dengan garis border.strong, petunjuk 12. */
export function Field({
  label,
  hint,
  error,
  height = 48,
  trail,
  ...input
}: {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  height?: 40 | 44 | 48;
  trail?: ReactNode;
} & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const secret = input.type === 'password';
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold text-[var(--pos-text-primary)]">
        {label}
      </label>
      <div
        style={{ height }}
        className="flex items-center gap-2 rounded-[var(--pos-radius-md)] border border-[var(--pos-border-strong)] bg-[var(--pos-bg-surface)] px-3 focus-within:border-[var(--pos-focus-ring)] focus-within:ring-2 focus-within:ring-[var(--pos-focus-ring)]/30"
      >
        <input
          id={id}
          {...input}
          type={secret && shown ? 'text' : input.type}
          aria-invalid={error ? true : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-sm text-[var(--pos-text-primary)] outline-none placeholder:text-[var(--pos-text-muted)]"
        />
        {secret && (
          <button
            type="button"
            aria-label={shown ? 'Sembunyikan' : 'Tampilkan'}
            onClick={() => {
              setShown(!shown);
            }}
            className="text-[var(--pos-text-muted)]"
          >
            {shown ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
        {trail}
      </div>
      {(error ?? hint) && (
        <p
          className={cx(
            'text-xs',
            error ? 'text-[var(--pos-status-danger)]' : 'text-[var(--pos-text-muted)]',
          )}
        >
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

/** Pilihan dropdown dengan gaya Field. */
export function Select({
  label,
  children,
  height = 48,
  ...rest
}: {
  label: string;
  children: ReactNode;
  height?: 40 | 44 | 48;
} & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold">
        {label}
      </label>
      <select
        id={id}
        {...rest}
        style={{ height }}
        className="rounded-[var(--pos-radius-md)] border border-[var(--pos-border-strong)] bg-[var(--pos-bg-surface)] px-3 text-sm text-[var(--pos-text-primary)]"
      >
        {children}
      </select>
    </div>
  );
}

/** Pesan galat atau status di bawah formulir. */
export function Alert({
  text,
  tone = 'danger',
}: {
  text: string;
  tone?: 'danger' | 'success' | 'info';
}) {
  if (!text) return null;
  const color = {
    danger: 'bg-[var(--pos-status-danger-soft)] text-[var(--pos-status-danger)]',
    success: 'bg-[var(--pos-status-success-soft)] text-[var(--pos-status-success)]',
    info: 'bg-[var(--pos-status-info-soft)] text-[var(--pos-status-info)]',
  }[tone];
  return (
    <p
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cx('rounded-[var(--pos-radius-md)] px-3 py-2.5 text-[13px] font-medium', color)}
    >
      {text}
    </p>
  );
}

/** Kotak ikon 48 (radius lg) di atas judul layar auth. */
export function IconBadge({ icon: Glyph }: { icon: LucideIcon }) {
  return (
    <span className="grid size-12 place-items-center rounded-[var(--pos-radius-lg)] bg-[var(--pos-action-secondary)] text-[var(--pos-action-primary)]">
      <Glyph size={24} />
    </span>
  );
}

/** Pil "segera hadir" untuk fitur yang belum tersedia di backend. */
export function Soon({ label }: { label: string }) {
  return (
    <span className="rounded-full bg-[var(--pos-bg-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pos-text-muted)]">
      {label}
    </span>
  );
}

/** Logo usaha: inisial di kotak berwarna. */
export function BizLogo({
  name,
  size = 36,
  color,
}: {
  name: string;
  size?: number;
  color?: string | undefined;
}) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || '?';
  return (
    <span
      aria-hidden
      style={{
        width: size,
        height: size,
        fontSize: size >= 44 ? 15 : size >= 36 ? 14 : 12,
        background: color ?? 'var(--pos-action-primary)',
      }}
      className="grid shrink-0 place-items-center rounded-[var(--pos-radius-md)] font-extrabold text-[var(--pos-text-onPrimary)]"
    >
      {initials}
    </span>
  );
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || '?';
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="grid shrink-0 place-items-center rounded-full bg-[var(--pos-accent-soft)] text-[13px] font-bold text-[var(--pos-accent)]"
    >
      {initials}
    </span>
  );
}

/** Kartu permukaan radius lg berbingkai. */
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cx(
        'rounded-[var(--pos-radius-lg)] border border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)]',
        className,
      )}
    >
      {children}
    </div>
  );
}
