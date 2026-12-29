import type { OpsSection } from '@pos/contracts';
export const labels: Record<OpsSection, string> = {
  users: 'Pengguna',
  staff: 'Staf & izin',
  subscriptions: 'Langganan',
  billing: 'Tagihan & pembayaran',
  vouchers: 'Voucher & promo',
  storage: 'Penyimpanan',
  activity: 'Log aktivitas',
  security: 'Log keamanan',
  requests: 'Request API',
  errors: 'Log error',
  jobs: 'Pekerjaan gagal',
  sync: 'Konflik sinkronisasi',
  audit: 'Audit pemilik',
  metrics: 'Riwayat server',
  settings: 'Pengaturan platform',
};
