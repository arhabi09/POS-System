import { describe, expect, it } from 'vitest';

import { normalizeIndonesianPhone } from './phone';

describe('normalizeIndonesianPhone', () => {
  it.each([
    ['0812-3456-7890', '+6281234567890'],
    ['6281234567890', '+6281234567890'],
    ['+62 812 3456 7890', '+6281234567890'],
  ])('normalizes %s', (input, expected) => {
    expect(normalizeIndonesianPhone(input)).toBe(expected);
  });

  it.each(['12345', '', '+1 202 555 0100', '0812', '08123456789012345'])('rejects %j', (input) => {
    expect(normalizeIndonesianPhone(input)).toBeNull();
  });
});

describe('plus prefix', () => {
  it('rejects a plus sign not followed by 62', () => {
    expect(normalizeIndonesianPhone('+0812-3456-7890')).toBeNull();
  });
});
