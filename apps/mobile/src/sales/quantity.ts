import { quantityForAmount } from '@pos/business-logic';

/** Jumlah diketik langsung, atau nominal yang diubah menjadi jumlah. */
export type QuantityInput = { mode: 'quantity' | 'amount'; text: string };

/** Jumlah untuk layar: koma desimal, dibulatkan ke tiga angka (gram). */
export const quantityLabel = (value: string, digits = 3) =>
  String(Number(Number(value).toFixed(digits))).replace('.', ',');

/**
 * Jumlah dari isian kasir, atau undefined bila tidak sah. Koma dan titik sama-sama desimal.
 * Satuan tanpa izin pecahan hanya menerima bilangan bulat dan tidak menerima nominal.
 */
export function readQuantity(
  input: QuantityInput,
  fractional: boolean,
  priceOf: (quantity: string) => string,
) {
  const text = input.text.trim().replace(',', '.');
  if (input.mode === 'amount')
    return fractional && /^[1-9]\d{0,11}$/.test(text)
      ? quantityForAmount(text, priceOf)
      : undefined;
  const valid = fractional ? /^\d{1,5}(\.\d{1,6})?$/ : /^\d{1,5}$/;
  return valid.test(text) && Number(text) > 0 ? String(Number(text)) : undefined;
}
