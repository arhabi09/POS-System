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
  'recovery',
  'ticket',
  'secret',
  'current',
  'privateKey',
  'accountNumber',
] as const;

const LOGGED_HEADERS = [
  'user-agent',
  'content-type',
  'content-length',
  'x-client-version',
  'x-client-platform',
  'accept-language',
] as const;

/** Path saja; nilai setiap query parameter diganti agar token di URL tidak tercatat. */
export function redactUrl(url: string): string {
  const queryStart = url.indexOf('?');
  if (queryStart === -1) return url;
  const params = new URLSearchParams(url.slice(queryStart + 1));
  const redacted = [...params.keys()].map((key) => `${encodeURIComponent(key)}=[Redacted]`);
  return `${url.slice(0, queryStart)}?${[...new Set(redacted)].join('&')}`;
}

interface SerializableRequest {
  id: string;
  method?: string;
  url?: string;
  raw?: IncomingMessage;
}

/** Serializer req: hanya header allowlist dan URL tanpa nilai query. */
export function serializeRequest(req: SerializableRequest): Record<string, unknown> {
  const source = req.raw ?? (req as unknown as IncomingMessage);
  const headers: Record<string, string | string[] | undefined> = {};
  for (const name of LOGGED_HEADERS) {
    if (source.headers[name] !== undefined) headers[name] = source.headers[name];
  }
  return {
    id: req.id,
    method: req.method ?? source.method,
    url: redactUrl(req.url ?? source.url ?? ''),
    headers,
  };
}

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
    serializers: { req: serializeRequest, err: serializeError },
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
