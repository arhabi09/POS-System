import { describe, expect, it } from 'vitest';

import { InfrastructureError } from '../domain/errors.js';
import { RequestContextStore, type RequestContext } from './request-context.js';
import { TransactionContext } from './transaction-context.js';

const ctx: RequestContext = {
  requestId: 'r1',
  correlationId: 'c1',
  tenantId: 't1',
  actorType: 'user',
  timezone: 'Asia/Jakarta',
  businessDate: '2026-12-17',
};

describe('RequestContextStore', () => {
  it('throws REQUEST_CONTEXT_MISSING outside a request', () => {
    const store = new RequestContextStore();
    expect(store.get()).toBeUndefined();
    expect(() => store.require()).toThrow(InfrastructureError);
    try {
      store.require();
    } catch (error) {
      expect((error as InfrastructureError).code).toBe('REQUEST_CONTEXT_MISSING');
    }
  });

  it('keeps the context across awaits', async () => {
    const store = new RequestContextStore();
    const tenant = await store.run(ctx, async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      return store.require().tenantId;
    });
    expect(tenant).toBe('t1');
    expect(store.get()).toBeUndefined();
  });

  it('isolates concurrent requests', async () => {
    const store = new RequestContextStore();
    const results = await Promise.all(
      ['a', 'b'].map((tenantId) =>
        store.run({ ...ctx, tenantId }, async () => {
          await new Promise((resolve) => setTimeout(resolve, tenantId === 'a' ? 5 : 1));
          return store.require().tenantId;
        }),
      ),
    );
    expect(results).toEqual(['a', 'b']);
  });
});

describe('TransactionContext', () => {
  it('exposes the active manager only inside run', async () => {
    const tx = new TransactionContext<{ id: string }>();
    expect(tx.current()).toBeUndefined();
    await tx.run({ id: 'm1' }, async () => {
      await Promise.resolve();
      expect(tx.current()).toEqual({ id: 'm1' });
    });
    expect(tx.current()).toBeUndefined();
  });
});

describe('shared storage', () => {
  it('shares request context across store instances', () => {
    const writer = new RequestContextStore();
    const reader = new RequestContextStore();
    writer.run(ctx, () => {
      expect(reader.require().requestId).toBe('r1');
    });
  });

  it('shares the active transaction across instances', () => {
    const writer = new TransactionContext<{ id: string }>();
    const reader = new TransactionContext<{ id: string }>();
    writer.run({ id: 'm2' }, () => {
      expect(reader.current()).toEqual({ id: 'm2' });
    });
  });
});
