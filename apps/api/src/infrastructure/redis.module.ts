import { Inject, Logger, Module, type DynamicModule, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';

export const REDIS = Symbol('REDIS');

/** Klien ioredis yang tidak menghentikan proses saat Redis mati; health melaporkan `down`. */
@Module({})
export class RedisModule implements OnModuleDestroy {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  static register(redisUrl: string): DynamicModule {
    return {
      module: RedisModule,
      global: true,
      providers: [
        {
          provide: REDIS,
          useFactory: () => {
            const logger = new Logger('Redis');
            const client = new Redis(redisUrl, {
              maxRetriesPerRequest: 1,
              retryStrategy: (attempt) => Math.min(attempt * 200, 2_000),
              connectTimeout: 2_000,
            });
            // Tanpa listener, event `error` ioredis menjadi exception yang tidak tertangani.
            client.on('error', (error: Error) => {
              logger.debug(`Koneksi Redis bermasalah: ${error.message}`);
            });
            return client;
          },
        },
      ],
      exports: [REDIS],
    };
  }

  onModuleDestroy(): void {
    this.redis.disconnect();
  }
}
