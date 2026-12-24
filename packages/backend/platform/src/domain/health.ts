import type {
  PlatformDevice,
  PlatformOverview,
  PlatformServer,
  PlatformShop,
} from '@pos/contracts';

const MINUTE = 60_000;
const DAY = 86_400_000;
/** Worker berdetak tiap menit; tiga kali terlewat berarti berhenti. */
export const workerUp = (at: Date | null, now: number) => !!at && now - +at < 3 * MINUTE;

/** `late` berarti kasir terakhir melapor lebih dari sehari lalu, bukan sekadar toko sedang tutup. */
export function deviceHealth(reportedAt: Date | null, now: number): PlatformDevice['health'] {
  if (!reportedAt) return 'never';
  const age = now - +reportedAt;
  if (age < 15 * MINUTE) return 'online';
  return age < DAY ? 'offline' : 'late';
}
export function tally<K extends string>(values: readonly K[], keys: readonly K[]) {
  const result = Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
  for (const value of values) result[value] += 1;
  return result;
}
export function paginate<T>(rows: readonly T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const at = Math.min(Math.max(1, page), pages);
  return { items: rows.slice((at - 1) * size, at * size), total: rows.length, page: at, pages };
}

const over = (part: { used: number; total: number } | null, limit: number) =>
  !!part && part.total > 0 && part.used / part.total >= limit;

/** Daftar "Perlu perhatian", dari yang paling mendesak. */
export function attention(
  shops: readonly PlatformShop[],
  devices: readonly PlatformDevice[],
  server: PlatformServer,
  now: number,
): PlatformOverview['attention'] {
  const list: PlatformOverview['attention'] = [];
  const add = (
    level: 'danger' | 'warning',
    kind: PlatformOverview['attention'][number]['kind'],
    count: number,
    subject: string | null = null,
  ) => {
    if (count > 0) list.push({ kind, level, count, subject });
  };
  for (const item of server.services) if (!item.up) add('danger', 'service_down', 1, item.name);
  const percent = (part: { used: number; total: number }) =>
    Math.round((part.used / part.total) * 100);
  if (server.disk && over(server.disk, 0.85))
    add(over(server.disk, 0.95) ? 'danger' : 'warning', 'disk', percent(server.disk));
  if (over(server.memory, 0.9)) add('warning', 'memory', percent(server.memory));
  add(
    'danger',
    'errors',
    server.errors
      .filter((e) => now - Date.parse(e.lastAt) < DAY)
      .reduce((sum, e) => sum + e.count, 0),
  );
  add(
    'danger',
    'jobs',
    server.jobs.reduce((sum, job) => sum + job.failed, 0),
  );
  const count = (test: (shop: PlatformShop) => boolean) => shops.filter(test).length;
  add('danger', 'sync_failed', devices.filter((d) => d.failed > 0).length);
  add(
    'warning',
    'conflicts',
    count((s) => s.conflicts > 0),
  );
  // Perangkat lama yang tokonya sudah tidak berlangganan tidak perlu ditindaklanjuti.
  const live = new Set(
    shops.filter((s) => s.state !== 'expired' && s.state !== 'suspended').map((s) => s.id),
  );
  add(
    'warning',
    'devices_late',
    devices.filter((d) => d.health === 'late' && live.has(d.shop)).length,
  );
  add(
    'warning',
    'suspended',
    count((s) => s.state === 'suspended'),
  );
  add(
    'warning',
    'past_due',
    count((s) => s.state === 'past_due'),
  );
  add(
    'warning',
    'trial_ending',
    count((s) => s.state === 'trialing' && Date.parse(s.deadline) - now < 3 * DAY),
  );
  return list.sort((a, b) => Number(b.level === 'danger') - Number(a.level === 'danger'));
}
