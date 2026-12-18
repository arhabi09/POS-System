# Pedoman modul reporting

Draft v0.1 · 18 Desember 2026

## Tanggung jawab

Query laporan, agregasi dan ekspor. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [12](../../../docs/database/12-reporting.md).

**Invariant** — Gunakan hanya read model yang disetujui dan pertahankan batas tenant serta cakupan outlet pada ekspor.

## Batas modul

- Ekspor publik `ReportingModule` melalui `@pos/backend-reporting`. Belum ada facade atau event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-reporting test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
