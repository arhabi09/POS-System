import { displayDueDate } from './credit';
import { quantityLabel } from './quantity';
export type ReceiptLine = {
  name: string;
  unit: string;
  quantity: string;
  price: string;
  total: string;
  discount: string;
};
export type Receipt = {
  business: string;
  outlet: string;
  number: string;
  time: string;
  lines: ReceiptLine[];
  subtotal: string;
  discount: string;
  service: string;
  tax: string;
  total: string;
  tendered: string;
  change: string;
  credit?:
    | { kind: 'digital'; report?: unknown }
    | { kind: 'kasbon' | 'tempo'; customer: string; dueDate: string };
};
export const money = (v: string | number) =>
  'Rp' + String(Math.round(Number(v))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** Struk teks untuk dibagikan lewat WhatsApp atau aplikasi lain. */
export function formatReceipt(r: Receipt): string {
  const rows = [
    r.business,
    r.outlet,
    `No. ${r.number}`,
    r.time,
    '--------------------------------',
  ];
  for (const l of r.lines) {
    rows.push(`${l.name} ${l.unit} ${quantityLabel(l.quantity, 6)} x ${money(l.price)}`);
    if (Number(l.discount) > 0) rows.push(`  Diskon -${money(l.discount)}`);
    rows.push(`  ${money(l.total)}`);
  }
  rows.push('--------------------------------', `Subtotal ${money(r.subtotal)}`);
  if (Number(r.discount) > 0) rows.push(`Diskon -${money(r.discount)}`);
  if (Number(r.service) > 0) rows.push(`Layanan ${money(r.service)}`);
  if (Number(r.tax) > 0) rows.push(`Pajak ${money(r.tax)}`);
  rows.push(
    `Total ${money(r.total)}`,
    ...(r.credit?.kind === 'digital'
      ? [
          ...(Number(r.tendered) > 0 ? ['Tunai ' + money(r.tendered)] : []),
          ...(Number(r.change) > 0 ? ['Kembalian ' + money(r.change)] : []),
          (r.credit.report ? 'QRIS ' : 'Transfer ') +
            money(String(Number(r.total) - Number(r.tendered) + Number(r.change))),
          'BELUM LUNAS · Menunggu verifikasi',
        ]
      : r.credit
        ? [
            `${r.credit.kind} · ${r.credit.customer}`,
            `BELUM LUNAS · jatuh tempo ${displayDueDate(r.credit.dueDate)}`,
          ]
        : [`Tunai ${money(r.tendered)}`, `Kembalian ${money(r.change)}`]),
    '',
    'Terima kasih',
  );
  return rows.join('\n');
}

/** Nomor antrean parkir berikutnya: satu di atas nomor tertinggi yang masih diparkir. */
export function nextQueue(parked: number[]): number {
  return parked.length ? Math.max(...parked) + 1 : 1;
}
