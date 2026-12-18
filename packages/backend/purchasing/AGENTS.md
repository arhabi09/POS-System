# Pedoman modul purchasing

Draft v0.1 · 18 Desember 2026

## Tanggung jawab

Supplier, pembelian, penerimaan, utang dan retur. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [06](../../../docs/database/06-purchasing.md).

**Invariant** — Gunakan jumlah yang benar-benar diterima sebagai dasar penambahan stok. Hindari posting penerimaan ganda.

## Batas modul

- Ekspor publik `PurchasingModule` melalui `@pos/backend-purchasing`. Belum ada facade atau event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-purchasing test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
