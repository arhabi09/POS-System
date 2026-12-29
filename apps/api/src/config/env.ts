import { isIP } from 'node:net';
import { z } from 'zod';

const network = (value: string) => {
  const [ip = '', bits, extra] = value.split('/');
  const version = isIP(ip);
  return (
    version > 0 &&
    extra === undefined &&
    (bits === undefined ||
      (/^\d{1,3}$/.test(bits) && Number(bits) > 0 && Number(bits) <= (version === 4 ? 32 : 128)))
  );
};

const networks = z
  .string()
  .transform((value) => (value === 'none' ? [] : value.split(',').map((item) => item.trim())))
  .refine((items) => items.every(network), 'Isi IP atau CIDR dipisah koma, atau none.')
  .optional();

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
  /**
   * Alamat proxy tepercaya (IP atau CIDR, dipisah koma), atau `none` bila API menerima klien langsung.
   * Tanpa ini setiap pengunjung di belakang proxy terbaca sebagai satu alamat.
   */
  TRUST_PROXY: networks,
  /** Konsol ditutup bila UUID pemilik belum dipasang. */
  CMS_OWNER_ID: z
    .uuid()
    .transform((id) => id.toLowerCase())
    .optional(),
  /** Alamat yang boleh membuka konsol platform. Kosong berarti tidak dibatasi alamat. */
  ADMIN_ALLOWED_IPS: networks,
  /** Kunci AES-256 untuk rahasia autentikator, 32 byte dalam hex. */
  MFA_ENCRYPTION_KEY: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .optional(),
  /** Batas request per menit. */
  RATE_LIMIT_PER_IP: z.coerce.number().int().min(1).default(1200),
  RATE_LIMIT_PER_SESSION: z.coerce.number().int().min(1).default(300),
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
    if (!result.data.TRUST_PROXY)
      throw Error('TRUST_PROXY wajib diisi dengan alamat proxy HTTPS, atau none.');
    if (!result.data.MFA_ENCRYPTION_KEY) throw Error('MFA_ENCRYPTION_KEY wajib diisi.');
  }
  return result.data;
}
