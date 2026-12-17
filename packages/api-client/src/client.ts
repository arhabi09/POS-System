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
  /** ID perangkat kasir, dikirim sebagai `X-Device-Id` sesuai TDD 05. */
  getDeviceId?: () => string | null;
  fetch?: typeof fetch;
  /** Batas waktu per percobaan. Default 30 detik sesuai TDD 05. */
  timeoutMs?: number;
  /**
   * Jumlah percobaan ulang untuk kegagalan jaringan, timeout dan 502/503/504. Default 2.
   * Hanya GET dan POST yang diulang. POST aman karena memakai `Idempotency-Key` yang sama.
   */
  retries?: number;
  /** Jeda dasar antar percobaan, dikalikan nomor percobaan. Default 300 ms. */
  retryDelayMs?: number;
  /** Wajib di lingkungan tanpa `crypto`, misalnya Hermes. Mobile memakai expo-crypto. */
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
  /** Menghapus sumber daya. Respons 204 tanpa body diterima. */
  delete(path: string, options?: RequestOptions): Promise<void>;
  patch<S extends z.ZodType>(
    path: string,
    body: unknown,
    schema: S,
    options?: RequestOptions,
  ): Promise<z.infer<S>>;
}

const RETRYABLE_STATUS = new Set([502, 503, 504]);

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

interface RawResponse {
  status: number;
  body: unknown;
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  const retries = options.retries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 300;
  const timeoutMs = options.timeoutMs ?? 30_000;
  const generateId = options.generateId ?? defaultIdGenerator();

  async function send(
    method: Method,
    path: string,
    body: unknown,
    requestOptions: RequestOptions,
  ): Promise<RawResponse> {
    const headers = new Headers({
      [HEADERS.acceptLanguage]: options.getLocale(),
      [HEADERS.clientVersion]: options.clientVersion,
      [HEADERS.clientPlatform]: options.platform,
      [HEADERS.correlationId]: generateId(),
    });
    const token = options.getAccessToken?.();
    if (token) headers.set(HEADERS.authorization, `Bearer ${token}`);
    const deviceId = options.getDeviceId?.();
    if (deviceId) headers.set(HEADERS.deviceId, deviceId);
    if (method === 'POST')
      headers.set(HEADERS.idempotencyKey, requestOptions.idempotencyKey ?? generateId());
    if (body !== undefined) headers.set('Content-Type', 'application/json');
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const callerSignal = requestOptions.signal;
    // PATCH dan DELETE tidak diulang otomatis: percobaan pertama mungkin sudah diterapkan.
    const maxRetries = method === 'GET' || method === 'POST' ? retries : 0;

    for (let attempt = 0; ; attempt++) {
      const canRetry = attempt < maxRetries;
      const attemptResult = await attemptFetch(
        `${options.baseUrl}${path}`,
        method,
        headers,
        payload,
        callerSignal,
      );

      if (attemptResult.kind === 'response') {
        const { response } = attemptResult;
        if (RETRYABLE_STATUS.has(response.status) && canRetry) {
          await delay(retryDelayMs * (attempt + 1), callerSignal);
          continue;
        }
        return readBody(response);
      }

      if (canRetry) {
        await delay(retryDelayMs * (attempt + 1), callerSignal);
        continue;
      }
      throw attemptResult.kind === 'timeout'
        ? new ApiError(0, CLIENT_ERROR_CODES.networkTimeout, 'Server tidak merespons tepat waktu.')
        : new ApiError(0, CLIENT_ERROR_CODES.networkUnavailable, 'Server tidak dapat dihubungi.');
    }
  }

  type AttemptResult =
    { kind: 'response'; response: Response } | { kind: 'timeout' } | { kind: 'network' };

  async function attemptFetch(
    url: string,
    method: Method,
    headers: Headers,
    payload: string | undefined,
    callerSignal: AbortSignal | undefined,
  ): Promise<AttemptResult> {
    callerSignal?.throwIfAborted();
    const controller = new AbortController();
    const state = { timedOut: false };
    const timer = setTimeout(() => {
      state.timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onCallerAbort = (): void => {
      controller.abort(callerSignal?.reason);
    };
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

    const init: RequestInit = { method, headers, signal: controller.signal };
    if (payload !== undefined) init.body = payload;
    try {
      return { kind: 'response', response: await fetchImpl(url, init) };
    } catch (error) {
      if (callerSignal?.aborted) throw error;
      return { kind: state.timedOut ? 'timeout' : 'network' };
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    }
  }

  async function readBody(response: Response): Promise<RawResponse> {
    const text = await response.text();
    if (response.ok && text === '') return { status: response.status, body: undefined };
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw invalidResponse(response.status);
    }
    if (response.ok) return { status: response.status, body: parsed };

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
    const parsed = dataEnvelope(schema).safeParse(raw.body);
    if (!parsed.success) throw invalidResponse(raw.status);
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
      const parsed = pageEnvelope(item).safeParse(raw.body);
      if (!parsed.success) throw invalidResponse(raw.status);
      return { data: parsed.data.data, page: parsed.data.page };
    },
    async delete(path, requestOptions = {}) {
      await send('DELETE', path, undefined, requestOptions);
    },
  };
}

function invalidResponse(status: number): ApiError {
  return new ApiError(status, CLIENT_ERROR_CODES.invalidResponse, 'Respons server tidak dikenali.');
}

function delay(ms: number, signal: AbortSignal | undefined): Promise<void> {
  signal?.throwIfAborted();
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal?.reason instanceof Error ? signal.reason : new Error('Request dibatalkan.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

interface RandomSource {
  randomUUID?: () => string;
  getRandomValues?: (array: Uint8Array) => Uint8Array;
}

/** UUID v4 dari `crypto.randomUUID` atau `crypto.getRandomValues`. */
function defaultIdGenerator(): () => string {
  const source = (globalThis as { crypto?: RandomSource }).crypto;
  const randomUUID = source?.randomUUID?.bind(source);
  if (randomUUID) return randomUUID;
  const getRandomValues = source?.getRandomValues?.bind(source);
  if (getRandomValues) {
    return () => {
      const bytes = getRandomValues(new Uint8Array(16));
      bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
      bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    };
  }
  throw new Error(
    'Lingkungan ini tidak menyediakan crypto. Isi opsi generateId di createApiClient.',
  );
}
