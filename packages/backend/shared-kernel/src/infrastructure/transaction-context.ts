import { AsyncLocalStorage } from 'node:async_hooks';

/** Menyimpan transaksi database aktif agar repository memakai transaksi yang sama. */
export class TransactionContext<TManager> {
  private readonly storage = new AsyncLocalStorage<TManager>();

  run<T>(manager: TManager, fn: () => T): T {
    return this.storage.run(manager, fn);
  }

  current(): TManager | undefined {
    return this.storage.getStore();
  }
}
