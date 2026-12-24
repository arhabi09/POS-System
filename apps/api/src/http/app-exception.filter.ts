import {
  Catch,
  HttpException,
  Inject,
  Optional,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { AppError, type ErrorDetails, type ErrorKind } from '@pos/backend-shared-kernel';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { PinoLogger } from 'nestjs-pino';

/** Pencatat error server opsional. Hanya menerima asal error, bukan pesan atau isi permintaan. */
export const ERROR_SINK = Symbol('ERROR_SINK');
export type ErrorSink = (error: {
  method: string;
  route: string;
  kind: string;
  request: string;
}) => void;

/** Nama error yang aman disimpan: kode singkat atau nama kelas, tidak pernah pesannya. */
export function errorKind(error: unknown): string {
  const { code, name } = (typeof error === 'object' && error !== null ? error : {}) as {
    code?: unknown;
    name?: unknown;
  };
  for (const value of [code, name])
    if (typeof value === 'string' && /^\w{3,60}$/.test(value)) return value;
  return 'Error';
}

const STATUS_BY_KIND: Record<ErrorKind, number> = {
  validation: 400,
  authorization: 403,
  not_found: 404,
  conflict: 409,
  domain: 422,
  external_service: 502,
  infrastructure: 503,
};

interface MappedError {
  status: number;
  code: string;
  message: string;
  details: ErrorDetails;
}

const INTERNAL: MappedError = {
  status: 500,
  code: 'INTERNAL_ERROR',
  message: 'Terjadi kesalahan pada server.',
  details: null,
};

/** Error Fastify (parser body, batas ukuran) membawa `statusCode` dan `code` FST_*. */
function readFastifyError(exception: unknown): { status: number; code: string } | null {
  if (typeof exception !== 'object' || exception === null) return null;
  const { statusCode, code } = exception as { statusCode?: unknown; code?: unknown };
  if (typeof statusCode !== 'number' || typeof code !== 'string') return null;
  return { status: statusCode, code };
}

function mapHttpStatus(status: number, code: string | null, message: string): MappedError {
  if (status === 404) {
    return { status, code: 'ROUTE_NOT_FOUND', message: 'Route tidak ditemukan.', details: null };
  }
  if (status === 413) {
    return {
      status,
      code: 'REQUEST_TOO_LARGE',
      message: 'Ukuran body request melebihi batas.',
      details: null,
    };
  }
  if (status === 400 && code !== null && /^FST_ERR_CTP_(INVALID_JSON|EMPTY_JSON)/.test(code)) {
    return {
      status,
      code: 'VALIDATION_INVALID_JSON',
      message: 'Body request bukan JSON yang valid.',
      details: null,
    };
  }
  if (status >= 500) return INTERNAL;
  return { status, code: `HTTP_${String(status)}`, message, details: null };
}

export function mapException(exception: unknown): MappedError {
  if (exception instanceof AppError) {
    return {
      status: STATUS_BY_KIND[exception.kind],
      code: exception.code,
      message: exception.message,
      details: exception.details,
    };
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const message = status < 500 ? exception.message : INTERNAL.message;
    // Nest membungkus JSON rusak dari Fastify sebagai BadRequestException tanpa kode FST.
    const cause = readFastifyError(exception.cause);
    return mapHttpStatus(status, cause?.code ?? null, message);
  }
  const fastifyError = readFastifyError(exception);
  if (fastifyError !== null && fastifyError.status >= 400 && fastifyError.status < 600) {
    return mapHttpStatus(
      fastifyError.status,
      fastifyError.code,
      exception instanceof Error ? exception.message : INTERNAL.message,
    );
  }
  return INTERNAL;
}

/** Memetakan semua error ke envelope `{ error: { code, message, details }, requestId }`. */
@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  constructor(
    private readonly logger: PinoLogger,
    @Optional() @Inject(ERROR_SINK) private readonly sink?: ErrorSink,
  ) {
    this.logger.setContext(AppExceptionFilter.name);
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    const mapped = mapException(exception);
    const { requestId } = request.raw;
    // requestId dan correlationId sudah ikut di log lewat konteks request pino-http.
    const logFields = { code: mapped.code, status: mapped.status };

    if (mapped.status >= 500) {
      this.logger.error({ ...logFields, err: exception }, 'Request gagal dengan error server');
      this.sink?.({
        method: request.method,
        route: request.routeOptions.url ?? '-',
        kind: errorKind(exception),
        request: requestId,
      });
    } else {
      this.logger.warn(logFields, 'Request ditolak dengan error klien');
    }

    void reply.status(mapped.status).send({
      error: { code: mapped.code, message: mapped.message, details: mapped.details },
      requestId,
    });
  }
}
