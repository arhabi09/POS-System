import type { OutboxStatus } from './outbox';

/** Status yang dilihat kasir untuk satu transaksi atau event. */
export type SyncState = 'device' | 'sent' | 'failed' | 'conflict';
export const syncState = (status: OutboxStatus | null | undefined): SyncState =>
  status === 'synced'
    ? 'sent'
    : status === 'conflict'
      ? 'conflict'
      : status === 'rejected'
        ? 'failed'
        : 'device';

export type HistoryRow = {
  receipt: string;
  credit?: string | null;
  total: string;
  printout: string | null;
  created: string;
  state: SyncState;
};
export type HistoryFilter = 'all' | 'device' | 'failed' | 'conflict';

/** Saring riwayat shift per status dan nomor struk (cocok sebagian, tanpa beda huruf besar). */
export function filterHistory(rows: HistoryRow[], filter: HistoryFilter, query: string) {
  const q = query.trim().toUpperCase();
  return rows.filter(
    (r) => (filter === 'all' || r.state === filter) && (!q || r.receipt.toUpperCase().includes(q)),
  );
}

export type OutboxSummary = {
  counts: Record<'pending' | 'retry' | 'conflict' | 'rejected', number>;
  problems: { type: string; label: string; status: OutboxStatus; message: string }[];
};
/** Label event yang dikenali kasir: nomor struk bila ada, selain itu jenis event. */
export function eventLabel(type: string, payload: { receipt?: unknown }) {
  if (typeof payload.receipt === 'string') return payload.receipt;
  const names: Record<string, string> = {
    'shift.opened': 'Buka shift',
    'shift.closed': 'Tutup shift',
    'shift.handover': 'Serah terima',
    'cash.moved': 'Kas masuk/keluar',
    'sales.cart.voided': 'Batal keranjang',
  };
  return names[type] ?? type;
}
