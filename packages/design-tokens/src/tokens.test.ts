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

function luminance(hex: string): number {
  function linear(offset: number) {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
}
it.each(['light', 'dark'] as const)('menjaga kontras teks pada halaman preferensi %s', (mode) => {
  const { colors } = mobileTheme(mode);
  for (const [text, surface] of [
    ['text.primary', 'bg.canvas'],
    ['text.primary', 'bg.surface'],
    ['text.secondary', 'bg.canvas'],
    ['text.secondary', 'bg.surface'],
    ['action.primary', 'bg.canvas'],
    ['action.primary', 'action.secondary'],
    ['text.onPrimary', 'action.primary'],
  ] as const) {
    const a = luminance(colors[text]);
    const b = luminance(colors[surface]);
    expect(
      (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
      text + ' / ' + surface,
    ).toBeGreaterThanOrEqual(4.5);
  }
});
