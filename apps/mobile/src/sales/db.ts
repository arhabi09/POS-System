import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { baseQuantity, canonicalJson } from '@pos/business-logic';
import type { ShiftEntries, Snapshot, SyncEvent } from '@pos/contracts';
import type { SnapshotItem } from '@pos/business-logic';
import { vault } from '../terminal';
import type { OutboxRow, OutboxStatus, OutboxStore } from './outbox';
import { uuidv7 } from './uuid';
import { eventLabel, syncState, type HistoryRow, type OutboxSummary } from './history';

const migrations = [
  `CREATE TABLE meta(k TEXT PRIMARY KEY, v TEXT NOT NULL);
   CREATE TABLE shifts(id TEXT PRIMARY KEY, business_date TEXT NOT NULL, opening_cash TEXT NOT NULL,
     opened_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open');
   CREATE TABLE cash_movements(id TEXT PRIMARY KEY, shift TEXT NOT NULL, direction TEXT NOT NULL,
     amount TEXT NOT NULL, reason TEXT NOT NULL, created TEXT NOT NULL);
   CREATE TABLE sales(id TEXT PRIMARY KEY, shift TEXT NOT NULL, receipt TEXT NOT NULL UNIQUE,
     total TEXT NOT NULL, payload TEXT NOT NULL, created TEXT NOT NULL);
   CREATE TABLE local_outbox(event_id TEXT PRIMARY KEY, device_seq INTEGER NOT NULL UNIQUE,
     type TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', message TEXT);`,
  `CREATE TABLE parked_carts(queue INTEGER PRIMARY KEY, name TEXT NOT NULL, cart TEXT NOT NULL, created TEXT NOT NULL);
   ALTER TABLE sales ADD COLUMN printout TEXT;`,
  `CREATE TABLE snapshot(k TEXT PRIMARY KEY, v TEXT NOT NULL);`,
  `CREATE TABLE customers(id TEXT PRIMARY KEY,profile TEXT NOT NULL,pending INTEGER NOT NULL,recent TEXT); ALTER TABLE sales ADD COLUMN credit TEXT;`,
  `CREATE TABLE shift_entries(shift TEXT NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL, amount TEXT NOT NULL,
     PRIMARY KEY(shift,id,kind));`,
];

export type SalesDb = SQLiteDatabase;
export type LocalShift = {
  id: string;
  businessDate: string;
  openingCash: string;
  openedAt?: string;
};

type Operation = (tx: SalesDb) => Promise<void>;
const writers = new WeakMap<SalesDb, (work: Operation) => Promise<void>>();
export function writeLocal(db: SalesDb, work: Operation) {
  const run = writers.get(db);
  if (!run) throw Error('Database belum siap.');
  return run(work);
}
const opened = new Map<string, Promise<SalesDb>>();
/**
 * Satu berkas per tenant, dienkripsi SQLCipher dengan kunci dari Keystore. Koneksi dibagi
 * antarlayar agar migrasi tidak berjalan dua kali bersamaan.
 */
export function openSalesDb(tenant: string): Promise<SalesDb> {
  let db = opened.get(tenant);
  if (!db) {
    db = openFresh(tenant);
    opened.set(tenant, db);
    db.catch(() => opened.delete(tenant));
  }
  return db;
}
async function openFresh(tenant: string): Promise<SalesDb> {
  const file = 'sales-' + tenant + '.db';
  const key = await vault.databaseKey(tenant);
  const open = async () => {
    const conn = await openDatabaseAsync(file, { useNewConnection: true });
    try {
      await conn.execAsync(`PRAGMA key = "x'${key}'"`);
      if (!(await conn.getFirstAsync('PRAGMA cipher_version')))
        throw Error('SQLCipher diperlukan.');
      await conn.execAsync('PRAGMA busy_timeout=5000');
      return conn;
    } catch (e) {
      await conn.closeAsync();
      throw e;
    }
  };
  const db = await open();
  const writer = await open();
  // Expo's exclusive transaction opens a new connection without the SQLCipher key.
  // Serialize writers on a second keyed connection, isolated from reads.
  let tail = Promise.resolve();
  writers.set(db, (work) => {
    const result = tail.then(() => writer.withTransactionAsync(() => work(writer)));
    tail = result.catch(() => undefined);
    return result;
  });
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  for (let i = version; i < migrations.length; i++) {
    await writeLocal(db, async (tx) => {
      await tx.execAsync(migrations[i] ?? '');
      await tx.execAsync(`PRAGMA user_version = ${String(i + 1)}`);
    });
  }
  return db;
}

async function meta(db: SQLiteDatabase, k: string) {
  return (await db.getFirstAsync<{ v: string }>('SELECT v FROM meta WHERE k=?', k))?.v;
}
async function setMeta(db: SQLiteDatabase, k: string, v: string) {
  await db.runAsync('INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)', k, v);
}

type Write = (tx: SQLiteDatabase) => Promise<void>;
/**
 * Simpan baris bisnis dan event outbox dalam satu transaksi SQLite. `payloadHash` dihitung native
 * sebelum transaksi dibuka.
 */
export async function record<T extends SyncEvent['type']>(
  db: SalesDb,
  type: T,
  payload: Extract<SyncEvent, { type: T }>['payload'],
  businessDate: string,
  dependsOn: string[],
  write: Write,
): Promise<string> {
  const payloadHash = await vault.sha256(canonicalJson(payload));
  const eventId = uuidv7();
  await writeLocal(db, async (tx) => {
    const seq = Number((await meta(tx, 'device_seq')) ?? '0') + 1;
    await setMeta(tx, 'device_seq', String(seq));
    const event = {
      eventId,
      deviceSeq: seq,
      type,
      occurredAt: new Date().toISOString(),
      businessDate,
      dependsOn,
      payloadHash,
      payload,
    };
    await write(tx);
    await tx.runAsync(
      'INSERT INTO local_outbox(event_id,device_seq,type,body) VALUES(?,?,?,?)',
      eventId,
      seq,
      type,
      JSON.stringify(event),
    );
  });
  return eventId;
}

/** Nomor urut struk berikutnya untuk tanggal bisnis, tidak pernah lebih kecil dari catatan server. */
export async function nextReceipt(tx: SQLiteDatabase, date: string, serverLast: number) {
  const k = 'receipt.' + date;
  const next = Math.max(Number((await meta(tx, k)) ?? '0'), serverLast) + 1;
  await setMeta(tx, k, String(next));
  return next;
}

export function outboxStore(db: SalesDb): OutboxStore {
  return {
    async pending() {
      const rows = await db.getAllAsync<{
        event_id: string;
        device_seq: number;
        status: OutboxStatus;
        body: string;
      }>(
        "SELECT event_id,device_seq,status,body FROM local_outbox WHERE status IN ('pending','retry') ORDER BY device_seq",
      );
      return rows.map((r): OutboxRow => ({
        eventId: r.event_id,
        deviceSeq: r.device_seq,
        status: r.status,
        body: r.body,
      }));
    },
    async mark(eventId, status, message) {
      await db.runAsync(
        'UPDATE local_outbox SET status=?,message=? WHERE event_id=?',
        status,
        message ?? null,
        eventId,
      );
    },
  };
}

export async function outboxCounts(db: SalesDb) {
  const row = await db.getFirstAsync<{ pending: number; failed: number }>(
    `SELECT coalesce(sum(status IN ('pending','retry')),0)+(SELECT count(*) FROM customers WHERE pending=1) pending,sum(status IN ('conflict','rejected')) failed FROM local_outbox`,
  );
  return { pending: row?.pending ?? 0, failed: row?.failed ?? 0 };
}

export async function currentShift(db: SalesDb): Promise<LocalShift | null> {
  const row = await db.getFirstAsync<{
    id: string;
    business_date: string;
    opening_cash: string;
    opened_at: string;
  }>(
    "SELECT id,business_date,opening_cash,opened_at FROM shifts WHERE status='open' ORDER BY opened_at DESC",
  );
  return row
    ? {
        id: row.id,
        businessDate: row.business_date,
        openingCash: row.opening_cash,
        openedAt: row.opened_at,
      }
    : null;
}

/** Event pembukaan shift ini, menjadi dependensi event berikutnya di shift yang sama. */
export async function shiftEvent(db: SalesDb, shift: string) {
  const row = await db.getFirstAsync<{ event_id: string }>(
    "SELECT event_id FROM local_outbox WHERE type='shift.opened' AND json_extract(body,'$.payload.shift')=?",
    shift,
  );
  return row?.event_id;
}

type Entry = ShiftEntries['entries'][number];
const insertEntry = 'INSERT OR REPLACE INTO shift_entries(shift,id,kind,amount) VALUES(?,?,?,?)';
/** Transaksi online tanpa event outbox, misalnya bayar meja dan refund, dengan ID dari server. */
export async function addShiftEntries(db: SalesDb, shift: string, entries: Entry[]) {
  await writeLocal(db, async (tx) => {
    for (const e of entries) await tx.runAsync(insertEntry, shift, e.id, e.kind, e.amount);
  });
}
/** Ganti isi shift dengan catatan server terbaru. */
export async function saveShiftEntries(db: SalesDb, shift: string, entries: Entry[]) {
  await writeLocal(db, async (tx) => {
    await tx.runAsync('DELETE FROM shift_entries WHERE shift=?', shift);
    for (const e of entries) await tx.runAsync(insertEntry, shift, e.id, e.kind, e.amount);
  });
}
/** Isi shift yang diketahui server (`server`) dan yang dicatat perangkat (`local`). */
export async function loadShiftEntries(db: SalesDb, shift: string) {
  const server = await db.getAllAsync<Entry>(
    'SELECT id,kind,amount FROM shift_entries WHERE shift=?',
    shift,
  );
  const local = await db.getAllAsync<Entry>(
    `SELECT s.id,CASE WHEN s.credit IS NULL OR s.credit='prabayar' THEN 'sale' WHEN s.credit<>'digital' THEN 'credit'
 WHEN json_extract(o.body,'$.payload.credit.report') IS NOT NULL THEN 'qris' ELSE 'transfer' END kind,
 CAST(CAST(s.total AS INTEGER)-CASE WHEN s.credit='digital' THEN coalesce(json_extract(o.body,'$.payload.payment.tendered')-json_extract(o.body,'$.payload.payment.change'),0) ELSE 0 END AS TEXT) amount
 FROM sales s LEFT JOIN local_outbox o ON o.type='sales.order.completed' AND json_extract(o.body,'$.payload.id')=s.id WHERE s.shift=?
 UNION ALL SELECT id,CASE reason WHEN 'Tunai campuran' THEN 'sale' ELSE direction END,amount FROM cash_movements WHERE shift=?
 UNION ALL SELECT json_extract(body,'$.payload.id'),'void',json_extract(body,'$.payload.total') FROM local_outbox
 WHERE type='sales.cart.voided' AND json_extract(body,'$.payload.shift')=?`,
    shift,
    shift,
    shift,
  );
  return { server, local };
}

/** Buka shift lokal; pemanggil menyediakan id baru. */
export async function openShiftLocal(db: SalesDb, businessDate: string, openingCash: string) {
  const shift = uuidv7();
  const openedAt = new Date().toISOString();
  await record(
    db,
    'shift.opened',
    { shift, openedAt, openingCash },
    businessDate,
    [],
    async (tx) => {
      await tx.runAsync(
        'INSERT INTO shifts(id,business_date,opening_cash,opened_at) VALUES(?,?,?,?)',
        shift,
        businessDate,
        openingCash,
        openedAt,
      );
    },
  );
  return { id: shift, businessDate, openingCash, openedAt };
}

/** Pakai shift dari server bila perangkat belum mengenalnya, misalnya setelah instal ulang. */
export async function adoptShift(db: SalesDb, s: LocalShift) {
  await db.runAsync(
    'INSERT OR IGNORE INTO shifts(id,business_date,opening_cash,opened_at) VALUES(?,?,?,?)',
    s.id,
    s.businessDate,
    s.openingCash,
    new Date().toISOString(),
  );
}

export { meta, setMeta };

export type Parked = { queue: number; name: string; cart: string; created: string };
/** Parkir keranjang dengan nomor antrean; tidak menahan stok. */
export async function parkCart(db: SalesDb, name: string, cart: string, queue: number) {
  await db.runAsync(
    'INSERT INTO parked_carts(queue,name,cart,created) VALUES(?,?,?,?)',
    queue,
    name,
    cart,
    new Date().toISOString(),
  );
}
export async function parkedCarts(db: SalesDb): Promise<Parked[]> {
  return db.getAllAsync<Parked>('SELECT queue,name,cart,created FROM parked_carts ORDER BY queue');
}
export async function takeParked(db: SalesDb, queue: number) {
  const row = await db.getFirstAsync<Parked>(
    'SELECT queue,name,cart,created FROM parked_carts WHERE queue=?',
    queue,
  );
  await db.runAsync('DELETE FROM parked_carts WHERE queue=?', queue);
  return row;
}
export async function shiftReceipts(db: SalesDb, shift: string) {
  return db.getAllAsync<{ receipt: string; total: string; printout: string | null }>(
    'SELECT receipt,total,printout FROM sales WHERE shift=? ORDER BY created DESC',
    shift,
  );
}

/** Riwayat struk shift beserta status kirim event penjualannya. */
export async function shiftHistory(db: SalesDb, shift: string): Promise<HistoryRow[]> {
  const rows = await db.getAllAsync<{
    receipt: string;
    total: string;
    printout: string | null;
    created: string;
    status: OutboxStatus | null;
    credit: string | null;
  }>(
    `SELECT s.credit,s.receipt,s.total,s.printout,s.created,coalesce(o.status,'synced') status FROM sales s
     LEFT JOIN local_outbox o ON o.type='sales.order.completed' AND json_extract(o.body,'$.payload.id')=s.id
     WHERE s.shift=? ORDER BY s.created DESC`,
    shift,
  );
  return rows.map(({ status, ...r }) => ({ ...r, state: syncState(status) }));
}

/** Payload event dari body outbox; body rusak tidak boleh menggagalkan Pusat sinkron. */
function payloadOf(body: string): { receipt?: unknown } {
  try {
    const parsed = JSON.parse(body) as { payload?: { receipt?: unknown } } | null;
    return parsed?.payload ?? {};
  } catch {
    return {};
  }
}

/** Jumlah event per status dan daftar event bermasalah untuk Pusat sinkron. */
export async function outboxSummary(db: SalesDb): Promise<OutboxSummary> {
  const counts = { pending: 0, retry: 0, conflict: 0, rejected: 0 };
  for (const r of await db.getAllAsync<{ status: OutboxStatus; n: number }>(
    'SELECT status, count(*) n FROM local_outbox GROUP BY status',
  ))
    if (r.status in counts) counts[r.status as keyof typeof counts] = r.n;
  counts.pending +=
    (await db.getFirstAsync<{ n: number }>('SELECT count(*) n FROM customers WHERE pending=1'))
      ?.n ?? 0;
  const problems = await db.getAllAsync<{
    type: string;
    body: string;
    status: OutboxStatus;
    message: string | null;
  }>(
    "SELECT type,body,status,message FROM local_outbox WHERE status IN ('retry','conflict','rejected') ORDER BY device_seq DESC LIMIT 50",
  );
  return {
    counts,
    problems: problems.map((p) => ({
      type: p.type,
      status: p.status,
      message: p.message ?? '',
      label: eventLabel(p.type, payloadOf(p.body)),
    })),
  };
}

/** Simpan snapshot katalog dan stok beserta waktu sinkron; versi sama tidak menimpa data. */
export async function saveSnapshot(db: SalesDb, s: Snapshot) {
  await writeLocal(db, async (tx) => {
    if (!s.unchanged) {
      await tx.runAsync(
        'INSERT OR REPLACE INTO snapshot(k,v) VALUES(?,?)',
        'items',
        JSON.stringify(s.items ?? []),
      );
      await tx.runAsync(
        'INSERT OR REPLACE INTO snapshot(k,v) VALUES(?,?)',
        'stock',
        JSON.stringify(s.stock ?? []),
      );
      await setMeta(tx, 'snapshot.version', s.version);
    }
    await setMeta(tx, 'snapshot.at', new Date().toISOString());
  });
}
export async function loadSnapshot(db: SalesDb) {
  const read = async (k: string) =>
    (await db.getFirstAsync<{ v: string }>('SELECT v FROM snapshot WHERE k=?', k))?.v;
  return {
    version: (await meta(db, 'snapshot.version')) ?? '',
    at: (await meta(db, 'snapshot.at')) ?? '',
    items: JSON.parse((await read('items')) ?? '[]') as SnapshotItem[],
    stock: JSON.parse((await read('stock')) ?? '[]') as { variant: string; available: string }[],
  };
}
/** Nilai penjualan yang belum diterima server. */
export async function pendingTotal(db: SalesDb) {
  const row = await db.getFirstAsync<{ s: number | null }>(
    `SELECT sum(CAST(s.total AS INTEGER)) s FROM sales s JOIN local_outbox o ON json_extract(o.body,'$.payload.id')=s.id
 WHERE o.status IN ('pending','retry')`,
  );
  return row?.s ?? 0;
}

/** Kuantitas satuan dasar dari penjualan lokal yang event-nya belum diterima server. */
export async function pendingSales(db: SalesDb) {
  const rows = await db.getAllAsync<{ payload: string }>(
    `SELECT s.payload FROM sales s JOIN local_outbox o ON json_extract(o.body,'$.payload.id')=s.id
 WHERE o.status IN ('pending','retry')`,
  );
  return rows.flatMap((r) =>
    (
      JSON.parse(r.payload) as { lines: { variant: string; factor: string; quantity: string }[] }
    ).lines.map((l) => ({
      variant: l.variant,
      quantity: baseQuantity(l.factor, l.quantity),
    })),
  );
}
