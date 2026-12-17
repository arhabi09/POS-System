import { Module, type DynamicModule } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { DataSource } from 'typeorm';

import type { ApiEnv } from '../config/env.js';
import { DATA_SOURCE, DatabaseModule, ensureConnected } from '../infrastructure/database.module.js';
import { REDIS, RedisModule } from '../infrastructure/redis.module.js';
import { HEALTH_CHECKS, HEALTH_VERSION, type HealthChecks } from './checks.js';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';

@Module({})
export class HealthModule {
  static register(env: Pick<ApiEnv, 'DATABASE_URL' | 'REDIS_URL' | 'APP_VERSION'>): DynamicModule {
    return {
      module: HealthModule,
      imports: [DatabaseModule.register(env.DATABASE_URL), RedisModule.register(env.REDIS_URL)],
      controllers: [HealthController],
      providers: [
        HealthService,
        { provide: HEALTH_VERSION, useValue: env.APP_VERSION },
        {
          provide: HEALTH_CHECKS,
          inject: [DATA_SOURCE, REDIS],
          useFactory: (dataSource: DataSource, redis: Redis): HealthChecks => ({
            postgres: async () => {
              await ensureConnected(dataSource);
              await dataSource.query('SELECT 1');
            },
            redis: async () => {
              await redis.ping();
            },
          }),
        },
      ],
    };
  }
}
