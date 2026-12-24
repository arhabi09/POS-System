import type { DataSource } from 'typeorm';
import { recordError, type ServerError } from '@pos/backend-platform';

/** Pencatat error server. Kegagalan mencatat tidak boleh mengganggu respons atau membanjiri database. */
export function errorSink(source: DataSource, log: () => void) {
  let running = 0;
  return (error: ServerError) => {
    if (running >= 5 || !source.isInitialized) return;
    running += 1;
    void recordError(source.manager, error)
      .catch(log)
      .finally(() => {
        running -= 1;
      });
  };
}
