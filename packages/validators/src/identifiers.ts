import { z } from 'zod';

export const uuidV7Schema = z.uuid({ version: 'v7' });

function isCalendarDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number);
  if (year === undefined || month === undefined || day === undefined) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

/** Tanggal bisnis `YYYY-MM-DD` yang valid di kalender. */
export const businessDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Format tanggal harus YYYY-MM-DD' })
  .refine(isCalendarDate, { error: 'Tanggal tidak ada di kalender' });

export const skuSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9._-]+$/, {
    error: 'SKU hanya boleh huruf, angka, titik, garis bawah dan strip',
  });
