type Orders = { orders: { occurredAt: string; total: string }[] };
type Day = Orders & { shifts: { refunds: string }[] };

/** Waktu dari API (ISO atau teks Postgres "2026-12-18 10:00:00+07") menjadi Date yang valid. */
export function parseTime(value: string) {
  const iso = value.includes('T') ? value : value.replace(' ', 'T');
  return new Date(iso.replace(/([+-]\d{2})$/, '$1:00'));
}

const hourFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  hourCycle: 'h23',
});
/** Jam WIB (0–23); NaN bila waktu tidak terbaca. */
export function jakartaHour(value: string) {
  const d = parseTime(value);
  return Number.isNaN(d.getTime()) ? NaN : Number(hourFormat.format(d));
}

/** Penjualan bersih hari itu: total struk dikurangi refund semua shift tanggal usaha itu. */
export function netSales(day: Day) {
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

/** Total per jam 07.00–21.00. Jam di luar rentang (shift lewat tengah malam) tidak digambar. */
export const HOURS = Array.from({ length: 15 }, (_, i) => i + 7);
export function hourly(day: Orders | undefined) {
  const sums = HOURS.map(() => 0);
  for (const o of day?.orders ?? []) {
    const k = jakartaHour(o.occurredAt) - 7;
    if (k >= 0 && k < sums.length) sums[k] = (sums[k] ?? 0) + Number(o.total);
  }
  return sums;
}

/** Transaksi kemarin sampai jam yang sama dengan sekarang, agar perbandingan adil. */
export function untilHour(day: Orders, hour: number) {
  const orders = day.orders.filter((o) => {
    const h = jakartaHour(o.occurredAt);
    return Number.isNaN(h) || h <= hour;
  });
  return { count: orders.length, total: orders.reduce((n, o) => n + Number(o.total), 0) };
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

/** Perangkat belum sinkron menurut server: tidak melapor 15 menit, atau ada event tertunda/gagal. */
export function staleDevices<T extends { stale: boolean; pending: number; failed: number }>(
  devices: T[],
) {
  return devices.filter((d) => d.stale || d.pending > 0 || d.failed > 0);
}
