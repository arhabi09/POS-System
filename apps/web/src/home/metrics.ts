import type { SalesDay } from '@pos/contracts';

/** Jam WIB (0–23) dari waktu ISO. */
export const jakartaHour = (iso: string) =>
  Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(iso)),
  );

/** Penjualan bersih hari itu: total struk dikurangi refund semua shift. */
export function netSales(day: SalesDay) {
  const gross = day.orders.reduce((n, o) => n + Number(o.total), 0);
  const refunds = day.shifts.reduce((n, s) => n + Number(s.refunds), 0);
  return gross - refunds;
}

/** Perubahan persen terhadap pembanding; undefined bila pembanding nol. */
export function delta(now: number, before: number) {
  if (!before) return undefined;
  return ((now - before) / before) * 100;
}

/** Format "+12,4%" atau "−3,1%". */
export const percent = (v: number) =>
  `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1).replace('.', ',')}%`;

/** Total per jam 07.00–21.00 (jam di luar rentang digabung ke ujungnya). */
export const HOURS = Array.from({ length: 15 }, (_, i) => i + 7);
export function hourly(day: SalesDay | undefined) {
  const sums = HOURS.map(() => 0);
  for (const o of day?.orders ?? []) {
    const h = Math.min(Math.max(jakartaHour(o.occurredAt), HOURS[0] ?? 7), HOURS.at(-1) ?? 21);
    sums[h - 7] = (sums[h - 7] ?? 0) + Number(o.total);
  }
  return sums;
}

/** Garis atas sumbu Y yang rapi (kelipatan 1–2–5) di atas nilai maksimum. */
export function niceMax(max: number) {
  if (max <= 0) return 100000;
  const pow = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 5, 10].find((m) => m * pow >= max) ?? 10;
  return step * pow;
}

/** "800rb", "1,2 jt" untuk label sumbu. */
export function axis(v: number) {
  if (v >= 1_000_000) return `${String(Number((v / 1_000_000).toFixed(1))).replace('.', ',')} jt`;
  if (v >= 1000) return `${String(Math.round(v / 1000))}rb`;
  return String(v);
}

/** Perangkat yang belum sinkron: ada event tertunda/gagal atau terakhir sinkron lebih dari 30 menit. */
export function staleDevices(
  devices: { register: string; pending: number; failed: number; lastSync: string | null }[],
  now: number,
) {
  return devices.filter(
    (d) =>
      d.pending > 0 || d.failed > 0 || !d.lastSync || now - Date.parse(d.lastSync) > 30 * 60_000,
  );
}
