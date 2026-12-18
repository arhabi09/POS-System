import { TenantUnitOfWork } from './tenant-unit-of-work.js';
import { Inject, Module, type DynamicModule, type OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';

export const DATA_SOURCE = Symbol('DATA_SOURCE');

/**
 * `DataSource` TypeORM tanpa entity, tersambung sebagai `pos_app`. Koneksi dibuat malas oleh
 * `ensureConnected` agar Postgres yang belum hidup tidak menghentikan proses.
 */
@Module({})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(DATA_SOURCE) private readonly dataSource: DataSource) {}

  static register(databaseUrl: string): DynamicModule {
    return {
      module: DatabaseModule,
      global: true,
      providers: [
        {
          provide: TenantUnitOfWork,
          inject: [DATA_SOURCE],
          useFactory: (source: DataSource) => new TenantUnitOfWork(source),
        },
        {
          provide: DATA_SOURCE,
          useFactory: () =>
            new DataSource({
              type: 'postgres',
              url: databaseUrl,
              entities: [],
              synchronize: false,
              migrationsRun: false,
              extra: {
                keepAlive: true,
                statement_timeout: 15000,
                lock_timeout: 5000,
                query_timeout: 17000,
              },
              connectTimeoutMS: 2_000,
            }),
        },
      ],
      exports: [DATA_SOURCE, TenantUnitOfWork],
    };
  }

  async onModuleDestroy(): Promise<void> {
    if (this.dataSource.isInitialized) await this.dataSource.destroy();
  }
}
