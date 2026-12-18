let last = 0;
let counter = 0;
function random(n: number): Uint8Array {
  const out = new Uint8Array(n);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) return c.getRandomValues(out);
  for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}
const hex = (b: number) => b.toString(16).padStart(2, '0');

/** UUID v7: 48 bit waktu milidetik, penghitung 12 bit agar urut dalam milidetik yang sama, sisanya acak. */
export function uuidv7(): string {
  const now = Date.now();
  if (now === last) counter += 1;
  else {
    last = now;
    counter = 0;
  }
  const b = random(16);
  const time = now.toString(16).padStart(12, '0');
  b[6] = 0x70 | ((counter >> 8) & 0x0f);
  b[7] = counter & 0xff;
  b[8] = 0x80 | ((b[8] ?? 0) & 0x3f);
  const rest = Array.from(b.slice(6), hex).join('');
  return `${time.slice(0, 8)}-${time.slice(8)}-${rest.slice(0, 4)}-${rest.slice(4, 8)}-${rest.slice(8, 20)}`;
}
