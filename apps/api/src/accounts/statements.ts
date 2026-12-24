import { BadRequestException } from '@nestjs/common';
import { parse as csv } from 'csv-parse/sync';
import { readSheet } from 'read-excel-file/node';
import { z } from 'zod';
import { paymentCommandSchema } from '@pos/backend-payment';
import { safeWorkbook } from './workbook.js';
export const statementFile = z.strictObject({
  version: z.literal(1),
  id: z.uuid(),
  bank: z.string().trim().min(1).max(180),
  format: z.enum(['csv', 'xlsx']),
  content: z.string().min(1).max(699052).pipe(z.base64()),
});
export async function importCommand(file: z.infer<typeof statementFile>) {
  try {
    const bytes = Buffer.from(file.content, 'base64');
    const table: unknown[][] =
      file.format === 'csv'
        ? csv(bytes, { bom: true, skip_empty_lines: true, max_record_size: 2048 })
        : await readSheet(safeWorkbook(bytes));
    const [head, ...lines] = table;
    if (
      !head ||
      !['reference,amount,date,description', 'reference,amount,date,description,sender'].includes(
        head.join(','),
      ) ||
      lines.length > 1000
    )
      throw new Error();
    const rows = lines.map((row) => {
      if (row.length > head.length) throw new Error();
      const [reference, amount, date, description, sender] = row;
      return {
        reference,
        amount: typeof amount === 'number' ? String(amount) : amount,
        date: date instanceof Date ? date.toISOString().slice(0, 10) : date,
        description,
        ...(sender ? { sender } : {}),
      };
    });
    return paymentCommandSchema.parse({ type: 'import', id: file.id, bank: file.bank, rows });
  } catch {
    throw new BadRequestException(
      'Periksa header, tanggal dan nominal mutasi. Gunakan maksimal 1.000 baris.',
    );
  }
}
