/**
 * Menormalkan nomor telepon Indonesia ke format E.164 `+62…`.
 * Menerima awalan `0`, `62` atau `+62` dengan spasi, strip atau tanda kurung.
 * Mengembalikan `null` bila bukan nomor Indonesia yang masuk akal.
 */
export function normalizeIndonesianPhone(input: string): string | null {
  const trimmed = input.trim();
  if (!/^\+?[\d\s()-]+$/.test(trimmed)) return null;

  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.startsWith('+') && !digits.startsWith('62')) return null;
  let national: string;
  if (digits.startsWith('62')) {
    national = digits.slice(2);
  } else if (digits.startsWith('0')) {
    national = digits.slice(1);
  } else {
    return null;
  }

  const e164 = `62${national}`;
  if (national.startsWith('0') || e164.length < 11 || e164.length > 15) return null;
  return `+${e164}`;
}
