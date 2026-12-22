import type { ReportResult } from '@pos/contracts';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import write from 'write-excel-file/node';
export function cells(v: ReportResult) {
  const f = v.filter;
  const rows: string[][] = [
    ['Outlet', v.outlet, f.outlet],
    ['Tanggal', f.from, f.to],
    ['Pembanding', v.comparison],
    ['Waktu data', v.at, v.version],
    [
      'Status',
      v.partial ? 'Data sementara' : 'Tersinkron',
      v.pending ? 'Perlu rekonsiliasi' : '',
      v.closed ? 'Terkunci' : '',
    ],
    ['Kategori', f.category ?? 'Semua'],
    ['Kasir', f.cashier ?? 'Sesuai akses'],
    ['Lokasi', f.location ?? 'Semua'],
    ...v.warnings.map((w) => [w]),
    ['KPI', 'Periode ini', 'Pembanding'],
    ...v.stats,
  ];
  for (const [k, t] of Object.entries(v.tables).sort(([a], [b]) => a.localeCompare(b)))
    if (f.page === 'summary' || k === f.page) rows.push([t.title], t.headers, ...t.rows);
  return rows;
}
export async function render(v: ReportResult, format: 'pdf' | 'xlsx' | 'csv') {
  const rows = cells(v);
  if (format === 'csv')
    return Buffer.from(
      '\uFEFF' +
        rows
          .map((r) =>
            r
              .map((x) => '"' + (/^[\s]*[=+@-]/.test(x) ? "'" : '') + x.replaceAll('"', '""') + '"')
              .join(','),
          )
          .join('\r\n'),
    );
  if (format === 'xlsx')
    return write(
      rows.map((r) => r.map((value) => ({ value }))),
      { columns: Array.from({ length: 14 }, () => ({ width: 34 })) },
    ).toBuffer();
  const pdf = await PDFDocument.create(),
    font = await pdf.embedFont(StandardFonts.Courier);
  let page = pdf.addPage([1050, 595]),
    y = 568;
  for (const row of rows) {
    const width = Math.min(80, Math.floor(204 / row.length) - 2);
    const cols = row.map(
      (x) =>
        x
          .replaceAll('—', '-')
          .replaceAll('–', '-')
          .replace(/[^ -~]/g, '?')
          .match(new RegExp('.{1,' + String(width) + '}', 'g')) ?? [''],
    );
    for (let i = 0; i < Math.max(...cols.map((c) => c.length)); i++) {
      if (y < 28) {
        page = pdf.addPage([1050, 595]);
        y = 568;
      }
      page.drawText(cols.map((c) => (c[i] ?? '').padEnd(width + 2)).join(''), {
        x: 24,
        y,
        font,
        size: 8,
      });
      y -= 12;
    }
    y -= 3;
  }
  return Buffer.from(await pdf.save());
}
