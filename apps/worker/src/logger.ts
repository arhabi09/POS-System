import type { Params } from 'nestjs-pino';

import type { WorkerEnv } from './config/env.js';

/** Field sensitif sesuai Global Constraints. */
const SENSITIVE_FIELDS = [
  'password',
  'pin',
  'token',
  'otp',
  'mfaCode',
  'privateKey',
  'accountNumber',
] as const;

/**
 * Serializer err: hanya tipe, kode (string), pesan, dan stack. Properti lain (mis. `query`,
 * `parameters`, `detail` dari driver database) dapat memuat data pribadi dan tidak dicatat.
 */
export function serializeError(
  err: Error & { type?: unknown; code?: unknown },
): Record<string, unknown> {
  // pino membungkus serializer kustom dengan serializer err standar, sehingga `err` yang
  // diterima sudah berupa objek biasa dengan `type` (bukan `name`).
  return {
    type: typeof err.type === 'string' ? err.type : err.name,
    ...(typeof err.code === 'string' ? { code: err.code } : {}),
    message: err.message,
    stack: err.stack,
  };
}

export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  ...SENSITIVE_FIELDS,
  ...SENSITIVE_FIELDS.map((field) => `*.${field}`),
];

/** Log JSON pino; tanpa pino-http karena worker tidak melayani HTTP. */
export function buildLoggerParams(env: Pick<WorkerEnv, 'LOG_LEVEL'>): Params {
  return {
    pinoHttp: {
      level: env.LOG_LEVEL,
      redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
      serializers: { err: serializeError },
      autoLogging: false,
    },
  };
}
