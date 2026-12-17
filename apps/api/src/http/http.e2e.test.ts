import { Body, Controller, Get, HttpCode, Injectable, Module, Post } from '@nestjs/common';
import { DomainError, NotFoundError } from '@pos/backend-shared-kernel';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createTestApp, type LogCapture } from '../testing/test-app.js';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const CLIENT_CORRELATION_ID = '3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b';

@Injectable()
class GreetingService {
  greet(): string {
    return 'halo';
  }
}

@Controller('test')
class TestController {
  // Bukti metadata decorator aktif: DI konstruktor harus bekerja di bawah Vitest.
  constructor(private readonly greeting: GreetingService) {}

  @Get('ok')
  ok(): { message: string } {
    return { message: this.greeting.greet() };
  }

  @Get('list')
  list(): { items: number[]; page: { nextCursor: null } } {
    return { items: [1, 2], page: { nextCursor: null } };
  }

  @Post('created')
  @HttpCode(201)
  created(@Body() body: unknown): unknown {
    return body;
  }

  @Post('empty')
  @HttpCode(204)
  empty(): void {
    return;
  }

  @Get('not-found')
  notFound(): never {
    throw new NotFoundError('CATALOG_PRODUCT_NOT_FOUND', 'Produk tidak ditemukan.', { id: 'p1' });
  }

  @Get('domain')
  domain(): never {
    throw new DomainError('SALES_ORDER_ALREADY_PAID', 'Pesanan sudah dibayar.');
  }

  @Get('driver-error')
  driverError(): never {
    throw Object.assign(new Error('insert gagal'), {
      parameters: ['0812-secret'],
      detail: 'Key (phone)=(0812-secret) already exists.',
      query: 'INSERT INTO customer(phone) VALUES ($1)',
      code: '23505',
    });
  }

  @Get('boom')
  boom(): never {
    throw new Error('rahasia');
  }
}

@Module({ controllers: [TestController], providers: [GreetingService] })
class TestModule {}

describe('HTTP envelope, request id dan error', () => {
  let app: NestFastifyApplication;
  let logs: LogCapture;

  beforeAll(async () => {
    ({ app, logs } = await createTestApp({ extraImports: [TestModule] }));
  });

  afterAll(async () => {
    await app.close();
  });

  it('membungkus respons sukses dan menyamakan requestId dengan header', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/test/ok' });
    const body = res.json<Record<string, unknown>>();
    expect(res.statusCode).toBe(200);
    expect(body).toEqual({ data: { message: 'halo' }, requestId: res.headers['x-request-id'] });
    expect(body['requestId']).toMatch(UUID_V7);
    expect(body).not.toHaveProperty('success');
    expect(res.headers['x-correlation-id']).toBe(res.headers['x-request-id']);
  });

  it('memakai @HttpCode dan mengembalikan body 201 dalam envelope', async () => {
    const res = await app.inject({ method: 'POST', url: '/v1/test/created', payload: { a: 1 } });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ data: { a: 1 }, requestId: res.headers['x-request-id'] });
  });

  it('tidak mengirim body untuk 204', async () => {
    const res = await app.inject({ method: 'POST', url: '/v1/test/empty' });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
  });

  it('membungkus respons daftar dengan page', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/test/list' });
    expect(res.json()).toEqual({
      data: [1, 2],
      page: { nextCursor: null },
      requestId: res.headers['x-request-id'],
    });
  });

  it('memetakan NotFoundError ke 404 dengan kode asli dan details', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/test/not-found' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: {
        code: 'CATALOG_PRODUCT_NOT_FOUND',
        message: 'Produk tidak ditemukan.',
        details: { id: 'p1' },
      },
      requestId: res.headers['x-request-id'],
    });
  });

  it('memetakan DomainError ke 422', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/test/domain' });
    expect(res.statusCode).toBe(422);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('SALES_ORDER_ALREADY_PAID');
  });

  it('memetakan error tak dikenal ke 500 tanpa membocorkan pesan', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/test/boom' });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('rahasia');
    expect(res.json<{ error: { code: string } }>().error.code).toBe('INTERNAL_ERROR');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('mencatat error 5xx level error dengan stack dan 4xx level warn tanpa stack', async () => {
    await app.inject({ method: 'GET', url: '/v1/test/boom' });
    await app.inject({ method: 'GET', url: '/v1/test/domain' });
    const entries = logs.lines.filter((line) => typeof line['code'] === 'string');
    const server = entries.find((line) => line['code'] === 'INTERNAL_ERROR');
    const client = entries.find((line) => line['code'] === 'SALES_ORDER_ALREADY_PAID');
    expect(server?.['level']).toBe(50);
    expect(typeof (server?.['err'] as { stack?: unknown } | undefined)?.stack).toBe('string');
    expect(String(server?.['requestId'])).toMatch(UUID_V7);
    expect(String(server?.['correlationId'])).toMatch(UUID_V7);
    expect(String(client?.['requestId'])).toMatch(UUID_V7);
    expect(String(client?.['correlationId'])).toMatch(UUID_V7);
    expect(client?.['level']).toBe(40);
    expect(client).not.toHaveProperty('err');
  });

  it('tidak mencatat properti driver pada log error 5xx tetapi tetap mencatat stack', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/test/driver-error' });
    expect(res.statusCode).toBe(500);
    expect(res.body).not.toContain('0812-secret');
    expect(logs.raw).not.toContain('0812-secret');
    expect(logs.raw).not.toContain('INSERT INTO customer');
    const entry = logs.lines.find(
      (line) => (line['err'] as { message?: string } | undefined)?.message === 'insert gagal',
    );
    const err = entry?.['err'] as { stack?: unknown; code?: unknown; type?: unknown } | undefined;
    expect(typeof err?.stack).toBe('string');
    expect(err?.code).toBe('23505');
    expect(err?.type).toBe('Error');
  });

  it('tidak mencatat X-Correlation-Id klien yang ditolak', async () => {
    await app.inject({
      method: 'GET',
      url: '/v1/test/ok',
      headers: { 'x-correlation-id': 'tidak-valid-<b>rahasia</b>' },
    });
    expect(logs.raw).not.toContain('tidak-valid-');
  });

  it('memantulkan X-Correlation-Id klien yang valid', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/test/ok',
      headers: { 'x-correlation-id': CLIENT_CORRELATION_ID },
    });
    expect(res.headers['x-correlation-id']).toBe(CLIENT_CORRELATION_ID);
    expect(res.headers['x-request-id']).not.toBe(CLIENT_CORRELATION_ID);
  });

  it('mengganti X-Correlation-Id yang bukan UUID atau lebih dari 128 karakter', async () => {
    for (const value of ['bukan-uuid', CLIENT_CORRELATION_ID + 'a'.repeat(120)]) {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/test/ok',
        headers: { 'x-correlation-id': value },
      });
      expect(res.headers['x-correlation-id']).toBe(res.headers['x-request-id']);
    }
  });

  it('menjawab route tak ada dengan envelope ROUTE_NOT_FOUND', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/tidak-ada' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.json<{ error: { code: string }; requestId: string }>()).toMatchObject({
      error: { code: 'ROUTE_NOT_FOUND', details: null },
      requestId: res.headers['x-request-id'],
    });
  });

  it('menjawab JSON rusak dengan 400 VALIDATION_INVALID_JSON', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/test/created',
      headers: { 'content-type': 'application/json' },
      payload: '{"a":',
    });
    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_INVALID_JSON');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('menjawab body 1,1 MB dengan 413 REQUEST_TOO_LARGE', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/test/created',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ blob: 'x'.repeat(1_100_000) }),
    });
    expect(res.statusCode).toBe(413);
    expect(res.json<{ error: { code: string }; requestId: string }>()).toMatchObject({
      error: { code: 'REQUEST_TOO_LARGE' },
      requestId: res.headers['x-request-id'],
    });
  });

  it('menyertakan requestId dan correlationId pada log request dan meredaksi authorization', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/test/ok',
      headers: {
        authorization: 'Bearer x',
        cookie: 'sid=abc',
        'x-correlation-id': CLIENT_CORRELATION_ID,
      },
    });
    const requestId = res.headers['x-request-id'];
    expect(logs.raw).not.toContain('Bearer x');
    expect(logs.raw).not.toContain('sid=abc');
    const line = logs.lines.find((entry) => entry['requestId'] === requestId);
    expect(line).toMatchObject({ requestId, correlationId: CLIENT_CORRELATION_ID });
  });

  it('tidak mencatat nilai query string dan header di luar allowlist', async () => {
    await app.inject({
      method: 'GET',
      url: '/v1/test/ok?ticket=secret123&page=2',
      headers: { 'x-api-key': 'k-999', 'user-agent': 'uji-agent' },
    });
    expect(logs.raw).not.toContain('secret123');
    expect(logs.raw).not.toContain('k-999');
    expect(logs.raw).toContain('/v1/test/ok?ticket=[Redacted]&page=[Redacted]');
    expect(logs.raw).toContain('uji-agent');
  });
});
