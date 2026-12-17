import {
  Inject,
  Injectable,
  Logger,
  type BeforeApplicationShutdown,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { PgBoss, type Job, type WorkOptions } from 'pg-boss';

import type { WorkerEnv } from '../config/env.js';
import { JOBS_SCHEMA } from './install-schema.js';

export const WORKER_ENV = Symbol('WORKER_ENV');

export type JobHandler<T extends object = object> = (jobs: Job<T>[]) => Promise<void>;

interface Registration {
  queue: string;
  handler: JobHandler;
  options: WorkOptions;
}

/**
 * Pembungkus pg-boss. Schema dipasang oleh installer (`migrate: false`), sehingga role aplikasi
 * tidak memerlukan hak DDL.
 */
@Injectable()
export class JobRunner implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(JobRunner.name);
  private readonly boss: PgBoss;
  private readonly pending: Registration[] = [];
  private started = false;

  constructor(@Inject(WORKER_ENV) private readonly env: WorkerEnv) {
    this.boss = new PgBoss({
      connectionString: env.DATABASE_URL,
      schema: JOBS_SCHEMA,
      migrate: false,
      createSchema: false,
    });
    this.boss.on('error', (error) => {
      this.logger.error(error.message, error.stack);
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.boss.start();
    this.started = true;
    for (const { queue, handler, options } of this.pending.splice(0)) {
      await this.attach(queue, handler, options);
    }
    this.logger.log('Worker siap menerima job');
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.logger.log('Worker berhenti: menunggu job yang berjalan selesai');
    await this.boss.stop({ graceful: true, timeout: this.env.SHUTDOWN_TIMEOUT_MS });
  }

  /** Mendaftarkan handler untuk antrean; boleh dipanggil sebelum atau sesudah worker mulai. */
  async register<T extends object = object>(
    queue: string,
    handler: JobHandler<T>,
    options: WorkOptions = {},
  ): Promise<void> {
    const registration: Registration = { queue, handler: handler as JobHandler, options };
    if (!this.started) {
      this.pending.push(registration);
      return;
    }
    await this.attach(queue, registration.handler, options);
  }

  /** Untuk pengirim job dan uji; job baru wajib memuat tenantId (TDD 15). */
  get client(): PgBoss {
    return this.boss;
  }

  private async attach(queue: string, handler: JobHandler, options: WorkOptions): Promise<void> {
    await this.boss.work(queue, options, handler);
  }
}
