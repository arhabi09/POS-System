import { healthResponseSchema } from '@pos/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ApiError } from './api-error';
import { createApiClient, type ApiClientOptions } from './client';

type Call = { url: string; init: RequestInit };

function fakeFetch(responses: Array<() => Response>): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const queue = [...responses];
  const impl = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    calls.push({ url: input instanceof Request ? input.url : String(input), init: init ?? {} });
    const next = queue.shift();
    if (!next) throw new Error('no more responses');
    return Promise.resolve(next());
  };
  return { fetch: impl, calls };
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const health = { status: 'ok', checks: { postgres: 'up' }, version: '1.0.0' };

function client(fetchImpl: typeof fetch, extra: Partial<ApiClientOptions> = {}) {
  let n = 0;
  return createApiClient({
    baseUrl: 'http://api.test',
    platform: 'web',
    clientVersion: '1.2.3',
    getLocale: () => 'id',
    getAccessToken: () => 'token-1',
    fetch: fetchImpl,
    retryDelayMs: 0,
    generateId: () => `id-${String(++n)}`,
    ...extra,
  });
}

function header(call: Call | undefined, name: string): string | null {
  return new Headers(call?.init.headers).get(name);
}

describe('api client', () => {
  it('sends standard headers and returns validated data', async () => {
    const { fetch, calls } = fakeFetch([() => json(200, { data: health, requestId: 'r1' })]);
    const result = await client(fetch).get('/v1/health', healthResponseSchema);
    expect(result).toEqual(health);
    expect(calls[0]?.url).toBe('http://api.test/v1/health');
    expect(header(calls[0], 'Authorization')).toBe('Bearer token-1');
    expect(header(calls[0], 'Accept-Language')).toBe('id');
    expect(header(calls[0], 'X-Client-Version')).toBe('1.2.3');
    expect(header(calls[0], 'X-Client-Platform')).toBe('web');
    expect(header(calls[0], 'X-Correlation-Id')).toBe('id-1');
    expect(header(calls[0], 'Idempotency-Key')).toBeNull();
  });

  it('reuses the idempotency key and correlation id when retrying a POST', async () => {
    const { fetch, calls } = fakeFetch([
      () =>
        json(503, { error: { code: 'UNAVAILABLE', message: 'x', details: null }, requestId: 'r0' }),
      () => json(201, { data: { id: 'a' }, requestId: 'r1' }),
    ]);
    const result = await client(fetch).post(
      '/v1/sales',
      { total: '1' },
      z.object({ id: z.string() }),
    );
    expect(result).toEqual({ id: 'a' });
    expect(calls).toHaveLength(2);
    expect(header(calls[0], 'Idempotency-Key')).toBeTruthy();
    expect(header(calls[1], 'Idempotency-Key')).toBe(header(calls[0], 'Idempotency-Key'));
    expect(header(calls[1], 'X-Correlation-Id')).toBe(header(calls[0], 'X-Correlation-Id'));
  });

  it('retries network failures and reports NETWORK_UNAVAILABLE when exhausted', async () => {
    const failing = (): Response => {
      throw new TypeError('fetch failed');
    };
    const { fetch, calls } = fakeFetch([failing, failing, failing]);
    await expect(client(fetch).get('/v1/health', healthResponseSchema)).rejects.toMatchObject({
      code: 'NETWORK_UNAVAILABLE',
      status: 0,
    });
    expect(calls).toHaveLength(3);
  });

  it('maps a non-JSON gateway error to NETWORK_INVALID_RESPONSE', async () => {
    const html = (): Response => new Response('<html>Bad Gateway</html>', { status: 502 });
    const { fetch, calls } = fakeFetch([html, html, html]);
    const error = await client(fetch)
      .get('/v1/health', healthResponseSchema)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'NETWORK_INVALID_RESPONSE', status: 502 });
    expect(calls).toHaveLength(3);
  });

  it('throws the server error envelope without retrying', async () => {
    const { fetch, calls } = fakeFetch([
      () =>
        json(422, {
          error: {
            code: 'INVENTORY_INSUFFICIENT_STOCK',
            message: 'Stok kurang',
            details: { available: 5 },
          },
          requestId: 'req-9',
        }),
    ]);
    const error = await client(fetch)
      .post('/v1/x', {}, z.object({}))
      .catch((e: unknown) => e);
    expect(error).toMatchObject({
      status: 422,
      code: 'INVENTORY_INSUFFICIENT_STOCK',
      requestId: 'req-9',
      details: { available: 5 },
    });
    expect(calls).toHaveLength(1);
  });

  it('rejects a success response whose data does not match the schema', async () => {
    const { fetch } = fakeFetch([() => json(200, { data: { wrong: true }, requestId: 'r1' })]);
    await expect(client(fetch).get('/v1/health', healthResponseSchema)).rejects.toMatchObject({
      code: 'NETWORK_INVALID_RESPONSE',
    });
  });
});
