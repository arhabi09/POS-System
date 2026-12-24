import 'reflect-metadata';

import type { IncomingMessage } from 'node:http';

import type { NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';

import { AppModule, type AppModuleOptions } from './app.module.js';
import type { ApiEnv } from './config/env.js';
import { securityHeaders } from './http/security-headers.js';
import { assignRequestIds, requestIdHook } from './http/request-id.js';

export const BODY_LIMIT_BYTES = 1024 * 1024;

// Positif palsu: NestApplicationOptions adalah interface literal biasa, bukan instance kelas.
// eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment
const appOptions: NestApplicationOptions = { bufferLogs: true };

export type CreateAppOptions = Omit<AppModuleOptions, 'env'>;

/** Satu-satunya tempat aplikasi Nest + Fastify dirakit. */
export async function createApp(
  env: ApiEnv,
  options: CreateAppOptions = {},
): Promise<NestFastifyApplication> {
  const adapter = new FastifyAdapter({
    bodyLimit: BODY_LIMIT_BYTES,
    // Selalu buat id sendiri; header request-id dari klien tidak dipercaya.
    requestIdHeader: false,
    // Hanya proxy yang terdaftar boleh menentukan alamat klien lewat X-Forwarded-For.
    trustProxy: env.TRUST_PROXY?.length ? env.TRUST_PROXY : false,
    genReqId: (raw: IncomingMessage) => assignRequestIds(raw),
  });
  adapter.getInstance().addHook('onRequest', requestIdHook);
  adapter.getInstance().addHook('onRequest', securityHeaders(env.NODE_ENV === 'production'));

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot({ ...options, env }),
    adapter,
    appOptions,
  );
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix('v1');
  return app;
}
