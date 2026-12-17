import { describe, expect, it } from 'vitest';

import {
  DECIMAL_SCALE,
  DEFAULT_LOCALE,
  HEADERS,
  SUPPORTED_LOCALES,
  THEME_PREFERENCES,
} from './index';

describe('constants', () => {
  it('default locale is supported', () => {
    expect(SUPPORTED_LOCALES).toContain(DEFAULT_LOCALE);
    expect(DEFAULT_LOCALE).toBe('id');
  });

  it('exposes standard headers from TDD 05', () => {
    expect(HEADERS.idempotencyKey).toBe('Idempotency-Key');
    expect(HEADERS.correlationId).toBe('X-Correlation-Id');
  });

  it('exposes decimal scales from database conventions', () => {
    expect(DECIMAL_SCALE).toEqual({ money: 4, unitCost: 6, quantity: 6, percent: 6 });
    expect(THEME_PREFERENCES).toEqual(['light', 'dark', 'system']);
  });
});
