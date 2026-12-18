export type Remembered = { code: string; name: string };

interface Store {
  getItemSync(key: string): string | null;
}
/** Kasir terakhir di perangkat ini, untuk kartu "Dina Pratiwi · K-012 · Ganti". Bukan rahasia. */
export const LAST_CASHIER = 'pos.cashier.last';
export const lockKey = (code: string) => `pos.cashier.locked.${code}`;

export function readRemembered(store: Store): Remembered | undefined {
  try {
    const value = JSON.parse(store.getItemSync(LAST_CASHIER) ?? 'null') as Remembered | null;
    return value && typeof value.code === 'string' && typeof value.name === 'string'
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}
/** Batas waktu kunci PIN yang dicatat setelah server membalas 423; kedaluwarsa diabaikan. */
export function readLock(store: Store, code: string | undefined, now = Date.now()) {
  if (!code) return undefined;
  const until = Number(store.getItemSync(lockKey(code)));
  return until > now ? until : undefined;
}

/** Sisa waktu kunci dalam format mm:ss. */
export function remaining(until: number, now: number) {
  const s = Math.max(0, Math.ceil((until - now) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
