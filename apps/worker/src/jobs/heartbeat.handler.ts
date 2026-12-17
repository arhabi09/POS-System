import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';

import { JobRunner } from './job-runner.js';
import { QUEUE_CONCURRENCY, QUEUES } from './queues.js';

/** Handler `maintenance.heartbeat`: hanya mencatat log untuk membuktikan alur job. */
@Injectable()
export class HeartbeatHandler implements OnModuleInit {
  private readonly logger = new Logger('maintenance.heartbeat');

  constructor(private readonly runner: JobRunner) {}

  async onModuleInit(): Promise<void> {
    await this.runner.register(
      QUEUES.maintenance,
      (jobs) => {
        for (const job of jobs) this.logger.log(`heartbeat ${job.id}`);
        return Promise.resolve();
      },
      { localConcurrency: QUEUE_CONCURRENCY.maintenance },
    );
  }
}
