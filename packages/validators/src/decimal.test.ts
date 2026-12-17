import { describe, expect, it } from 'vitest';

import { decimalString, moneyString, percentString, quantityString } from './decimal';

describe('decimal strings', () => {
  it.each(['15000.0000', '-5', '0', '1.5'])('money accepts %s', (value) => {
    expect(moneyString.safeParse(value).success).toBe(true);
  });

  it.each(['1.00001', '1e3', 'abc', '', ' 1', '1.', '.5', '+1'])('money rejects %j', (value) => {
    expect(moneyString.safeParse(value).success).toBe(false);
  });

  it('quantity allows six fraction digits', () => {
    expect(quantityString.safeParse('1.500000').success).toBe(true);
    expect(quantityString.safeParse('1.5000001').success).toBe(false);
  });

  it('scale zero accepts integers only', () => {
    expect(decimalString(19, 0).safeParse('12').success).toBe(true);
    expect(decimalString(19, 0).safeParse('12.0').success).toBe(false);
  });
});

describe('decimal precision', () => {
  it('limits integer digits to precision minus scale', () => {
    expect(moneyString.safeParse('999999999999999.9999').success).toBe(true);
    expect(moneyString.safeParse('1234567890123456').success).toBe(false);
    expect(percentString.safeParse('100.000000').success).toBe(true);
    expect(percentString.safeParse('1000').success).toBe(false);
    expect(quantityString.safeParse('-9999999999999.5').success).toBe(true);
  });
});
