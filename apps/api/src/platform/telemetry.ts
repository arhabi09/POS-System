import {
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
  type BeforeApplicationShutdown,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';
import { DATA_SOURCE, ensureConnected } from '@pos/backend-shared-kernel/database';
import { cpus, freemem, totalmem, loadavg } from 'node:os';
import { statfs } from 'node:fs/promises';

type Entry = {
  id: string;
  at: string;
  method: string;
  route: string;
  status: number;
  duration: number;
};
@Injectable()
export class Telemetry implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(Telemetry.name);
  private pending: Entry[] = [];
  private timer?: NodeJS.Timeout;
  private minute = -1;
  private writing: Promise<void> | undefined;
  constructor(
    @Inject(HttpAdapterHost) private readonly host: HttpAdapterHost,
    @Inject(DATA_SOURCE) private readonly db: DataSource,
  ) {}
  onModuleInit() {
    const app: FastifyInstance = this.host.httpAdapter.getInstance<FastifyInstance>();
    app.addHook('onResponse', (req, res, done) => {
      if (this.pending.length < 5000)
        this.pending.push({
          id: req.raw.requestId,
          at: new Date().toISOString(),
          method: req.method,
          route: req.routeOptions.url ?? '-',
          status: res.statusCode,
          duration: Math.round(res.elapsedTime),
        });
      done();
    });
    this.timer = setInterval(() => {
      void this.flush();
    }, 1000);
    this.timer.unref();
  }
  async beforeApplicationShutdown() {
    clearInterval(this.timer);
    await this.writing;
    await this.flush();
  }
  flush() {
    this.writing ??= this.write()
      .catch(() => {
        this.logger.warn('Gagal menyimpan telemetri platform.');
      })
      .finally(() => {
        this.writing = undefined;
      });
    return this.writing;
  }
  private async write() {
    const minute = Math.floor(Date.now() / 60000);
    if (!this.pending.length && this.minute === minute) return;
    await ensureConnected(this.db);
    const batch = this.pending.slice();
    if (batch.length) {
      await this.db.query(
        'INSERT INTO platform.requests SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(id uuid,at timestamptz,method text,route text,status int,duration int) ON CONFLICT DO NOTHING',
        [JSON.stringify(batch)],
      );
      this.pending.splice(0, batch.length);
    }
    if (this.minute !== minute) {
      this.minute = minute;
      const disk = await statfs('/').catch(() => null);
      await this.db.query(
        "INSERT INTO platform.metrics VALUES(date_trunc('minute',now()),$1,$2,$3,pg_database_size(current_database())/1000000) ON CONFLICT DO NOTHING",
        [
          Math.round(100 * (1 - freemem() / totalmem())),
          disk?.blocks ? Math.round(100 * (1 - disk.bavail / disk.blocks)) : null,
          Math.round((100 * (loadavg()[0] ?? 0)) / Math.max(1, cpus().length)),
        ],
      );
      await this.db.query('SELECT platform.prune()');
    }
  }
}
