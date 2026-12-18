import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ThemeStyles } from './index';
import { colorTokens } from '@pos/design-tokens';

it('menyediakan kedua tema untuk halaman dan pratinjau', () => {
  const css = renderToStaticMarkup(<ThemeStyles />);
  for (const theme of ['light', 'dark'] as const) {
    expect(css).toContain(`[data-theme="${theme}"]`);
    expect(css).toContain(colorTokens['bg.canvas'][theme]);
  }
});
