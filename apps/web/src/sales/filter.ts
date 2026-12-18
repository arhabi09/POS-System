import type { SalesDay } from '@pos/contracts';

type Order = SalesDay['orders'][number];
export type Tab = 'all' | 'done' | 'review';

/** Saring transaksi per tab, kasir dan kata kunci (no. struk atau nominal). */
export function filterOrders(orders: Order[], tab: Tab, cashier: string, query: string) {
  const q = query.trim().toLowerCase().replace(/[.\s]/g, '');
  return orders.filter(
    (o) =>
      (tab === 'all' || (tab === 'review' ? o.flags.length > 0 : o.flags.length === 0)) &&
      (!cashier || o.cashier === cashier) &&
      (!q || o.receipt.toLowerCase().includes(q) || o.total.includes(q.replace(/^rp/, ''))),
  );
}

/** Jumlah per tab untuk penghitung di judul tab. */
export const tabCounts = (orders: Order[]) => ({
  all: orders.length,
  done: orders.filter((o) => !o.flags.length).length,
  review: orders.filter((o) => o.flags.length).length,
});

/** Selisih kas shift tertutup; null bila belum dihitung. */
export function shiftDifference(s: { expected: string | null; countedTotal: string | null }) {
  if (s.expected === null || s.countedTotal === null) return null;
  return Number(s.countedTotal) - Number(s.expected);
}
