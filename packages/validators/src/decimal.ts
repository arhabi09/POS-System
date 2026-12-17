import { DECIMAL_PRECISION, DECIMAL_SCALE } from '@pos/constants';
import { z } from 'zod';

/**
 * Angka desimal sebagai string sesuai format API di TDD 05 dan tipe NUMERIC(precision, scale).
 * Tanpa eksponen, tanda plus atau spasi. Digit bulat paling banyak `precision - scale`.
 */
export function decimalString(precision: number, scale: number): z.ZodString {
  const integerDigits = precision - scale;
  const fraction = scale > 0 ? `(\\.\\d{1,${String(scale)}})?` : '';
  return z.string().regex(new RegExp(`^-?\\d{1,${String(integerDigits)}}${fraction}$`), {
    error: `Harus angka desimal dengan paling banyak ${String(integerDigits)} digit bulat dan ${String(scale)} digit pecahan`,
  });
}

export const moneyString = decimalString(DECIMAL_PRECISION.money, DECIMAL_SCALE.money);
export const unitCostString = decimalString(DECIMAL_PRECISION.unitCost, DECIMAL_SCALE.unitCost);
export const quantityString = decimalString(DECIMAL_PRECISION.quantity, DECIMAL_SCALE.quantity);
export const percentString = decimalString(DECIMAL_PRECISION.percent, DECIMAL_SCALE.percent);
