import { uuidV7Schema } from '@pos/validators';
import { describe, expect, it } from 'vitest';

import { FixedClock, SystemClock } from './clock.js';
import { UuidV7Generator } from './id-generator.js';

describe('clock', () => {
  it('fixed clock advances deterministically', () => {
    const clock = new FixedClock(new Date('2026-12-17T03:00:00Z'));
    clock.advance(60_000);
    expect(clock.now().toISOString()).toBe('2026-12-17T03:01:00.000Z');
  });

  it('system clock returns the current time', () => {
    const before = Date.now();
    expect(new SystemClock().now().getTime()).toBeGreaterThanOrEqual(before);
  });
});

describe('id generator', () => {
  it('generates ordered uuid v7 values', () => {
    const generator = new UuidV7Generator();
    const ids = Array.from({ length: 50 }, () => generator.next());
    for (const id of ids) expect(uuidV7Schema.safeParse(id).success).toBe(true);
    expect([...ids].sort()).toEqual(ids);
  });
});
