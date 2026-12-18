# Pedoman modul core

Draft v0.3 · 18 Desember 2026

## Tanggung jawab

Tenant, membership, outlet, gudang dan terminal kasir. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [01](../../../docs/database/01-core.md).

**Invariant** — Pastikan membership, outlet, gudang dan terminal berada dalam tenant yang sesuai.

Migrasi terminal mengizinkan kasir lokal tanpa akun global. Pemilik tetap wajib memiliki akun.

## Batas modul

- Ekspor publik `CoreModule` melalui `@pos/backend-core`. Modul juga mengekspor migrasi dan fungsi atau data untuk dashboard (`selectTenant`, `directory`, `addMember`, `createWorkspace`, `addOutlet`). Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-core test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat migrasi dan kontrak awal untuk akun dan onboarding. |
| 0.3 | 18 Desember 2026 | Catat batas akses dan data terminal kasir. |
