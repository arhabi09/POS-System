import type { DataSource, EntityManager } from 'typeorm';
import type { UnitOfWork } from '../application/unit-of-work.js';
import { RequestContextStore } from './request-context.js';
import { TransactionContext } from './transaction-context.js';
import { ensureConnected } from './connection.js';

export class TenantUnitOfWork implements UnitOfWork {
  private readonly requests = new RequestContextStore();
  private readonly transactions = new TransactionContext<EntityManager>();
  constructor(private readonly source: DataSource) {}
  async run<T>(work: () => Promise<T>): Promise<T> {
    const { tenantId } = this.requests.require();
    const active = this.transactions.current();
    if (active) {
      if (active.dataSource !== this.source || active.queryRunner?.data.tenantId !== tenantId) {
        throw new Error('Konteks tenant berubah di dalam transaksi.');
      }
      return work();
    }
    await ensureConnected(this.source);
    return this.source.transaction('READ COMMITTED', async (manager) => {
      await manager.query("SELECT set_config('app.tenant_id', $1::uuid::text, true)", [tenantId]);
      if (!manager.queryRunner) throw new Error('Transaksi tidak aktif.');
      manager.queryRunner.data.tenantId = tenantId;
      return this.transactions.run(manager, work);
    });
  }
}
