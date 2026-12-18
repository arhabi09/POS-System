# Pedoman modul fnb

Draft v0.1 · 18 Desember 2026

## Tanggung jawab

Resep, modifier, meja dan dapur. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [08](../../../docs/database/08-fnb.md).

**Invariant** — Tolak siklus resep dan pertahankan versi resep yang digunakan pesanan.

## Batas modul

- Ekspor publik `FnbModule` melalui `@pos/backend-fnb`. Belum ada facade atau event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-fnb test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
