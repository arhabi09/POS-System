import {
  Inject,
  Injectable,
  Logger,
  type BeforeApplicationShutdown,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { DATA_SOURCE, ensureConnected } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
import { drawerExpected } from '@pos/backend-cash-management';
import { forceCloseShift } from '@pos/backend-sales';

/** Jangan menutup kasir toko, hari yang masih berjalan atau meja yang belum lunas. */
export async function closeOwnerDays(tx: EntityManager, tid: string) {
  await selectTenant(tx, tid);
  const rows = await tx.query<
    { id: string; mid: string }[]
  >(`SELECT s.id,s.opened_by mid FROM sales.shifts s
    JOIN core.tenants t ON t.id=s.tenant_id
    JOIN identity.devices d ON d.id=s.device_id AND d.personal
    JOIN core.tenant_memberships m ON m.id=s.opened_by AND m.is_owner
    WHERE s.status='open' AND s.business_date<(now() AT TIME ZONE t.timezone)::date
    AND NOT EXISTS(SELECT FROM core.tenant_memberships WHERE NOT is_owner AND status='active')
    AND NOT EXISTS(SELECT FROM fnb.bills b WHERE b.body->>'shift'=s.id::text AND b.body->>'status'='open')
    FOR UPDATE OF s SKIP LOCKED`);
  for (const row of rows)
    await forceCloseShift(tx, row.id, row.mid, 'Belum dihitung', await drawerExpected(tx, row.id));
  return rows.length;
}
@Injectable()
export class OwnerDay implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private timer?: NodeJS.Timeout;
  private readonly logger = new Logger(OwnerDay.name);
  private running = false;
  constructor(@Inject(DATA_SOURCE) private readonly db: DataSource) {}
  onApplicationBootstrap() {
    void this.run();
    // Semua zona waktu Indonesia berganti hari pada menit 00 UTC. Ulangi tiap jam bila terkunci.
    this.timer = setInterval(() => {
      if (new Date().getUTCMinutes() === 0) void this.run();
    }, 60000);
  }
  beforeApplicationShutdown() {
    clearInterval(this.timer);
  }
  private async run() {
    if (this.running) return;
    this.running = true;
    try {
      await ensureConnected(this.db);
      const tenants = await this.db.query<{ workspace: string }[]>(
        'SELECT workspace FROM subscription.calendar',
      );
      for (const row of tenants) {
        try {
          await this.db.transaction((tx) => closeOwnerDays(tx, row.workspace));
        } catch (e) {
          this.logger.error(e);
        }
      }
    } catch (e) {
      this.logger.error(e);
    } finally {
      this.running = false;
    }
  }
}
