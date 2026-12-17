import { z } from 'zod';

export const uuidV7Schema = z.uuid({ version: 'v7' });

const MIN_YEAR = 1900;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Validasi kalender Gregorian tanpa Date, agar tidak bergantung zona waktu atau pemetaan tahun 2 digit. */
function isCalendarDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number);
  if (year === undefined || month === undefined || day === undefined) return false;
  if (year < MIN_YEAR || month < 1 || month > 12 || day < 1) return false;
  const days = month === 2 && isLeapYear(year) ? 29 : DAYS_IN_MONTH[month - 1];
  return days !== undefined && day <= days;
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
