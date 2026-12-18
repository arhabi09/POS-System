/** Bahasa antarmuka. Indonesia adalah default sesuai NFR-06. */
export const SUPPORTED_LOCALES = ['id', 'en'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'id';

/** Pilihan tema per pengguna atau per perangkat sesuai TDD 13. */
export const THEME_PREFERENCES = ['light', 'dark', 'system'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

/** Header standar sesuai TDD 05. */
export const HEADERS = {
  authorization: 'Authorization',
  idempotencyKey: 'Idempotency-Key',
  correlationId: 'X-Correlation-Id',
  requestId: 'X-Request-Id',
  clientVersion: 'X-Client-Version',
  clientPlatform: 'X-Client-Platform',
  deviceId: 'X-Device-Id',
  acceptLanguage: 'Accept-Language',
} as const;

/** Jumlah digit pecahan sesuai konvensi database. */
export const DECIMAL_SCALE = {
  money: 4,
  unitCost: 6,
  quantity: 6,
  percent: 6,
} as const;

/** Jumlah digit total sesuai tipe NUMERIC di konvensi database. */
export const DECIMAL_PRECISION = {
  money: 19,
  unitCost: 19,
  quantity: 19,
  percent: 9,
} as const;

export const LANGUAGE_NAMES = { id: 'Bahasa Indonesia', en: 'English' } as const;
export const DISPLAY_TEXT = {
  id: {
    title: 'Preferensi tampilan',
    theme: 'Tema',
    light: 'Terang',
    dark: 'Gelap',
    system: 'Ikuti sistem',
    language: 'Bahasa',
    saved: 'Tersimpan otomatis',
    error: 'Pilihan tidak dapat disimpan.',
    terminal: 'Kasir',
    dashboard: 'Dashboard',
    hint: 'Sesuaikan tampilan dan bahasa di perangkat ini.',
  },
  en: {
    title: 'Display preferences',
    theme: 'Theme',
    light: 'Light',
    dark: 'Dark',
    system: 'Use system',
    language: 'Language',
    saved: 'Saved automatically',
    error: 'Unable to save preferences.',
    terminal: 'Register',
    dashboard: 'Dashboard',
    hint: 'Choose the appearance and language for this device.',
  },
} as const;

export interface DisplayPreferences {
  theme: ThemePreference;
  locale: Locale;
}
export const PREFERENCE_KEY = 'pos.display.v1';
/** Abaikan nilai lama atau rusak saat membuka penyimpanan lokal. */
export function readPreferences(raw: string | null): DisplayPreferences {
  let value: unknown;
  try {
    value = JSON.parse(raw ?? 'null');
  } catch {
    value = null;
  }
  const data = value && typeof value === 'object' ? value : {};
  return {
    theme: THEME_PREFERENCES.find((theme) => 'theme' in data && data.theme === theme) ?? 'system',
    locale:
      SUPPORTED_LOCALES.find((locale) => 'locale' in data && data.locale === locale) ??
      DEFAULT_LOCALE,
  };
}
