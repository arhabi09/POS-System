export type Fact = {
  day: string;
  hour: string;
  order_id: string;
  item: string;
  receipt: string;
  sku: string;
  name: string;
  cashier: string;
  qty: number;
  gross: number;
  net: number;
  cost: number;
  movements: string;
  refund: boolean;
};
export const version = 'KPI-1';
export const number = (x: number) => x.toLocaleString('id-ID', { maximumFractionDigits: 4 });
export const rp = (x: number) => 'Rp' + number(x);
export const ratio = (x: number, y: number) =>
  y
    ? (x / y).toLocaleString('id-ID', {
        style: 'percent',
        maximumFractionDigits: 2,
        minimumFractionDigits: 2,
      })
    : '—';
export function metrics(facts: Fact[]) {
  const orders = new Set<string>();
  let gross = 0,
    discount = 0,
    refund = 0,
    sales = 0,
    cost = 0,
    qty = 0;
  for (const f of facts) {
    if (!f.refund) {
      orders.add(f.order_id);
      gross += f.gross;
      discount += f.gross - f.net;
    } else refund -= f.net;
    sales += f.net;
    cost += f.cost;
    qty += f.qty;
  }
  const profit = sales - cost;
  return {
    gross,
    discount,
    refund,
    sales,
    cost,
    profit,
    qty,
    count: orders.size,
    average: orders.size ? rp(sales / orders.size) : '—',
    margin: ratio(profit, sales),
  };
}
export function velocity(age: number, quiet: number, days: number, units: number) {
  if (age < days && quiet === age && units === 0) return 'Baru';
  if (quiet >= days) return 'Mati';
  return units >= 30 ? 'Cepat' : units >= 10 ? 'Normal' : units > 0 ? 'Lambat' : 'Belum aktif';
}
