import {
  Inject,
  Injectable,
  Logger,
  type BeforeApplicationShutdown,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { DATA_SOURCE, ensureConnected } from '@pos/backend-shared-kernel/database';
import { beat } from '@pos/backend-platform';

/** Detak tiap menit agar konsol platform tahu worker masih berjalan. */
@Injectable()
export class PlatformBeat implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly logger = new Logger(PlatformBeat.name);
  private timer?: NodeJS.Timeout;
  constructor(@Inject(DATA_SOURCE) private readonly db: DataSource) {}
  async onApplicationBootstrap() {
    await this.mark();
    this.timer = setInterval(() => {
      void this.mark();
    }, 60_000);
  }
  beforeApplicationShutdown() {
    clearInterval(this.timer);
  }
  private async mark() {
    try {
      await ensureConnected(this.db);
      await beat(this.db.manager, 'worker');
    } catch (error) {
      this.logger.error(error);
    }
  }
}
