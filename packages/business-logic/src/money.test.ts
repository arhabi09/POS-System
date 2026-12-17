import { changeFixtures } from '@pos/testing';
import { describe, expect, it } from 'vitest';

import { InsufficientPaymentError, InvalidAmountError, calculateChange, roundMoney } from './money';

describe('calculateChange', () => {
  it.each(changeFixtures)('$name', ({ totalDue, tendered, expected }) => {
    expect(calculateChange(totalDue, tendered)).toBe(expected);
  });

  it('rejects payment below the total', () => {
    expect(() => calculateChange('15000', '14999.9999')).toThrow(InsufficientPaymentError);
    try {
      calculateChange('15000', '10000');
    } catch (error) {
      expect(error).toBeInstanceOf(InsufficientPaymentError);
      expect((error as InsufficientPaymentError).code).toBe('SALES_INSUFFICIENT_PAYMENT');
    }
  });
});

describe('roundMoney', () => {
  it('rounds half up to four digits', () => {
    expect(roundMoney('1.00005')).toBe('1.0001');
    expect(roundMoney('1.00004')).toBe('1.0000');
    expect(roundMoney('-1.00005')).toBe('-1.0001');
  });
});

describe('invalid amounts', () => {
  it.each([
    ['NaN', '100'],
    ['100', 'Infinity'],
    ['0x10', '100'],
    ['1e3', '2000'],
  ])('rejects %s / %s', (totalDue, tendered) => {
    expect(() => calculateChange(totalDue, tendered)).toThrow(InvalidAmountError);
  });
});
