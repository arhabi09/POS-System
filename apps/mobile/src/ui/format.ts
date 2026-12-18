/** Rupiah tanpa desimal dengan pemisah ribuan titik, misalnya Rp1.250.000. */
export const money = (v: string | number) => {
  const n = Math.round(Number(v) || 0);
  const s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (n < 0 ? '−Rp' : 'Rp') + s;
};
/** Angka tanpa awalan Rp, untuk kotak nominal. */
export const amount = (v: string | number) => money(v).replace(/^−?Rp/, '');
/** Bentuk pendek untuk tombol cepat: 500rb, 1,04 jt, 17,5rb. */
export function short(v: number) {
  if (v >= 1_000_000) return `${trim(v / 1_000_000, 2)} jt`;
  if (v >= 1000) return `${trim(v / 1000, 1)}rb`;
  return String(v);
}
const trim = (n: number, d: number) => String(Number(n.toFixed(d))).replace('.', ',');
export const digits = (v: string) => v.replace(/\D/g, '');
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || '?';
/** Jam dan tanggal Jakarta, misalnya "17 Des 2026 · 07.02 WIB". */
export function stamp(date: Date, locale: 'id' | 'en') {
  const tz = { timeZone: 'Asia/Jakarta' } as const;
  const day = date.toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-GB', {
    ...tz,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const time = date
    .toLocaleTimeString('id-ID', { ...tz, hour: '2-digit', minute: '2-digit' })
    .replace(':', '.');
  return `${day} · ${time} WIB`;
}
