import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const period = 30;

export function base32(data: Buffer): string {
  let bits = '';
  for (const byte of data) bits += byte.toString(2).padStart(8, '0');
  return (bits.match(/.{1,5}/g) ?? [])
    .map((chunk) => alphabet[parseInt(chunk.padEnd(5, '0'), 2)] ?? '')
    .join('');
}
/** Kode HOTP enam digit sesuai RFC 4226 untuk satu langkah waktu. */
export function totpAt(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', secret).update(counter).digest();
  const offset = (mac[mac.length - 1] ?? 0) & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
/**
 * Langkah waktu yang cocok dengan kode, atau null. Selisih satu langkah ditoleransi untuk jam
 * ponsel yang meleset. Langkah yang sudah dipakai ditolak agar kode tidak dapat diputar ulang.
 */
export function matchTotp(
  secret: Buffer,
  code: string,
  lastStep: number,
  now = Date.now(),
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / 1000 / period);
  for (const step of [current, current - 1, current + 1]) {
    if (step > lastStep && timingSafeEqual(Buffer.from(totpAt(secret, step)), Buffer.from(code)))
      return step;
  }
  return null;
}
export const newTotpSecret = () => randomBytes(20);
export function totpUri(secret: Buffer, account: string): string {
  const query = new URLSearchParams({ secret: base32(secret), issuer: 'POS UMKM' });
  return `otpauth://totp/${encodeURIComponent('POS UMKM:' + account)}?${query.toString().replaceAll('+', '%20')}`;
}
/** Tanpa I, L, O dan U agar tidak tertukar saat disalin tangan. */
const letters = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newRecoveryCode = () =>
  Array.from(randomBytes(12), (byte) => letters[byte & 31] ?? '')
    .join('')
    .replace(/(.{4})(?=.)/g, '$1-');
export const normalizeRecovery = (code: string) => code.toUpperCase().replace(/[^0-9A-Z]/g, '');
