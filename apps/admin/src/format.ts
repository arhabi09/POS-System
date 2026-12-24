import type { PlatformDevice, PlatformOverview, PlatformShop } from '@pos/contracts';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'pending' | 'offline' | 'conflict';
export const stateText: Record<PlatformShop['state'], [string, Tone]> = {
  trialing: ['Uji coba', 'info'],
  active: ['Aktif', 'success'],
  cancelled: ['Berhenti di akhir periode', 'pending'],
  past_due: ['Masa tenggang', 'warning'],
  suspended: ['Ditangguhkan', 'danger'],
  expired: ['Berakhir', 'offline'],
};
export const healthText: Record<PlatformDevice['health'], [string, Tone]> = {
  online: ['Online', 'success'],
  offline: ['Offline', 'offline'],
  late: ['Hilang > 24 jam', 'warning'],
  never: ['Belum melapor', 'pending'],
};
export const serviceText = { api: 'API', postgres: 'Database', redis: 'Redis', worker: 'Worker' };
export const businessText: Record<string, string> = {
  retail: 'Retail',
  fnb: 'F&B',
  hybrid: 'Retail & F&B',
};

export const number = (value: number) => value.toLocaleString('id-ID');
export function bytes(value: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let index = 0;
  let rest = value;
  while (rest >= 1024 && index < units.length - 1) {
    rest /= 1024;
    index += 1;
  }
  return `${rest.toLocaleString('id-ID', { maximumFractionDigits: rest < 10 && index ? 1 : 0 })} ${units[index] ?? ''}`;
}
export const percent = (part: { used: number; total: number }) =>
  part.total ? Math.round((part.used / part.total) * 100) : 0;
export function ago(iso: string | null, now: number) {
  if (!iso) return 'Belum pernah';
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'Baru saja';
  if (minutes < 60) return `${String(minutes)} menit lalu`;
  if (minutes < 1440) return `${String(Math.floor(minutes / 60))} jam lalu`;
  return `${number(Math.floor(minutes / 1440))} hari lalu`;
}
export const date = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
export const clock = (at: number | string) =>
  new Date(at).toLocaleTimeString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
  }) + ' WIB';

type Item = PlatformOverview['attention'][number];
type Target =
  | { to: '/server' }
  | { to: '/toko'; search: { status?: PlatformShop['state'] } }
  | { to: '/perangkat'; search: { kondisi?: PlatformDevice['health'] } };
/** Kalimat dan tujuan untuk satu baris "Perlu perhatian". */
export function describe(item: Item): { title: string; hint: string; target: Target } {
  const n = number(item.count);
  switch (item.kind) {
    case 'service_down': {
      const name = serviceText[item.subject as keyof typeof serviceText];
      return { title: `${name} mati`, hint: 'Periksa server sekarang.', target: { to: '/server' } };
    }
    case 'disk':
      return {
        title: `Disk terpakai ${n}%`,
        hint: 'Kosongkan atau tambah ruang sebelum penuh.',
        target: { to: '/server' },
      };
    case 'memory':
      return {
        title: `Memori terpakai ${n}%`,
        hint: 'Server bisa melambat atau berhenti sendiri.',
        target: { to: '/server' },
      };
    case 'errors':
      return {
        title: `${n} error server dalam 24 jam`,
        hint: 'Lihat bagian aplikasi yang gagal.',
        target: { to: '/server' },
      };
    case 'jobs':
      return {
        title: `${n} pekerjaan latar gagal`,
        hint: 'Dalam 7 hari terakhir.',
        target: { to: '/server' },
      };
    case 'sync_failed':
      return {
        title: `${n} perangkat gagal kirim transaksi`,
        hint: 'Transaksi masih tersimpan di perangkat kasir.',
        target: { to: '/perangkat', search: {} },
      };
    case 'conflicts':
      return {
        title: `${n} toko punya konflik sinkron`,
        hint: 'Pemilik toko perlu meninjaunya di dashboard.',
        target: { to: '/toko', search: {} },
      };
    case 'devices_late':
      return {
        title: `${n} perangkat hilang lebih dari 24 jam`,
        hint: 'Mungkin toko tutup, atau perangkat bermasalah.',
        target: { to: '/perangkat', search: { kondisi: 'late' } },
      };
    case 'suspended':
      return {
        title: `${n} toko ditangguhkan`,
        hint: 'Tagihan lewat masa tenggang 7 hari.',
        target: { to: '/toko', search: { status: 'suspended' } },
      };
    case 'past_due':
      return {
        title: `${n} toko di masa tenggang`,
        hint: 'Tagihan sudah jatuh tempo.',
        target: { to: '/toko', search: { status: 'past_due' } },
      };
    case 'trial_ending':
      return {
        title: `${n} uji coba habis dalam 3 hari`,
        hint: 'Waktu yang pas untuk menghubungi pemilik.',
        target: { to: '/toko', search: { status: 'trialing' } },
      };
  }
}
