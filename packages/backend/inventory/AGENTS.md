# Pedoman modul inventory

Draft v0.7 · 22 Desember 2026

## Tanggung jawab

Ledger stok, saldo, HPP, perpindahan dan opname. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [05](../../../docs/database/05-inventory.md).

**Invariant** — Setiap perubahan saldo harus dapat ditelusuri ke mutasi stok. Jaga konsistensi nilai persediaan dan HPP.

## Batas modul

Batasi `KitchenStock` untuk pemanggilan internal. Pisahkan reservasi, pelepasan, limbah, konsumsi produksi dan penerimaan hasil. Lihat [alur Modul 6](../../../docs/database/08-fnb.md#modul-6--fb).

Gunakan `PurchaseAction` dari API internal untuk penerimaan, retur dan koreksi biaya. Pembelian membuat jurnal dokumen melalui transaksi pemanggil.

- Ekspor publik `InventoryModule` melalui `@pos/backend-inventory`. Modul juga mengekspor migrasi dan fungsi atau data untuk dashboard (`initializeLocations`), `applyStock`, `inventory` dan `stockCard`. `applyStock` menerima callback untuk menandai varian terpakai dan memposting jurnal agar modul ini tidak mengimpor catalog atau accounting. Ikuti [aturan inventori](../../../docs/database/05-inventory.md#implementasi-awal). `applyStock` juga menerima aksi internal `SaleAction` dan `ReturnAction` dan opsi `businessDate`, lalu mengembalikan `short`. Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-inventory test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat migrasi dan kontrak awal untuk akun dan onboarding. |
| 0.3 | 18 Desember 2026 | Catat kontrak publik saldo, mutasi, opname dan kartu stok. |
| 0.4 | 18 Desember 2026 | Catat aksi internal penjualan. |
| 0.5 | 18 Desember 2026 | Catat aksi internal retur penjualan. |
| 0.6 | 22 Desember 2026 | Catat kontrak dan batas akses pembelian. |
| 0.7 | 22 Desember 2026 | Catat integrasi F&B Modul 6. |
