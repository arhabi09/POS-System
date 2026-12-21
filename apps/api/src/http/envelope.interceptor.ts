import {
  Injectable,
  StreamableFile,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { map, type Observable } from 'rxjs';

export interface PageInfo {
  [key: string]: unknown;
}

/** Hasil controller untuk respons daftar: `{ data: items, page, requestId }`. */
export interface Paged<T> {
  items: T[];
  page: PageInfo;
}

function isPaged(value: unknown): value is Paged<unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    Array.isArray(candidate['items']) &&
    typeof candidate['page'] === 'object' &&
    candidate['page'] !== null
  );
}

/** Membungkus nilai kembalian controller menjadi envelope sukses. */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const { requestId } = http.getRequest<FastifyRequest>().raw;
    const reply = http.getResponse<FastifyReply>();

    return next.handle().pipe(
      map((result: unknown) => {
        // 204 dan 304 tidak boleh membawa body.
        if (reply.statusCode === 204 || reply.statusCode === 304) return undefined;
        if (result instanceof StreamableFile) return result;
        if (isPaged(result)) return { data: result.items, page: result.page, requestId };
        return { data: result ?? null, requestId };
      }),
    );
  }
}
