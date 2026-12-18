import type { SalesDay } from '@pos/contracts';

/** Delapan langkah onboarding sesuai frame "Onboarding 1–8". */
export const STEPS = [
  {
    key: 'profil',
    label: ['Profil usaha', 'Business profile'],
    title: ['Ceritakan tentang usaha Anda', 'Tell us about your business'],
    sub: [
      'Data ini muncul di struk dan laporan. Bisa diubah kapan saja.',
      'Shown on receipts and reports. Change it any time.',
    ],
  },
  {
    key: 'outlet',
    label: ['Outlet & zona waktu', 'Outlet & time zone'],
    title: ['Outlet pertama', 'Your first outlet'],
    sub: [
      'Setiap outlet punya lokasi Toko dan Gudang sendiri.',
      'Every outlet has its own store and warehouse.',
    ],
  },
  {
    key: 'pajak',
    label: ['Pajak', 'Tax'],
    title: ['Pengaturan pajak', 'Tax settings'],
    sub: ['Pilih pajak yang Anda pungut dari pelanggan.', 'Choose the taxes you collect.'],
  },
  {
    key: 'akun',
    label: ['Bagan akun', 'Chart of accounts'],
    title: ['Bagan akun', 'Chart of accounts'],
    sub: ['Akun pembukuan untuk jurnal otomatis.', 'Accounts used by automatic journals.'],
  },
  {
    key: 'saldo',
    label: ['Saldo awal', 'Opening balances'],
    title: ['Saldo awal', 'Opening balances'],
    sub: [
      'Kas, bank dan utang piutang saat mulai memakai POS.',
      'Cash, bank and payables when you start.',
    ],
  },
  {
    key: 'impor',
    label: ['Impor produk', 'Import products'],
    title: ['Impor produk', 'Import products'],
    sub: ['Masukkan katalog sekaligus dari Excel.', 'Bring in your catalog from Excel.'],
  },
  {
    key: 'staf',
    label: ['Undang staf', 'Invite staff'],
    title: ['Undang staf', 'Invite staff'],
    sub: ['Setiap peran hanya melihat yang perlu.', 'Each role only sees what it needs.'],
  },
  {
    key: 'perangkat',
    label: ['Perangkat kasir', 'Register devices'],
    title: ['Daftarkan perangkat kasir pertama', 'Register your first register device'],
    sub: [
      'Hubungkan ponsel atau tablet Android ke outlet ini.',
      'Connect an Android phone or tablet to this outlet.',
    ],
  },
] as const satisfies readonly {
  key: string;
  label: [string, string];
  title: [string, string];
  sub: [string, string];
}[];

export type TaxChoice = { tax: 'none' | 'pb1' | 'ppn'; included: boolean; service: string };

/** Body `sales/settings` untuk langkah Pajak: ubah tarif saja, pertahankan pengaturan lain. */
export function taxPayload(outlet: string, s: SalesDay['settings'], c: TaxChoice) {
  return {
    outlet,
    taxRate: c.tax === 'pb1' ? '10' : c.tax === 'ppn' ? '11' : '0',
    taxIncluded: c.tax !== 'none' && c.included,
    serviceRate: c.service.trim() || '0',
    maxDiscount: s.maxDiscount,
    tolerance: s.tolerance,
    stockPolicy: s.stockPolicy,
    outletCode: s.outletCode,
    registers: s.registers.map((r) => ({ id: r.id, code: r.code })),
  };
}
