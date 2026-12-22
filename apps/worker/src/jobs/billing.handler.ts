import {
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
  type OnApplicationBootstrap,
  type BeforeApplicationShutdown,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { DATA_SOURCE, ensureConnected } from '@pos/backend-shared-kernel/database';
import { remind, subscription } from '@pos/backend-subscription';
import { selectTenant } from '@pos/backend-core';
import { JobRunner } from './job-runner.js';
import { QUEUES } from './queues.js';
@Injectable()
export class BillingHandler
  implements OnModuleInit, OnApplicationBootstrap, BeforeApplicationShutdown
{
  private timer?: NodeJS.Timeout;
  private readonly logger = new Logger(BillingHandler.name);
  constructor(
    @Inject(JobRunner) private readonly runner: JobRunner,
    @Inject(DATA_SOURCE) private readonly db: DataSource,
  ) {}
  async onModuleInit() {
    await this.runner.register<{ tenantId: string; correlationId: string }>(
      QUEUES.billing,
      async (jobs) => {
        await ensureConnected(this.db);
        for (const { data } of jobs) {
          if (!data.tenantId) throw new Error('Tenant wajib diisi');
          await this.db.transaction(async (tx) => {
            await selectTenant(tx, data.tenantId);
            const sub = await subscription(tx, true);
            if (sub) await remind(tx, sub);
          });
        }
      },
      { batchSize: 50 },
    );
  }
  async onApplicationBootstrap() {
    await this.schedule();
    this.timer = setInterval(() => {
      void this.schedule().catch((e: unknown) => {
        this.logger.error(e);
      });
    }, 3600000);
  }
  beforeApplicationShutdown() {
    clearInterval(this.timer);
  }
  private async schedule() {
    await ensureConnected(this.db);
    const tenants = await this.db.query<{ workspace: string }[]>(
      'SELECT workspace FROM subscription.calendar',
    );
    for (const { workspace: tenantId } of tenants)
      await this.runner.client.send(
        QUEUES.billing,
        { tenantId, correlationId: randomUUID() },
        { singletonKey: tenantId, singletonSeconds: 3600 },
      );
  }
}
