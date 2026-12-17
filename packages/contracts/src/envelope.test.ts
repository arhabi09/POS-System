import { describe, expect, it } from 'vitest';

import { dataEnvelope, errorEnvelopeSchema, pageEnvelope } from './envelope';
import { healthResponseSchema } from './health';

describe('envelopes', () => {
  const health = { status: 'ok', checks: { postgres: 'up', redis: 'up' }, version: '0.0.0' };

  it('accepts a data envelope', () => {
    expect(
      dataEnvelope(healthResponseSchema).safeParse({ data: health, requestId: 'r1' }).success,
    ).toBe(true);
  });

  it('rejects a success field', () => {
    const parsed = dataEnvelope(healthResponseSchema).safeParse({
      success: true,
      data: health,
      requestId: 'r1',
    });
    expect(parsed.success).toBe(false);
  });

  it('accepts a page envelope', () => {
    const schema = pageEnvelope(healthResponseSchema);
    expect(
      schema.safeParse({
        data: [health],
        page: { nextCursor: null, hasMore: false },
        requestId: 'r1',
      }).success,
    ).toBe(true);
  });

  it('accepts the TDD 05 error example', () => {
    const body = {
      error: {
        code: 'INVENTORY_INSUFFICIENT_STOCK',
        message: 'Stok toko tidak mencukupi.',
        details: { requested: 10 },
      },
      requestId: 'r1',
    };
    expect(errorEnvelopeSchema.safeParse(body).success).toBe(true);
    expect(errorEnvelopeSchema.safeParse({ ...body, success: false }).success).toBe(false);
  });
});

describe('forward compatibility', () => {
  it('accepts additive top-level fields from newer servers', () => {
    const health = { status: 'ok', checks: {}, version: '1' };
    expect(
      dataEnvelope(healthResponseSchema).safeParse({ data: health, requestId: 'r', meta: {} })
        .success,
    ).toBe(true);
  });
});
