import { DECIMAL_SCALE } from '@pos/constants';
import { z } from 'zod';

/**
 * Angka desimal sebagai string, sesuai format API di TDD 05.
 * Tanpa eksponen, tanda plus atau spasi, dengan digit pecahan paling banyak `scale`.
 */
export function decimalString(scale: number): z.ZodString {
  const fraction = scale > 0 ? `(\\.\\d{1,${String(scale)}})?` : '';
  return z.string().regex(new RegExp(`^-?\\d+${fraction}$`), {
    error: `Harus angka desimal dengan paling banyak ${String(scale)} digit pecahan`,
  });
}

export const moneyString = decimalString(DECIMAL_SCALE.money);
export const unitCostString = decimalString(DECIMAL_SCALE.unitCost);
export const quantityString = decimalString(DECIMAL_SCALE.quantity);
export const percentString = decimalString(DECIMAL_SCALE.percent);
