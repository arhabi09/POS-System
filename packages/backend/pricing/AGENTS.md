# Pedoman modul pricing

Draft v0.4 · 29 Desember 2026

## Tanggung jawab

Daftar harga, promo dan mesin diskon. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [04](../../../docs/database/04-catalog.md), [07](../../../docs/database/07-sales.md).

**Invariant** — Hitung ulang harga dan diskon di server dengan aturan yang berlaku saat transaksi.

## Batas modul

`savePrices` menerima ID pengguna web atau `{ member: mid }` dari sesi kasir yang sudah diverifikasi. Jangan ambil pelaku dari payload produk. Pertahankan [histori harga](../../../docs/database/04-catalog.md#identitas-dan-histori) saat membaca perubahan dari kedua jalur.

- Ekspor publik `PricingModule` melalui `@pos/backend-pricing`. Ekspor juga mencakup migrasi, `quote`, `savePrices` dan `priceHistory`. Ikuti [aturan katalog](../../../docs/database/04-catalog.md#implementasi-awal). Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- `quote` berasal dari `@pos/business-logic` agar perangkat offline dan server menghitung harga yang sama. Ubah aturan harga di sana, bukan di modul ini.
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-pricing test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat kontrak publik katalog dan harga jual. |
| 0.3 | 18 Desember 2026 | Catat quote bersama di business-logic. |
| 0.4 | 29 Desember 2026 | Perluas pelaku savePrices untuk kasir lokal. |
