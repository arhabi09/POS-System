import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button, cx } from './kit';

/**
 * Dialog konfirmasi aksi sensitif (halaman "Konfirmasi aksi sensitif"): judul, penjelasan,
 * alasan wajib opsional, tombol batal dan tombol aksi. Memakai <dialog> bawaan agar fokus terjebak
 * di dalam dan Escape menutup.
 */
export function Confirm({
  open,
  title,
  body,
  reason,
  action,
  danger,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  /** Label kolom alasan; tanpa label berarti tidak perlu alasan. */
  reason?: string | undefined;
  action: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [text, setText] = useState('');
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-t`}
      onClose={() => {
        setText('');
        // Hanya Escape atau tutup bawaan yang dibatalkan; penutupan karena open=false sudah ditangani induk.
        if (openRef.current) onCancel();
      }}
      className="m-auto w-[min(480px,calc(100vw-32px))] rounded-[var(--pos-radius-lg)] border border-[var(--pos-border-default)] bg-[var(--pos-bg-elevated)] p-0 text-[var(--pos-text-primary)] shadow-[var(--pos-shadow-lg)] backdrop:bg-[#0E112080]"
    >
      <form
        method="dialog"
        className="grid gap-4 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (reason && !text.trim()) return;
          onConfirm(text.trim());
          setText('');
        }}
      >
        <div className="flex items-start gap-3">
          <span
            className={cx(
              'grid size-10 shrink-0 place-items-center rounded-[var(--pos-radius-md)]',
              danger
                ? 'bg-[var(--pos-status-danger-soft)] text-[var(--pos-status-danger)]'
                : 'bg-[var(--pos-status-warning-soft)] text-[var(--pos-status-warning)]',
            )}
          >
            <TriangleAlert size={20} />
          </span>
          <div className="grid gap-1">
            <h2 id={`${id}-t`} className="text-lg font-bold">
              {title}
            </h2>
            <div className="text-sm text-[var(--pos-text-secondary)]">{body}</div>
          </div>
        </div>
        {reason && (
          <label className="grid gap-1.5 text-[13px] font-semibold">
            {reason}
            <textarea
              required
              maxLength={250}
              rows={3}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
              }}
              className="rounded-[var(--pos-radius-md)] border border-[var(--pos-border-strong)] bg-[var(--pos-bg-surface)] p-3 text-sm font-normal outline-none focus:border-[var(--pos-focus-ring)]"
            />
          </label>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" tone="ghost" onClick={onCancel}>
            {document.documentElement.lang === 'en' ? 'Cancel' : 'Batal'}
          </Button>
          <Button
            tone={danger ? 'danger' : 'primary'}
            busy={busy}
            disabled={!!reason && !text.trim()}
          >
            {action}
          </Button>
        </div>
      </form>
    </dialog>
  );
}

/** Tabel data desain: kepala bg.subtle 40 px, baris 56 px bergaris. */
export function Table({
  head,
  children,
}: {
  head: { label: string; align?: 'end' | 'center'; className?: string }[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto rounded-[var(--pos-radius-lg)] border border-[var(--pos-border-default)] bg-[var(--pos-bg-surface)]">
      <table className="w-full min-w-[720px] border-collapse text-sm">
        <thead>
          <tr className="h-10 bg-[var(--pos-bg-subtle)] text-xs font-semibold text-[var(--pos-text-secondary)]">
            {head.map((h, i) => (
              <th
                key={i}
                scope="col"
                className={cx(
                  'px-5 text-left font-semibold',
                  h.align === 'end' && 'text-right',
                  h.align === 'center' && 'text-center',
                  h.className,
                )}
              >
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:h-14 [&>tr]:border-t [&>tr]:border-[var(--pos-border-default)] [&_td]:px-5">
          {children}
        </tbody>
      </table>
    </div>
  );
}

/** Pil status berikon. */
export function Badge({
  label,
  tone,
  icon: Icon,
}: {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'info' | 'pending' | 'offline' | 'conflict';
  icon?: typeof TriangleAlert | undefined;
}) {
  return (
    <span
      style={{ background: `var(--pos-status-${tone}-soft)`, color: `var(--pos-status-${tone})` }}
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap"
    >
      {Icon && <Icon size={14} />}
      {label}
    </span>
  );
}

/** Dialog formulir umum (undang anggota, kasir lokal, detail anggota) memakai <dialog>. */
export function Modal({
  open,
  title,
  onClose,
  children,
  wide,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const openRef = useRef(open);
  const id = useId();
  useEffect(() => {
    openRef.current = open;
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-t`}
      onClose={() => {
        if (openRef.current) onClose();
      }}
      className={cx(
        'm-auto max-h-[90dvh] rounded-[var(--pos-radius-lg)] border border-[var(--pos-border-default)] bg-[var(--pos-bg-elevated)] p-0 text-[var(--pos-text-primary)] shadow-[var(--pos-shadow-lg)] backdrop:bg-[#0E112080]',
        wide ? 'w-[min(720px,calc(100vw-32px))]' : 'w-[min(480px,calc(100vw-32px))]',
      )}
    >
      <div className="grid gap-4 p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 id={`${id}-t`} className="text-lg font-bold">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Tutup"
            onClick={onClose}
            className="text-[var(--pos-text-secondary)]"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
