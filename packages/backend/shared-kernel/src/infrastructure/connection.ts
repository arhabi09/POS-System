import type { DataSource } from 'typeorm';
let connecting: WeakMap<DataSource, Promise<void>> | undefined;

/** Menginisialisasi `DataSource` bila belum; panggilan serentak berbagi satu percobaan. */
export async function ensureConnected(dataSource: DataSource): Promise<void> {
  if (dataSource.isInitialized) return;
  connecting ??= new WeakMap();
  let attempt = connecting.get(dataSource);
  if (!attempt) {
    attempt = dataSource.initialize().then(
      () => {
        connecting?.delete(dataSource);
      },
      (error: unknown) => {
        connecting?.delete(dataSource);
        throw error;
      },
    );
    connecting.set(dataSource, attempt);
  }
  await attempt;
}
