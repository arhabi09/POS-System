import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createApiClient } from './client';

function client(response: () => Response, calls: string[] = []) {
  const fetchImpl = ((_u: string, init: RequestInit) => {
    calls.push(init.method ?? 'GET');
    return Promise.resolve(response());
  }) as unknown as typeof fetch;
  return createApiClient({
    baseUrl: 'http://api.test',
    platform: 'web',
    clientVersion: '1',
    getLocale: () => 'id',
    fetch: fetchImpl,
    retryDelayMs: 0,
    generateId: () => 'x',
  });
}

describe('empty and mismatched responses', () => {
  it('delete resolves on 204 with an empty body', async () => {
    const calls: string[] = [];
    await expect(
      client(() => new Response(null, { status: 204 }), calls).delete('/v1/x/1'),
    ).resolves.toBeUndefined();
    expect(calls).toEqual(['DELETE']);
  });

  it('reports the real status when data does not match the schema', async () => {
    const created = (): Response =>
      new Response(JSON.stringify({ data: { wrong: true }, requestId: 'r' }), { status: 201 });
    await expect(
      client(created).post('/v1/x', {}, z.object({ id: z.string() })),
    ).rejects.toMatchObject({
      code: 'NETWORK_INVALID_RESPONSE',
      status: 201,
    });
  });
});
