import { PDFDocument, StandardFonts } from 'pdf-lib';
import write from 'write-excel-file/node';
import { n, fmt } from '../domain/books.js';
import type { report } from './reports.js';
type View = Awaited<ReturnType<typeof report>>;
export function bookRows(v: View): string[][] {
  const x = v.current;
  const rows: string[][] = [
    ['Laporan keuangan', x.from, x.to],
    ['Pembanding', v.previous.from, v.previous.to],
    ['Status', v.blockers.length ? 'Sementara' : 'Tanpa penghambat'],
    ['Pos', 'Periode ini', 'Sebelumnya', 'Perubahan', 'Perubahan (%)'],
  ];
  const metrics = {
    sales: 'Penjualan',
    revenue: 'Pendapatan',
    cost: 'HPP',
    expenses: 'Beban',
    profit: 'Laba bersih',
    assets: 'Aset',
    liabilities: 'Liabilitas',
    equity: 'Ekuitas',
    openingEquity: 'Ekuitas awal',
    capital: 'Perubahan modal',
    cash: 'Kas akhir',
    openingCash: 'Kas awal',
    operating: 'Operasi',
    investing: 'Investasi',
    financing: 'Pendanaan',
    receivable: 'Piutang',
    payable: 'Utang',
  };
  for (const k of Object.keys(metrics) as (keyof typeof metrics)[])
    rows.push([
      metrics[k],
      x[k],
      v.previous[k],
      fmt(n(x[k]) - n(v.previous[k])),
      Number(v.previous[k]) === 0
        ? '-'
        : (
            ((Number(x[k]) - Number(v.previous[k])) * 100) /
            Math.abs(Number(v.previous[k]))
          ).toFixed(1),
    ]);
  rows.push(['Neraca saldo'], ['Kode', 'Nama', 'Awal', 'Debit', 'Kredit', 'Akhir']);
  for (const t of x.totals) rows.push([t.code, t.name, t.opening, t.debit, t.credit, t.balance]);
  rows.push(
    ['Jurnal dan buku besar'],
    ['Tanggal', 'Sumber', 'Referensi', 'Debit', 'Kredit', 'Nilai', 'Peristiwa', 'Versi'],
  );
  for (const r of v.rows)
    rows.push([
      r.date,
      r.source,
      r.reference,
      r.debit,
      r.credit,
      r.amount,
      r.kind,
      String(r.version),
    ]);
  rows.push(['Aset tetap'], ['Nama', 'Lokasi', 'Mulai', 'Perolehan', 'Akumulasi', 'Nilai buku']);
  for (const r of v.assets) rows.push([r.name, r.location, r.start, r.cost, r.accumulated, r.book]);
  rows.push(['Umur tagihan'], ['Jenis', 'Pihak', 'Referensi', 'Jatuh tempo', 'Hari', 'Sisa']);
  for (const r of v.bills)
    rows.push([r.side, r.party, r.reference, r.deadline, String(r.late), r.amount]);
  rows.push(['Margin per produk'], ['SKU', 'Struk', 'Unit', 'Neto', 'HPP', 'Margin', 'Sumber']);
  for (const r of v.products)
    rows.push([r.sku, r.receipt, r.quantity, r.net, r.cost, fmt(n(r.net) - n(r.cost)), r.source]);
  rows.push(['Stok akhir'], ['SKU', 'Lokasi', 'Unit', 'Nilai']);
  for (const r of v.stock) rows.push([r.sku, r.location, r.quantity, r.value]);
  rows.push(['Shift'], ['Tanggal', 'ID', 'Status', 'Penjualan']);
  for (const r of v.shifts) rows.push([r.date, r.id, r.status, r.amount]);
  rows.push(['Catatan']);
  for (const { command: c } of v.actions)
    if (c.type === 'note' && c.date >= x.from && c.date <= x.to) rows.push([c.date, c.reason]);
  return rows;
}
export async function exportBooks(v: View, format: 'pdf' | 'xlsx') {
  const rows = bookRows(v);
  if (format === 'xlsx')
    return write(
      rows.map((r) => r.map((value) => ({ value }))),
      { columns: [26, 44, 42, 20, 20, 22, 30, 10].map((width) => ({ width })) },
    ).toBuffer();
  const pdf = await PDFDocument.create(),
    font = await pdf.embedFont(StandardFonts.Courier);
  const widths = [22, 38, 31, 19, 19, 19, 25, 8];
  const text = rows.flatMap((row) => {
    const cells = row.map(
      (value, j) =>
        value
          .replace(/[^ -~]/g, '?')
          .match(new RegExp('.{1,' + String(widths[j] ?? 20) + '}', 'g')) ?? [''],
    );
    return Array.from({ length: Math.max(...cells.map((x) => x.length)) }, (_, i) =>
      cells.map((x, j) => (x[i] ?? '').padEnd(widths[j] ?? 20)).join(' '),
    );
  });
  for (let i = 0; i < text.length; i += 43) {
    const page = pdf.addPage([1000, 595]);
    text.slice(i, i + 43).forEach((line, j) => {
      page.drawText(line, { x: 18, y: 570 - 13 * j, size: 8, font });
    });
  }
  return Buffer.from(await pdf.save());
}
