import { describe, expect, it } from 'vitest';

import { fontSize, fontWeight, mobileTheme, motion, shadow, toCssVariables } from './index';

describe('typography, shadow and motion', () => {
  it('has a type scale from xs to 3xl based on the design file', () => {
    expect(Object.keys(fontSize)).toEqual(['xs', 'sm', 'md', 'base', 'lg', 'xl', '2xl', '3xl']);
    expect(fontSize.base).toBe(14);
    expect(fontWeight).toEqual({
      regular: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
      extrabold: 800,
    });
  });

  it('has shadows per theme', () => {
    expect(shadow.lg.light).toEqual({ x: 0, y: 16, blur: 40, color: '#0E112040' });
    expect(shadow.sm.dark.color).toMatch(/^#[0-9A-F]{8}$/);
  });

  it('has motion durations with a reduced option', () => {
    expect(motion.duration.normal).toBeGreaterThan(motion.duration.fast);
    expect(motion.reduced.duration).toBe(0);
  });

  it('emits css variables and a mobile theme for the new groups', () => {
    const css = toCssVariables('light');
    expect(css).toContain('--pos-font-size-base: 14px;');
    expect(css).toContain('--pos-shadow-lg: 0px 16px 40px #0E112040;');
    expect(css).toContain('--pos-duration-fast: 120ms;');
    expect(mobileTheme('dark').fontSize.xl).toBe(18);
  });
});
