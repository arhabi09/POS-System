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
          provide: DATA_SOURCE,
          useFactory: () =>
            new DataSource({
              type: 'postgres',
              url: databaseUrl,
              entities: [],
              synchronize: false,
              migrationsRun: false,
              connectTimeoutMS: 2_000,
            }),
        },
      ],
      exports: [DATA_SOURCE],
    };
  }

  async onModuleDestroy(): Promise<void> {
    if (this.dataSource.isInitialized) await this.dataSource.destroy();
  }
}

let connecting: WeakMap<DataSource, Promise<void>> | undefined;

/** Menginisialisasi `DataSource` bila belum; panggilan serentak berbagi satu percobaan. */
export async function ensureConnected(dataSource: DataSource): Promise<void> {
  if (dataSource.isInitialized) return;
  connecting ??= new WeakMap();
  let attempt = connecting.get(dataSource);
  if (!attempt) {
    attempt = dataSource.initialize().then(
      () => {
        connecting?.delete(dataSource);
      },
      (error: unknown) => {
        connecting?.delete(dataSource);
        throw error;
      },
    );
    connecting.set(dataSource, attempt);
  }
  await attempt;
}
