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
