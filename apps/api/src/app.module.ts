import { backendModules } from './backend-modules.js';
import { DatabaseModule } from '@pos/backend-shared-kernel/database';
import { Module, type DynamicModule, type ModuleMetadata } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { DestinationStream } from 'pino';

import type { ApiEnv } from './config/env.js';
import { HttpModule } from './http/http.module.js';
import { buildLoggerParams } from './http/logger.js';

export interface AppModuleOptions {
  env: ApiEnv;
  /** Tujuan log pino; default stdout. Dipakai uji untuk menangkap log. */
  logStream?: DestinationStream;
  /** Modul tambahan, misalnya modul uji. */
  extraImports?: NonNullable<ModuleMetadata['imports']>;
}

@Module({})
export class AppModule {
  static forRoot(options: AppModuleOptions): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ...backendModules,
        DatabaseModule.register(options.env.DATABASE_URL),
        LoggerModule.forRoot(buildLoggerParams(options.env, options.logStream)),
        HttpModule,
        ...(options.extraImports ?? []),
      ],
    };
  }
}
