import { describe, expect, it } from 'vitest';
import { pushOutbox, type OutboxRow, type OutboxStore } from './outbox';
import { uuidv7 } from './uuid';

const row = (seq: number, status: OutboxRow['status'] = 'pending'): OutboxRow => ({
  eventId: `0193b2c0-0000-7000-8000-${String(seq).padStart(12, '0')}`,
  deviceSeq: seq,
  status,
  body: JSON.stringify({ eventId: `e${String(seq)}`, deviceSeq: seq }),
});
function memory(rows: OutboxRow[]): OutboxStore & { rows: OutboxRow[] } {
  return {
    rows,
    pending: () =>
      Promise.resolve(
        rows
          .filter((r) => r.status === 'pending' || r.status === 'retry')
          .sort((a, b) => a.deviceSeq - b.deviceSeq),
      ),
    mark: (id, status, message) => {
      const r = rows.find((x) => x.eventId === id);
      if (r) Object.assign(r, { status, message });
      return Promise.resolve();
    },
  };
}

describe('pushOutbox', () => {
  it('sends pending events in device order and marks each result', async () => {
    const store = memory([row(2), row(1), row(3, 'synced')]);
    const sent: number[][] = [];
    const result = await pushOutbox(store, (events) => {
      sent.push(events.map((e) => (e as { deviceSeq: number }).deviceSeq));
      return Promise.resolve({
        events: [
          { eventId: row(1).eventId, status: 'accepted' },
          { eventId: row(2).eventId, status: 'retry' },
        ],
      });
    });
    expect(sent).toEqual([[1, 2]]);
    expect(store.rows.map((r) => r.status)).toEqual(['retry', 'synced', 'synced']);
    expect(result).toEqual({ pending: 1, failed: 0 });
  });
  it('keeps events pending when the server is unreachable', async () => {
    const store = memory([row(1)]);
    const result = await pushOutbox(store, () => Promise.reject(new Error('offline')));
    expect(store.rows[0]?.status).toBe('pending');
    expect(result).toEqual({ pending: 1, failed: 0 });
  });
  it('counts conflict and rejected as failed', async () => {
    const store = memory([row(1), row(2)]);
    const result = await pushOutbox(store, () =>
      Promise.resolve({
        events: [
          { eventId: row(1).eventId, status: 'conflict' },
          { eventId: row(2).eventId, status: 'rejected', message: 'x' },
        ],
      }),
    );
    expect(result).toEqual({ pending: 0, failed: 2 });
  });
});

describe('uuidv7', () => {
  it('is version 7 and sortable in creation order', () => {
    const ids = Array.from({ length: 50 }, () => uuidv7());
    for (const id of ids)
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect([...ids].sort()).toEqual(ids);
  });
});
