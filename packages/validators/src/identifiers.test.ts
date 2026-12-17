import { describe, expect, it } from 'vitest';

import { businessDateSchema, skuSchema, uuidV7Schema } from './identifiers';

describe('identifiers', () => {
  it('accepts uuid v7 and rejects v4', () => {
    expect(uuidV7Schema.safeParse('01936f3c-7b2a-7cc4-8a9e-3f1c2b4d5e6f').success).toBe(true);
    expect(uuidV7Schema.safeParse('9b2f1c6e-4d3a-4f8b-9c1d-2e3f4a5b6c7d').success).toBe(false);
  });

  it('validates calendar business dates', () => {
    expect(businessDateSchema.safeParse('2026-12-17').success).toBe(true);
    expect(businessDateSchema.safeParse('2028-02-29').success).toBe(true);
    expect(businessDateSchema.safeParse('2026-02-30').success).toBe(false);
    expect(businessDateSchema.safeParse('2026-13-01').success).toBe(false);
    expect(businessDateSchema.safeParse('17-12-2026').success).toBe(false);
  });

  it('validates sku', () => {
    expect(skuSchema.safeParse('SKU-001.a_b').success).toBe(true);
    expect(skuSchema.safeParse('').success).toBe(false);
    expect(skuSchema.safeParse('a b').success).toBe(false);
    expect(skuSchema.safeParse('x'.repeat(65)).success).toBe(false);
  });
});

describe('business date range', () => {
  it('handles leap years without Date and rejects implausible years', () => {
    expect(businessDateSchema.safeParse('2000-02-29').success).toBe(true);
    expect(businessDateSchema.safeParse('2100-02-29').success).toBe(false);
    expect(businessDateSchema.safeParse('0012-01-01').success).toBe(false);
    expect(businessDateSchema.safeParse('1899-12-31').success).toBe(false);
  });
});
