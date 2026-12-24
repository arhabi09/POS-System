import {
  BookOpen,
  Boxes,
  ChartColumn,
  CreditCard,
  House,
  Landmark,
  Package,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingCart,
  TabletSmartphone,
  UserCog,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import { sellsFood, type Session } from '@pos/contracts';

type Active = NonNullable<Session['active']>;
export type NavItem = {
  key: string;
  path: string;
  icon: LucideIcon;
  label: [string, string];
  /** Modul roadmap yang belum dibangun: menu tetap tampil, halamannya "segera hadir". */
  module?: string;
  /** Sub-menu (F&B) yang ditampilkan di bawah induknya saat Sidebar lebar. */
  children?: [string, string][];
  allowed?: (active: Active) => boolean;
};

const can = (code: string) => (a: Active) => a.is_owner || a.permissions.includes(code);

/** Urutan menu Sidebar sesuai frame "Shell Components". */
export const NAV: NavItem[] = [
  { key: 'beranda', path: '/', icon: House, label: ['Beranda', 'Home'] },
  {
    key: 'penjualan',
    path: '/penjualan',
    icon: Receipt,
    label: ['Penjualan', 'Sales'],
    allowed: (a) => a.is_owner || a.permissions.includes('products.update'),
  },
  {
    key: 'katalog',
    path: '/katalog',
    icon: Package,
    label: ['Katalog', 'Catalog'],
    allowed: can('products.read'),
  },
  {
    key: 'persediaan',
    path: '/persediaan',
    icon: Boxes,
    label: ['Persediaan', 'Inventory'],
    allowed: can('inventory.read'),
  },
  {
    key: 'pembelian',
    path: '/pembelian',
    icon: ShoppingCart,
    label: ['Pembelian', 'Purchasing'],
    allowed: (a) => can('suppliers.read')(a) && can('products.view_cost')(a),
  },
  {
    key: 'fnb',
    path: '/fnb',
    icon: UtensilsCrossed,
    label: ['F&B', 'F&B'],
    allowed: (a) => sellsFood(a.business_type) && can('products.view_cost')(a),
    children: [
      ['Menu & Resep', 'Menu & Recipes'],
      ['Produksi', 'Production'],
      ['Meja', 'Tables'],
    ],
  },
  {
    key: 'pelanggan',
    path: '/pelanggan',
    icon: Users,
    label: ['Pelanggan', 'Customers'],
    allowed: (a) =>
      a.permissions.includes('payments.receive') || a.permissions.includes('customers.limit'),
  },
  {
    key: 'kas',
    path: '/kas',
    icon: Landmark,
    label: ['Kas & Bank', 'Cash & Bank'],
    allowed: (a) =>
      a.is_owner ||
      a.permissions.includes('cash.record') ||
      (a.roles.includes('Admin') && a.permissions.includes('cash.close')),
  },
  {
    key: 'pembukuan',
    path: '/pembukuan',
    icon: BookOpen,
    label: ['Pembukuan', 'Accounting'],
    allowed: can('accounting.read'),
  },
  {
    key: 'laporan',
    path: '/laporan',
    icon: ChartColumn,
    label: ['Laporan', 'Reports'],
    allowed: (a) =>
      ['reports.profit', 'inventory.read', 'sales.create', 'accounting.read'].some((x) =>
        a.permissions.includes(x),
      ),
  },
  {
    key: 'audit',
    path: '/audit',
    icon: ShieldCheck,
    label: ['Aktivitas & Audit', 'Activity & Audit'],
    allowed: (a) => a.is_owner,
  },
  {
    key: 'perangkat',
    path: '/perangkat',
    icon: TabletSmartphone,
    label: ['Perangkat & Sinkronisasi', 'Devices & Sync'],
    allowed: (a) => a.is_owner || a.permissions.includes('products.update'),
  },
  {
    key: 'staf',
    path: '/staf',
    icon: UserCog,
    label: ['Staf & Akses', 'Staff & Access'],
    allowed: can('staff.manage'),
  },
  { key: 'pengaturan', path: '/pengaturan', icon: Settings, label: ['Pengaturan', 'Settings'] },
  {
    key: 'langganan',
    path: '/langganan',
    icon: CreditCard,
    label: ['Langganan', 'Subscription'],
    allowed: (a) => a.is_owner,
  },
];

/** Empat menu utama Bottom Nav ponsel; sisanya di sheet "Lainnya". */
export const BOTTOM = ['beranda', 'penjualan', 'katalog', 'laporan'];

export const visible = (active: Active | null | undefined) =>
  NAV.filter((n) => !active || !n.allowed || n.allowed(active));

/** Menu aktif: cocokkan awalan path terpanjang. */
export function current(pathname: string) {
  return (
    [...NAV]
      .sort((a, b) => b.path.length - a.path.length)
      .find((n) => (n.path === '/' ? pathname === '/' : pathname.startsWith(n.path)))?.key ??
    'beranda'
  );
}
