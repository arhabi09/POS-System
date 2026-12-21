import { PDFDocument, StandardFonts } from 'pdf-lib';
import write from 'write-excel-file/node';
import type { CashDay } from './day.js';

export function reportRows(day: CashDay) {
  const t = day.totals;
  return [
    ['Tutup hari', day.date, day.provisional ? 'Sementara' : 'Lengkap'],
    ['Outlet', day.outlet],
    ['Kas harapan seluruh shift', t.expected],
    ['Pengeluaran', t.expense],
    ['Setoran', t.deposit],
    ['Saldo brankas', t.safe],
    ['Penerimaan digital', t.digital],
    ['Belum cair', t.pending],
    ['Mutasi belum cocok', t.unmatched],
    ['Shift', 'Status', 'Harapan', 'Fisik', 'Selisih'],
    ...day.shifts.map((s) => [s.id, s.status, s.expected, s.counted ?? '-', s.difference ?? '-']),
    ['Perangkat belum sinkron'],
    ...day.unsynced.map((id) => [id]),
  ];
}

export async function exportCashDay(day: CashDay, format: 'pdf' | 'xlsx') {
  const rows = reportRows(day);
  if (format === 'xlsx')
    return write(
      rows.map((row) => row.map((value) => ({ value }))),
      { columns: [44, 42, 26, 26, 26].map((width) => ({ width })) },
    ).toBuffer();
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Courier);
  for (let i = 0; i < rows.length; i += 35) {
    const page = pdf.addPage([842, 595]);
    rows.slice(i, i + 35).forEach((row, n) => {
      row.forEach((text, j) => {
        page.drawText(text, {
          x: [25, 225, 430, 560, 690][j] ?? 25,
          y: 560 - n * 15,
          size: 8,
          font,
        });
      });
    });
  }
  return Buffer.from(await pdf.save());
}
