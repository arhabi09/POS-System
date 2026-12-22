# Pedoman modul audit

Draft v0.2 · 22 Desember 2026

## Tanggung jawab

Jejak audit dan pemantauan aktivitas. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [11](../../../docs/database/11-audit-sync.md).

**Invariant** — Pertahankan riwayat tanpa pembaruan atau penghapusan entri. Jangan rekam rahasia autentikasi.

## Batas modul

- Ekspor publik `AuditModule` dan migrasi `Pilot1798000000000` melalui `@pos/backend-audit`. Belum ada facade atau event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-audit test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 22 Desember 2026 | Catat ekspor migrasi dan trigger audit. |
