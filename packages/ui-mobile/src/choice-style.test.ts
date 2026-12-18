import { it, expect } from 'vitest';
import { mobileTheme } from '@pos/design-tokens';
import { choiceStyle } from './choice-style';
it('menjaga ukuran sentuh dan membedakan pilihan di kedua tema', () => {
  for (const mode of ['light', 'dark'] as const) {
    const theme = mobileTheme(mode);
    const normal = choiceStyle(theme, false, false);
    expect(normal.minHeight).toBeGreaterThanOrEqual(48);
    expect(choiceStyle(theme, true, false).backgroundColor).not.toBe(normal.backgroundColor);
    expect(choiceStyle(theme, false, true).backgroundColor).not.toBe(normal.backgroundColor);
  }
});
