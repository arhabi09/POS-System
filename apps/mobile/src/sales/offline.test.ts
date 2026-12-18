import { describe, expect, it } from 'vitest';
import { canSell, localAvailable } from './offline';

describe('localAvailable', () => {
  it('subtracts unsynced local sales from the last server snapshot', () => {
    const available = localAvailable(
      [{ variant: 'v1', available: '10' }],
      [
        { variant: 'v1', quantity: '3' },
        { variant: 'v1', quantity: '2' },
        { variant: 'v2', quantity: '1' },
      ],
    );
    expect(available('v1')).toBe(5);
    expect(available('v2')).toBeUndefined();
  });
});

describe('canSell', () => {
  it('allows online sessions and offline sessions inside their 24 hour window', () => {
    expect(canSell(undefined, 1000)).toBe(true);
    expect(canSell(2000, 1000)).toBe(true);
    expect(canSell(1000, 1000)).toBe(false);
  });
});
