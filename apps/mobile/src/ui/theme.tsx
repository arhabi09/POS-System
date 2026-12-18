import { createContext, use, type ReactNode } from 'react';
import { mobileTheme, type MobileTheme } from '@pos/design-tokens';

export type Colors = MobileTheme['colors'];
export type Color = keyof Colors;
export type Ui = {
  c: Colors;
  mode: 'light' | 'dark';
  locale: 'id' | 'en';
  tr: (id: string, en: string) => string;
};
const UiContext = createContext<Ui | null>(null);

export function UiProvider({
  mode,
  locale,
  children,
}: {
  mode: 'light' | 'dark';
  locale: 'id' | 'en';
  children: ReactNode;
}) {
  const value: Ui = {
    c: mobileTheme(mode).colors,
    mode,
    locale,
    tr: (id, en) => (locale === 'id' ? id : en),
  };
  return <UiContext value={value}>{children}</UiContext>;
}
export function useUi(): Ui {
  const ui = use(UiContext);
  if (!ui) throw new Error('UiProvider belum dipasang.');
  return ui;
}

/** Ketebalan huruf desain dipetakan ke keluarga Inter yang dimuat di _layout. */
export const font = {
  400: 'Inter',
  500: 'InterMedium',
  600: 'InterSemiBold',
  700: 'InterBold',
  800: 'InterExtraBold',
} as const;
