import { healthResponseSchema } from '@pos/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createApiClient, type ApiClientOptions } from './client';

const base: ApiClientOptions = {
  baseUrl: 'http://api.test',
  platform: 'pos',
  clientVersion: '1.0.0',
  getLocale: () => 'id',
  retryDelayMs: 0,
};

const ok = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('id generation without crypto.randomUUID', () => {
  it('falls back to getRandomValues and produces uuid v4 ids', async () => {
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a.fill(7) });
    let seen: string | null = null;
    const fetchImpl = ((_u: string, init: RequestInit) => {
      seen = new Headers(init.headers).get('X-Correlation-Id');
      return Promise.resolve(
        ok({ data: { status: 'ok', checks: {}, version: '1' }, requestId: 'r' }),
      );
    }) as unknown as typeof fetch;
    await createApiClient({ ...base, fetch: fetchImpl }).get('/v1/health', healthResponseSchema);
    expect(seen).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('fails fast when no random source exists', () => {
    vi.stubGlobal('crypto', undefined);
    expect(() => createApiClient(base)).toThrow(/generateId/);
  });
});

describe('timeouts and abort', () => {
  const hanging = (calls: RequestInit[]): typeof fetch =>
    ((_u: string, init: RequestInit) => {
      calls.push(init);
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          reject(new DOMException('aborted', 'AbortError'));
        });
      });
    }) as unknown as typeof fetch;

  it('times out each attempt and retries a POST with the same idempotency key', async () => {
    const calls: RequestInit[] = [];
    const client = createApiClient({
      ...base,
      fetch: hanging(calls),
      timeoutMs: 10,
      generateId: () => 'k',
    });
    await expect(client.post('/v1/sales', {}, z.object({}))).rejects.toMatchObject({
      code: 'NETWORK_TIMEOUT',
    });
    expect(calls).toHaveLength(3);
    const keys = calls.map((c) => new Headers(c.headers).get('Idempotency-Key'));
    expect(new Set(keys)).toEqual(new Set(['k']));
  });

  it('stops immediately when the caller aborts during backoff', async () => {
    const controller = new AbortController();
    const fetchImpl = (() =>
      Promise.reject(new TypeError('fetch failed'))) as unknown as typeof fetch;
    const client = createApiClient({
      ...base,
      fetch: fetchImpl,
      retryDelayMs: 5_000,
      generateId: () => 'x',
    });
    const started = Date.now();
    const pending = client.get('/v1/health', healthResponseSchema, { signal: controller.signal });
    setTimeout(() => {
      controller.abort();
    }, 10);
    await expect(pending).rejects.toBeTruthy();
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});

describe('retry policy', () => {
  it('does not retry PATCH after a network failure', async () => {
    let count = 0;
    const fetchImpl = (() => {
      count++;
      return Promise.reject(new TypeError('fetch failed'));
    }) as unknown as typeof fetch;
    const client = createApiClient({ ...base, fetch: fetchImpl, generateId: () => 'x' });
    await expect(client.patch('/v1/x/1', { version: 1 }, z.object({}))).rejects.toMatchObject({
      code: 'NETWORK_UNAVAILABLE',
    });
    expect(count).toBe(1);
  });
});

describe('device header', () => {
  it('sends X-Device-Id when provided', async () => {
    let device: string | null = null;
    const fetchImpl = ((_u: string, init: RequestInit) => {
      device = new Headers(init.headers).get('X-Device-Id');
      return Promise.resolve(ok({ data: {}, requestId: 'r' }));
    }) as unknown as typeof fetch;
    await createApiClient({
      ...base,
      fetch: fetchImpl,
      generateId: () => 'x',
      getDeviceId: () => 'dev-1',
    }).get('/v1/x', z.object({}));
    expect(device).toBe('dev-1');
  });
});
