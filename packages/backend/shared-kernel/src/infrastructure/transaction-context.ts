import { AsyncLocalStorage } from 'node:async_hooks';

/** Satu storage per proses agar repository dan Unit of Work memakai transaksi yang sama. */
const storage = new AsyncLocalStorage<unknown>();

/** Menyimpan transaksi database aktif agar repository memakai transaksi yang sama. */
export class TransactionContext<TManager> {
  run<T>(manager: TManager, fn: () => T): T {
    return storage.run(manager, fn);
  }

  current(): TManager | undefined {
    return storage.getStore() as TManager | undefined;
  }
}
