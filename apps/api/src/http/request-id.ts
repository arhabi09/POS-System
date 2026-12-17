import type { IncomingMessage } from 'node:http';

import { UuidV7Generator } from '@pos/backend-shared-kernel';
import { HEADERS } from '@pos/constants';
import type { FastifyReply, FastifyRequest } from 'fastify';

declare module 'node:http' {
  interface IncomingMessage {
    /** UUID v7 yang dibuat server untuk setiap request. */
    requestId: string;
    /** Dari header klien bila UUID valid dan ≤128 karakter, selain itu sama dengan requestId. */
    correlationId: string;
  }
}

const MAX_CORRELATION_ID_LENGTH = 128;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const idGenerator = new UuidV7Generator();

/**
 * Dipakai sebagai `genReqId` Fastify. Berjalan sebelum hook dan parser apa pun sehingga
 * request yang gagal lebih awal (404, JSON rusak, body terlalu besar) tetap punya id.
 */
export function assignRequestIds(raw: IncomingMessage): string {
  const requestId = idGenerator.next();
  const header = raw.headers[HEADERS.correlationId.toLowerCase()];
  const correlationId =
    typeof header === 'string' &&
    header.length <= MAX_CORRELATION_ID_LENGTH &&
    UUID_PATTERN.test(header)
      ? header
      : requestId;
  raw.requestId = requestId;
  raw.correlationId = correlationId;
  return requestId;
}

/** Hook `onRequest`: memasang header respons agar ikut terkirim pada respons error. */
export function requestIdHook(
  request: FastifyRequest,
  reply: FastifyReply,
  done: (error?: Error) => void,
): void {
  void reply.header(HEADERS.requestId, request.raw.requestId);
  void reply.header(HEADERS.correlationId, request.raw.correlationId);
  done();
}
