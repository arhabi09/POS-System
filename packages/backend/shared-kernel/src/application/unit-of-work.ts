/**
 * Menjalankan pekerjaan dalam satu transaksi database. Implementasi TypeORM
 * menyimpan transaksi aktif di TransactionContext. Tanpa I/O eksternal di dalamnya (TDD 08).
 */
export interface UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}
