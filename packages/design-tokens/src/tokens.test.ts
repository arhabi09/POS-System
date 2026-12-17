import { describe, expect, it } from 'vitest';

import { colorTokens, fontFamily, mobileTheme, radius, spacing, toCssVariables } from './index';

const HEX = /^#[0-9A-F]{6}$/;

describe('design tokens', () => {
  it('contains all 39 color tokens from the design file', () => {
    expect(Object.keys(colorTokens)).toHaveLength(39);
    expect(colorTokens['bg.canvas']).toEqual({ light: '#F5F6FA', dark: '#0E1120' });
    expect(colorTokens['status.offline.soft']).toEqual({ light: '#ECEEF3', dark: '#262B3D' });
  });

  it('has light and dark hex values for every color', () => {
    for (const value of Object.values(colorTokens)) {
      expect(value.light).toMatch(HEX);
      expect(value.dark).toMatch(HEX);
    }
  });

  it('exposes radius, font and a 4 px spacing scale', () => {
    expect(radius).toEqual({ sm: 6, md: 10, lg: 16 });
    expect(fontFamily).toBe('Inter');
    for (const value of Object.values(spacing)) expect(value % 4).toBe(0);
  });

  it('renders css variables per theme', () => {
    const css = toCssVariables('dark');
    expect(css).toContain('--pos-bg-canvas: #0E1120;');
    expect(css).toContain('--pos-chart-1: #9599F7;');
    expect(css).toContain('--pos-radius-md: 10px;');
  });

  it('builds a mobile theme object', () => {
    const theme = mobileTheme('light');
    expect(theme.colors['bg.canvas']).toBe('#F5F6FA');
    expect(theme.radius.lg).toBe(16);
  });
});
