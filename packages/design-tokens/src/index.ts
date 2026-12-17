import { colorTokens, fontFamily, radius } from './tokens';

export { colorTokens, fontFamily, radius };

export type ColorToken = keyof typeof colorTokens;
export type ThemeName = 'light' | 'dark';

/** Skala spasi kelipatan 4 px sesuai TDD 13. */
export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

function cssName(token: string): string {
  return `--pos-${token.replace(/\./g, '-')}`;
}

/** Deklarasi CSS variable untuk satu tema, untuk dipakai di `:root` atau `[data-theme]`. */
export function toCssVariables(theme: ThemeName): string {
  const colorLines = Object.entries(colorTokens).map(
    ([token, value]) => `${cssName(token)}: ${value[theme]};`,
  );
  const radiusLines = Object.entries(radius).map(
    ([key, value]) => `--pos-radius-${key}: ${String(value)}px;`,
  );
  return [...colorLines, ...radiusLines, `--pos-font-family: '${fontFamily}';`].join('\n');
}

export interface MobileTheme {
  name: ThemeName;
  colors: Record<ColorToken, string>;
  radius: typeof radius;
  spacing: typeof spacing;
  fontFamily: string;
}

/** Objek tema untuk StyleSheet React Native. */
export function mobileTheme(theme: ThemeName): MobileTheme {
  const colors = Object.fromEntries(
    Object.entries(colorTokens).map(([token, value]) => [token, value[theme]]),
  ) as Record<ColorToken, string>;
  return { name: theme, colors, radius, spacing, fontFamily };
}
