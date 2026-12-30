import { OwnerDay } from './jobs/owner-day.js';
import { BillingHandler } from './jobs/billing.handler.js';
import { backendModules } from './backend-modules.js';
import { DatabaseModule } from '@pos/backend-shared-kernel/database';
import { Module, type DynamicModule } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';

import type { WorkerEnv } from './config/env.js';
import { HeartbeatHandler } from './jobs/heartbeat.handler.js';
import { PlatformBeat } from './jobs/platform-beat.js';
import { JobRunner, WORKER_ENV } from './jobs/job-runner.js';
import { buildLoggerParams } from './logger.js';

@Module({})
export class WorkerModule {
  static register(env: WorkerEnv): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        ...backendModules,
        DatabaseModule.register(env.DATABASE_URL),
        LoggerModule.forRoot(buildLoggerParams(env)),
      ],
      providers: [
        { provide: WORKER_ENV, useValue: env },
        JobRunner,
        HeartbeatHandler,
        BillingHandler,
        PlatformBeat,
        OwnerDay,
      ],
    };
  }
}
