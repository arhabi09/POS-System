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
      autoLogging: false,
    },
  };
}
