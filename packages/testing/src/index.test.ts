import { describe, expect, it } from 'vitest';

import { TENANT_A, TENANT_B, changeFixtures } from './index';

describe('fixtures', () => {
  it('has distinct tenants and change cases', () => {
    expect(TENANT_A).not.toBe(TENANT_B);
    expect(changeFixtures.length).toBeGreaterThanOrEqual(3);
  });
});
