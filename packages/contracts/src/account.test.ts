import { expect, it } from 'vitest';
import { mfaVerifySchema, weakPin } from './account.js';

it('menolak PIN berulang dan berurutan, menerima PIN lain', () => {
  for (const pin of ['000000', '121212', '456456', '123456', '654321', '890123', '210987'])
    expect(weakPin(pin), pin).toBe(true);
  for (const pin of ['582031', '812739', '112358', '123457', '100000'])
    expect(weakPin(pin), pin).toBe(false);
});
it('langkah kedua menerima tepat satu bukti', () => {
  const ticket = 'a'.repeat(43);
  expect(mfaVerifySchema.safeParse({ ticket, code: '123456' }).success).toBe(true);
  expect(mfaVerifySchema.safeParse({ ticket, recovery: 'AAAA-BBBB-CCCC' }).success).toBe(true);
  expect(mfaVerifySchema.safeParse({ ticket }).success).toBe(false);
  expect(mfaVerifySchema.safeParse({ ticket, code: '123456', recovery: 'A' }).success).toBe(false);
});
