import { denominations } from '@pos/contracts';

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
