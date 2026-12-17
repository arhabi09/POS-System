import { DECIMAL_SCALE } from '@pos/constants';
import Decimal from 'decimal.js';

const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export class InsufficientPaymentError extends Error {
  readonly code = 'SALES_INSUFFICIENT_PAYMENT';

  constructor(
    readonly totalDue: string,
    readonly tendered: string,
  ) {
    super('Pembayaran kurang dari total tagihan.');
    this.name = 'InsufficientPaymentError';
  }
}

export class InvalidAmountError extends Error {
  readonly code = 'VALIDATION_INVALID_AMOUNT';

  constructor(readonly value: string) {
    super(`Nominal tidak valid: ${value}`);
    this.name = 'InvalidAmountError';
  }
}

const DECIMAL_PATTERN = /^-?\d+(\.\d+)?$/;

/** Menolak notasi yang diterima decimal.js tetapi bukan nominal, seperti NaN, Infinity, hex dan eksponen. */
function parseAmount(value: string): Decimal {
  if (!DECIMAL_PATTERN.test(value)) throw new InvalidAmountError(value);
  return new Money(value);
}

/** Membulatkan nominal ke 4 digit dengan pembulatan setengah ke atas. */
export function roundMoney(value: string): string {
  return parseAmount(value).toFixed(DECIMAL_SCALE.money, Decimal.ROUND_HALF_UP);
}

/** Menghitung kembalian tunai. Menolak pembayaran yang kurang dari total. */
export function calculateChange(totalDue: string, tendered: string): string {
  const change = parseAmount(tendered).minus(parseAmount(totalDue));
  if (change.isNegative()) {
    throw new InsufficientPaymentError(totalDue, tendered);
  }
  return change.toFixed(DECIMAL_SCALE.money, Decimal.ROUND_HALF_UP);
}
