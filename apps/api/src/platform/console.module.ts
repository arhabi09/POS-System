import { Telemetry } from './telemetry.js';
import { OperationsController, ClientFaultController } from './operations.js';
import { Logger, Module, type DynamicModule } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { DataSource } from 'typeorm';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { Security } from '../accounts/security.js';
import type { ApiEnv } from '../config/env.js';
import { ERROR_SINK } from '../http/app-exception.filter.js';
import { REDIS } from '../infrastructure/redis.module.js';
import {
  CONSOLE_SECURITY,
  CONSOLE_VERSION,
  ConsoleAccess,
  ConsoleController,
} from './console.controller.js';
import { errorSink } from './error-sink.js';
import { CMS_OWNER, ALLOWED, allowlist } from './guard.js';

/** Konsol pemantauan platform. Global agar filter HTTP dapat memakai pencatat error. */
@Module({})
export class ConsoleModule {
  static register(env: ApiEnv): DynamicModule {
    const logger = new Logger('ErrorSink');
    return {
      module: ConsoleModule,
      global: true,
      controllers: [ConsoleAccess, ConsoleController, OperationsController, ClientFaultController],
      providers: [
        Telemetry,
        { provide: CMS_OWNER, useValue: env.CMS_OWNER_ID ?? null },
        { provide: ALLOWED, useValue: allowlist(env.ADMIN_ALLOWED_IPS) },
        { provide: CONSOLE_VERSION, useValue: env.APP_VERSION },
        {
          provide: CONSOLE_SECURITY,
          inject: [REDIS],
          useFactory: (redis: Redis) => new Security(env, redis),
        },
        {
          provide: ERROR_SINK,
          inject: [DATA_SOURCE],
          useFactory: (source: DataSource) =>
            errorSink(source, () => {
              logger.warn('Catatan error gagal disimpan.');
            }),
        },
      ],
      exports: [ERROR_SINK],
    };
  }
}
