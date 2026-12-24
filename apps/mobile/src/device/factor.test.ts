import { expect, it, vi } from 'vitest';
vi.mock('expo', () => ({ requireNativeModule: () => ({}) }));
const { Denied, Unreachable, factor, retryable } = await import('../terminal');

it('membedakan kode autentikator dan kode pemulihan', () => {
  expect(factor(' 123456 ')).toEqual({ code: '123456' });
  expect(factor('7KQ4-9XWD-2MPL')).toEqual({ recovery: '7KQ4-9XWD-2MPL' });
});
it('tiket dibuang hanya saat server menyatakan habis', () => {
  expect(retryable(new Denied(401, 'Kode tidak cocok. Sisa 2 percobaan.'))).toBe(true);
  expect(retryable(new Unreachable('Tidak terhubung'))).toBe(true);
  expect(retryable(new Denied(429, 'Terlalu banyak percobaan.'))).toBe(true);
  expect(retryable(new Denied(401, 'Kode tidak cocok. Sisa 0 percobaan.'))).toBe(false);
  expect(retryable(new Denied(401, 'Waktu verifikasi habis. Masuk ulang.'))).toBe(false);
});
