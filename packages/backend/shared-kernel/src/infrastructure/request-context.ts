import { AsyncLocalStorage } from 'node:async_hooks';

import { InfrastructureError } from '../domain/errors.js';

/** Konteks request sesuai TDD 02. Identitas diambil dari sesi terverifikasi, bukan body request. */
export interface RequestContext {
  requestId: string;
  correlationId: string;
  tenantId: string;
  outletId?: string;
  userId?: string;
  membershipId?: string;
  deviceId?: string;
  sessionId?: string;
  actorType: 'user' | 'employee' | 'system';
  timezone: string;
  businessDate: string;
}

/** Satu storage per proses agar semua instance membaca konteks yang sama. */
const storage = new AsyncLocalStorage<RequestContext>();

export class RequestContextStore {
  private readonly storage = storage;

  run<T>(context: RequestContext, fn: () => T): T {
    return this.storage.run(context, fn);
  }

  get(): RequestContext | undefined {
    return this.storage.getStore();
  }

  require(): RequestContext {
    const context = this.storage.getStore();
    if (!context) {
      throw new InfrastructureError(
        'REQUEST_CONTEXT_MISSING',
        'Konteks request tidak tersedia. Pastikan kode berjalan di dalam request atau job.',
      );
    }
    return context;
  }
}
