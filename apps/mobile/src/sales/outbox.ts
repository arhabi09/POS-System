import type { PushResult } from '@pos/contracts';

export type OutboxStatus = 'pending' | 'retry' | 'synced' | 'conflict' | 'rejected';
export type OutboxRow = {
  eventId: string;
  deviceSeq: number;
  status: OutboxStatus;
  body: string;
  message?: string;
};
export type OutboxStore = {
  pending(): Promise<OutboxRow[]>;
  mark(eventId: string, status: OutboxStatus, message?: string): Promise<void>;
};
export type OutboxSummary = { pending: number; failed: number };

const done: Record<string, OutboxStatus> = {
  accepted: 'synced',
  duplicate: 'synced',
  conflict: 'conflict',
  rejected: 'rejected',
  retry: 'retry',
};

/**
 * Kirim event tertunda sesuai urutan perangkat dalam batch 100. Kegagalan jaringan membiarkan
 * semuanya tertunda. Mengembalikan jumlah yang masih tertunda dan yang gagal permanen pada batch ini.
 */
export async function pushOutbox(
  store: OutboxStore,
  send: (events: unknown[]) => Promise<PushResult>,
): Promise<OutboxSummary> {
  const rows = (await store.pending()).slice(0, 100);
  if (!rows.length) return { pending: 0, failed: 0 };
  let result: PushResult;
  try {
    result = await send(rows.map((r) => JSON.parse(r.body) as unknown));
  } catch {
    return { pending: rows.length, failed: 0 };
  }
  let pending = 0;
  let failed = 0;
  for (const r of rows) {
    const hit = result.events.find((e) => e.eventId === r.eventId);
    const status = hit ? (done[hit.status] ?? 'retry') : 'retry';
    if (status === 'retry') pending += 1;
    if (status === 'conflict' || status === 'rejected') failed += 1;
    await store.mark(r.eventId, status, hit?.message);
  }
  return { pending, failed };
}
