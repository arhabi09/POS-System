import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';

import { AppModule } from './app.module.js';
import type { ApiEnv } from './config/env.js';

export const BODY_LIMIT_BYTES = 1024 * 1024;

/** Satu-satunya tempat aplikasi Nest + Fastify dirakit. */
export async function createApp(_env: ApiEnv): Promise<NestFastifyApplication> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ bodyLimit: BODY_LIMIT_BYTES }),
  );
  app.setGlobalPrefix('v1');
  return app;
}
