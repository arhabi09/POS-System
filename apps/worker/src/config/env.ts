import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).default(30_000),
});

export type WorkerEnv = z.infer<typeof envSchema>;

/** Validasi environment; error menyebut nama setiap variabel yang bermasalah. */
export function loadEnv(source: Record<string, string | undefined>): WorkerEnv {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Konfigurasi environment tidak valid. ${problems}`);
  }
  if (result.data.NODE_ENV === 'production') {
    const url = URL.parse(result.data.DATABASE_URL);
    if (
      !url ||
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname ||
      url.searchParams.getAll('sslmode').join() !== 'verify-full' ||
      url.searchParams.has('ssl')
    )
      throw Error('DATABASE_URL harus menggunakan sslmode=verify-full.');
  }
  return result.data;
}
