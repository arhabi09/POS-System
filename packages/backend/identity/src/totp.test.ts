import { describe, expect, it } from 'vitest';
import { base32, matchTotp, newRecoveryCode, normalizeRecovery, totpAt, totpUri } from './totp.js';

const secret = Buffer.from('12345678901234567890');
const at = (seconds: number) => Math.floor(seconds / 30);

describe('TOTP', () => {
  it('cocok dengan vektor uji RFC 6238', () => {
    expect(totpAt(secret, at(59))).toBe('287082');
    expect(totpAt(secret, at(1111111109))).toBe('081804');
    expect(totpAt(secret, at(1234567890))).toBe('005924');
    expect(totpAt(secret, at(2000000000))).toBe('279037');
  });
  it('mentoleransi satu langkah dan menolak kode lama', () => {
    const now = 1_234_567_890_000;
    const step = at(now / 1000);
    expect(matchTotp(secret, totpAt(secret, step), 0, now)).toBe(step);
    expect(matchTotp(secret, totpAt(secret, step - 1), 0, now)).toBe(step - 1);
    expect(matchTotp(secret, totpAt(secret, step + 1), 0, now)).toBe(step + 1);
    expect(matchTotp(secret, totpAt(secret, step - 2), 0, now)).toBeNull();
    expect(matchTotp(secret, 'abcdef', 0, now)).toBeNull();
  });
  it('menolak kode yang sudah dipakai', () => {
    const now = 1_234_567_890_000;
    const step = at(now / 1000);
    expect(matchTotp(secret, totpAt(secret, step), step, now)).toBeNull();
  });
  it('membuat URI dan kode pemulihan yang mudah disalin', () => {
    expect(base32(secret)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(totpUri(secret, 'a@b.id')).toBe(
      'otpauth://totp/POS%20UMKM%3Aa%40b.id?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=POS%20UMKM',
    );
    const code = newRecoveryCode();
    expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
    expect(normalizeRecovery(' ' + code.toLowerCase())).toBe(code.replaceAll('-', ''));
  });
});
