# Pedoman modul shared-kernel

Draft v0.1 · 18 Desember 2026

## Tanggung jawab

Primitive teknis dan konteks bersama sesuai [TDD 02](../../../docs/technical/02-backend-architecture.md#shared-kernel).

**Invariant** — Jaga domain dan application tetap bebas NestJS dan TypeORM. Gunakan satu konteks transaksi per alur.

## Batas modul

- Ekspor primitive dan `SharedKernelModule` melalui indeks utama. Adapter TypeORM dan migrasi tersedia lewat `@pos/backend-shared-kernel/database`. Tidak ada facade atau event bisnis aktif.
- Jangan mengimpor aplikasi atau modul bisnis. Batasi adapter database pada infrastructure.
- Jalankan `pnpm --filter @pos/backend-shared-kernel test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
