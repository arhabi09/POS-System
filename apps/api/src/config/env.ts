import { z } from 'zod';

const envSchema = z.object({
  BILLING_CONFIRMATION_TOKEN: z.string().min(32).optional(),
  AUTH_SECRET: z.string().min(32).optional(),
  AUTH_PRIVATE_KEY: z.string().optional(),
  SMTP_URL: z.string().optional(),
  SMTP_FROM: z.email().optional(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  APP_VERSION: z.string().min(1).default('0.0.0'),
});

export type ApiEnv = z.infer<typeof envSchema>;

/** Validasi environment; error menyebut nama setiap variabel yang bermasalah. */
export function loadEnv(source: Record<string, string | undefined>): ApiEnv {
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
    if (URL.parse(result.data.REDIS_URL)?.protocol !== 'rediss:')
      throw Error('REDIS_URL harus menggunakan rediss.');
  }
  return result.data;
}
