import { it, expect } from 'vitest';
import { sectionsFor, needsNetwork } from './mobile-policy.js';
it('menolak akses bawaan Admin dan membatasi izin staf', () => {
  expect(sectionsFor(false, [], ['reports.profit'])).toEqual([]);
  expect(sectionsFor(false, ['stock', 'profit'], ['inventory.read'])).toEqual(['stock']);
  expect(sectionsFor(true, [], ['inventory.read', 'sales.create'])).toContain('sales');
});
it('Free dan Lite tidak mendapat PIN offline', () => {
  expect(needsNetwork('unknown', false)).toBe(true);
  expect(needsNetwork('Lite', false)).toBe(true);
  expect(needsNetwork('Starter', true)).toBe(true);
  expect(needsNetwork('Starter', false)).toBe(false);
});
