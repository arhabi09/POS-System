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
    rows.push(`${l.name} ${l.unit} ${l.quantity} x ${money(l.price)}`);
    if (Number(l.discount) > 0) rows.push(`  Diskon -${money(l.discount)}`);
    rows.push(`  ${money(l.total)}`);
  }
  rows.push('--------------------------------', `Subtotal ${money(r.subtotal)}`);
  if (Number(r.discount) > 0) rows.push(`Diskon -${money(r.discount)}`);
  if (Number(r.service) > 0) rows.push(`Layanan ${money(r.service)}`);
  if (Number(r.tax) > 0) rows.push(`Pajak ${money(r.tax)}`);
  rows.push(
    `Total ${money(r.total)}`,
    `Tunai ${money(r.tendered)}`,
    `Kembalian ${money(r.change)}`,
    '',
    'Terima kasih',
  );
  return rows.join('\n');
}

/** Nomor antrean parkir berikutnya: satu di atas nomor tertinggi yang masih diparkir. */
export function nextQueue(parked: number[]): number {
  return parked.length ? Math.max(...parked) + 1 : 1;
}
