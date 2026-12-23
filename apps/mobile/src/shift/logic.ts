import { denominations, type ShiftEntries } from '@pos/contracts';
import { money } from '../ui/format';

export type Denomination = (typeof denominations)[number];
export type Count = Partial<Record<Denomination, string>>;

/** Nama shift dari jam buka (WIB): Pagi sebelum 11, Siang sebelum 15, Sore sebelum 19, lalu Malam. */
export function shiftName(openedAt: string | undefined, locale: 'id' | 'en') {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(openedAt ? new Date(openedAt) : new Date()),
  );
  const names =
    locale === 'id'
      ? ['Pagi', 'Siang', 'Sore', 'Malam']
      : ['Morning', 'Midday', 'Afternoon', 'Night'];
  const index = hour < 11 ? 0 : hour < 15 ? 1 : hour < 19 ? 2 : 3;
  return names[index] ?? '';
}

export const countedTotal = (count: Count) =>
  denominations.reduce((n, d) => n + Number(d) * Number(count[d] ?? '0'), 0);

/** Hitungan per pecahan tanpa nol, sesuai kontrak event shift. */
export const countedPayload = (count: Count) =>
  Object.fromEntries(Object.entries(count).filter(([, v]) => Number(v) > 0)) as Count;

/** Selisih melebihi toleransi outlet butuh persetujuan supervisor. */
export const needsApproval = (counted: number, expected: number, tolerance: string | undefined) =>
  Math.abs(counted - expected) > Number(tolerance ?? '0');

/**
 * Shift lokal sudah ditutup di server, misalnya tutup paksa oleh Owner. Hanya pasti bila semua event
 * lokal sudah terkirim sebelum status server diambil.
 */
export const endedShift = (
  local: { id: string } | null,
  pending: number,
  server: { id: string } | null,
) => (local && !pending && server?.id !== local.id ? local.id : undefined);

type Entry = ShiftEntries['entries'][number];
const drawer = { sale: 1, in: 1, out: -1, refund: -1 } as const;
const inDrawer = (kind: Entry['kind']): kind is keyof typeof drawer => kind in drawer;
/** Satu transaksi bisa punya sisi laci, sisi nontunai, void dan nilai retur; masing-masing dihitung sekali. */
const side = (e: Entry) =>
  (inDrawer(e.kind) ? 'laci' : e.kind === 'void' || e.kind === 'returned' ? e.kind : 'nontunai') +
  e.id;

/**
 * Kas seharusnya dan rekap shift. Catatan server dipakai lebih dulu; catatan perangkat hanya
 * menambah transaksi yang belum diketahui server.
 */
export function shiftRecap(openingCash: string, server: Entry[], local: Entry[]) {
  const known = new Set(server.map(side));
  const all = [...server, ...local.filter((e) => !known.has(side(e)))];
  const pick = (...kinds: Entry['kind'][]) => {
    const rows = all.filter((e) => kinds.includes(e.kind));
    return { count: rows.length, total: rows.reduce((n, e) => n + Number(e.amount), 0) };
  };
  return {
    expected: all.reduce(
      (n, e) => n + (inDrawer(e.kind) ? drawer[e.kind] * Number(e.amount) : 0),
      Number(openingCash),
    ),
    cash: pick('sale'),
    qris: pick('qris'),
    other: pick('transfer', 'edc', 'wallet'),
    credit: pick('credit'),
    moved: { in: pick('in').total, out: pick('out').total },
    voids: pick('void'),
    refunds: pick('returned'),
  };
}
export type ShiftRecap = ReturnType<typeof shiftRecap>;

/** Alasan selisih yang dikirim ke server. Hitungan pertama ikut dicatat bila kasir menghitung ulang. */
export function countReason(reason: string, first: number, counted: number) {
  const note = first === counted ? '' : `Dihitung ulang, hitungan pertama ${money(first)}.`;
  return [note, reason.trim()].filter(Boolean).join(' ').slice(0, 250);
}
