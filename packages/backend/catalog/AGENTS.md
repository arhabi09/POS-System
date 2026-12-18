# Pedoman modul catalog

Draft v0.2 · 18 Desember 2026

## Tanggung jawab

Produk, varian, barcode dan satuan. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [04](../../../docs/database/04-catalog.md).

**Invariant** — Jaga keunikan SKU aktif per tenant dan konsistensi konversi satuan.

## Batas modul

- Ekspor publik `CatalogModule` melalui `@pos/backend-catalog`. Ekspor juga mencakup migrasi, `masters`, `editMaster`, `products`, `lockCatalog`, `saveProduct` dan `markVariantUsed`. Ikuti [aturan katalog](../../../docs/database/04-catalog.md#implementasi-awal). Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-catalog test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat kontrak publik katalog dan harga jual. |
