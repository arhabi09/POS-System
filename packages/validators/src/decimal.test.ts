import { describe, expect, it } from 'vitest';

import { decimalString, moneyString, quantityString } from './decimal';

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
    expect(decimalString(0).safeParse('12').success).toBe(true);
    expect(decimalString(0).safeParse('12.0').success).toBe(false);
  });
});
