/** Batas waktu tiap cek kesehatan. */
export const CHECK_TIMEOUT_MS = 2_000;

export type HealthCheck = () => Promise<void>;
export type HealthChecks = Record<string, HealthCheck>;

export const HEALTH_CHECKS = Symbol('HEALTH_CHECKS');
export const HEALTH_VERSION = Symbol('HEALTH_VERSION');

/** Menolak bila `check` gagal atau belum selesai dalam `timeoutMs`. */
export async function runCheck(check: HealthCheck, timeoutMs = CHECK_TIMEOUT_MS): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Cek melewati batas waktu ${String(timeoutMs)} ms`));
    }, timeoutMs);
  });
  try {
    await Promise.race([check(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
