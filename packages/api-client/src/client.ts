import { HEADERS, type Locale } from '@pos/constants';
import { dataEnvelope, errorEnvelopeSchema, pageEnvelope, type PageInfo } from '@pos/contracts';
import type { z } from 'zod';

import { ApiError, CLIENT_ERROR_CODES } from './api-error';

export interface ApiClientOptions {
  baseUrl: string;
  platform: 'web' | 'pos';
  clientVersion: string;
  getLocale: () => Locale;
  getAccessToken?: () => string | null;
  fetch?: typeof fetch;
  /** Jumlah percobaan ulang untuk kegagalan jaringan dan 502/503/504. Default 2. */
  retries?: number;
  /** Jeda dasar antar percobaan, dikalikan nomor percobaan. Default 300 ms. */
  retryDelayMs?: number;
  generateId?: () => string;
}

export interface RequestOptions {
  /** Dipakai bila pemanggil ingin mengendalikan kunci, misalnya transaksi offline. */
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface Page<T> {
  data: T[];
  page: PageInfo;
}

export interface ApiClient {
  get<S extends z.ZodType>(path: string, schema: S, options?: RequestOptions): Promise<z.infer<S>>;
  getPage<S extends z.ZodType>(
    path: string,
    item: S,
    options?: RequestOptions,
  ): Promise<Page<z.infer<S>>>;
  post<S extends z.ZodType>(
    path: string,
    body: unknown,
    schema: S,
    options?: RequestOptions,
  ): Promise<z.infer<S>>;
  patch<S extends z.ZodType>(
    path: string,
    body: unknown,
    schema: S,
    options?: RequestOptions,
  ): Promise<z.infer<S>>;
}

const RETRYABLE_STATUS = new Set([502, 503, 504]);

type Method = 'GET' | 'POST' | 'PATCH';

export function createApiClient(options: ApiClientOptions): ApiClient {
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  const retries = options.retries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 300;
  const generateId = options.generateId ?? (() => crypto.randomUUID());

  async function send(
    method: Method,
    path: string,
    body: unknown,
    requestOptions: RequestOptions,
  ): Promise<unknown> {
    const headers = new Headers({
      [HEADERS.acceptLanguage]: options.getLocale(),
      [HEADERS.clientVersion]: options.clientVersion,
      [HEADERS.clientPlatform]: options.platform,
      [HEADERS.correlationId]: generateId(),
    });
    const token = options.getAccessToken?.();
    if (token) headers.set(HEADERS.authorization, `Bearer ${token}`);
    if (method === 'POST')
      headers.set(HEADERS.idempotencyKey, requestOptions.idempotencyKey ?? generateId());
    if (body !== undefined) headers.set('Content-Type', 'application/json');

    const init: RequestInit = { method, headers };
    if (body !== undefined) init.body = JSON.stringify(body);
    if (requestOptions.signal) init.signal = requestOptions.signal;

    for (let attempt = 0; ; attempt++) {
      const canRetry = attempt < retries;
      let response: Response;
      try {
        response = await fetchImpl(`${options.baseUrl}${path}`, init);
      } catch (error) {
        if (requestOptions.signal?.aborted) throw error;
        if (canRetry) {
          await delay(retryDelayMs * (attempt + 1));
          continue;
        }
        throw new ApiError(
          0,
          CLIENT_ERROR_CODES.networkUnavailable,
          'Server tidak dapat dihubungi.',
        );
      }

      if (RETRYABLE_STATUS.has(response.status) && canRetry) {
        await delay(retryDelayMs * (attempt + 1));
        continue;
      }
      return readBody(response);
    }
  }

  async function readBody(response: Response): Promise<unknown> {
    const text = await response.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw invalidResponse(response.status);
    }
    if (response.ok) return parsed;

    const error = errorEnvelopeSchema.safeParse(parsed);
    if (!error.success) throw invalidResponse(response.status);
    const { code, message, details } = error.data.error;
    throw new ApiError(response.status, code, message, details, error.data.requestId);
  }

  async function single<S extends z.ZodType>(
    method: Method,
    path: string,
    body: unknown,
    schema: S,
    requestOptions: RequestOptions = {},
  ): Promise<z.infer<S>> {
    const raw = await send(method, path, body, requestOptions);
    const parsed = dataEnvelope(schema).safeParse(raw);
    if (!parsed.success) throw invalidResponse(200);
    const envelope = parsed.data as { data: z.infer<S> };
    return envelope.data;
  }

  return {
    get: (path, schema, requestOptions) => single('GET', path, undefined, schema, requestOptions),
    post: (path, body, schema, requestOptions) =>
      single('POST', path, body, schema, requestOptions),
    patch: (path, body, schema, requestOptions) =>
      single('PATCH', path, body, schema, requestOptions),
    async getPage(path, item, requestOptions = {}) {
      const raw = await send('GET', path, undefined, requestOptions);
      const parsed = pageEnvelope(item).safeParse(raw);
      if (!parsed.success) throw invalidResponse(200);
      return { data: parsed.data.data, page: parsed.data.page };
    },
  };
}

function invalidResponse(status: number): ApiError {
  return new ApiError(status, CLIENT_ERROR_CODES.invalidResponse, 'Respons server tidak dikenali.');
}

function delay(ms: number): Promise<void> {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}
