/**
 * Tipografi, bayangan dan gerak sesuai TDD 13. Berkas POS.pen tidak menyimpan kelompok ini
 * sebagai variabel, jadi nilainya diambil dari ukuran dan efek yang paling sering dipakai di desain.
 */

/** Ukuran huruf dalam px. 14 adalah ukuran teks paling umum di desain. */
export const fontSize = {
  xs: 11,
  sm: 12,
  md: 13,
  base: 14,
  lg: 16,
  xl: 18,
  '2xl': 22,
  '3xl': 28,
} as const;

export const fontWeight = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800,
} as const;

/** Nominal memakai angka tabular agar kolom angka sejajar. */
export const numericFontVariant = 'tabular-nums';

export interface ShadowValue {
  x: number;
  y: number;
  blur: number;
  color: string;
}

/** Bayangan dari desain. Tema gelap memakai hitam lebih pekat agar tetap terlihat di latar gelap. */
export const shadow = {
  sm: {
    light: { x: 0, y: 4, blur: 12, color: '#0E11201F' },
    dark: { x: 0, y: 4, blur: 12, color: '#00000066' },
  },
  md: {
    light: { x: 0, y: 8, blur: 24, color: '#0E11201F' },
    dark: { x: 0, y: 8, blur: 24, color: '#00000073' },
  },
  lg: {
    light: { x: 0, y: 16, blur: 40, color: '#0E112040' },
    dark: { x: 0, y: 16, blur: 40, color: '#00000099' },
  },
} as const satisfies Record<string, { light: ShadowValue; dark: ShadowValue }>;

export const motion = {
  duration: { fast: 120, normal: 200, slow: 320 },
  easing: { standard: 'cubic-bezier(0.2, 0, 0, 1)' },
  /** Dipakai bila pengguna memilih kurangi gerakan. */
  reduced: { duration: 0 },
} as const;
