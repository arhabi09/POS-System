import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DestinationStream } from 'pino';
import type { Params } from 'nestjs-pino';
import type { Options } from 'pino-http';

import type { ApiEnv } from '../config/env.js';

/** Field sensitif sesuai Global Constraints; header authorization dan cookie ikut di-redact. */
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
  'res.headers["set-cookie"]',
  ...SENSITIVE_FIELDS,
  ...SENSITIVE_FIELDS.map((field) => `*.${field}`),
];

/** Konfigurasi nestjs-pino. Body request tidak pernah dicatat. */
export function buildLoggerParams(
  env: Pick<ApiEnv, 'LOG_LEVEL'>,
  stream?: DestinationStream,
): Params {
  const options: Options = {
    level: env.LOG_LEVEL,
    redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
    genReqId: (req: IncomingMessage) => req.requestId,
    customProps: (req: IncomingMessage) => ({
      requestId: req.requestId,
      correlationId: req.correlationId,
    }),
    customLogLevel: (_req: IncomingMessage, res: ServerResponse, error?: Error) => {
      if (error || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
  };
  return { pinoHttp: stream ? [options, stream] : options };
}
