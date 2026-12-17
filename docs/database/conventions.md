# Konvensi database POS UMKM

Draft v0.2 · 17 Desember 2026

Konvensi ini berlaku untuk [seluruh domain](README.md). Tipe kolom mengacu pada PostgreSQL. Pemetaan penyimpanan lokal SQLite akan dijabarkan saat mendesain sinkronisasi. Schema per modul, migrasi, index dan partisi ada di [TDD 03](../technical/03-database.md).

## Nama dan identitas

| Objek | Aturan | Contoh |
|---|---|---|
| Tabel | snake_case, jamak | `sales_orders` |
| Kolom | snake_case | `created_at` |
| Primary key | `id` | `id` |
| Foreign key | `<entity>_id` | `product_id` |
| Boolean | Awalan `is_` atau `has_` | `is_active` |
| Unique constraint | Awalan `uq_` | `uq_products_tenant_sku` |
| Index | Awalan `idx_` | `idx_products_tenant_id` |
| Foreign key constraint | Awalan `fk_` | `fk_sales_orders_customer` |

Gunakan UUID v7 sebagai primary key. Kasir dapat membuat ID saat offline dan harus mempertahankannya saat [mengirim ulang transaksi](../sinkronisasi-offline.md). Gunakan tanggal bisnis untuk menentukan periode pembukuan.

## Kolom standar data master milik usaha

| Kolom | Tipe | Makna |
|---|---|---|
| `id` | UUID | Identitas record |
| `tenant_id` | UUID | Usaha pemilik data |
| `created_at` | TIMESTAMPTZ | Waktu pembuatan |
| `created_by` | UUID | Pembuat |
| `updated_at` | TIMESTAMPTZ | Waktu perubahan terakhir |
| `updated_by` | UUID | Pengubah terakhir |
| `deleted_at` | TIMESTAMPTZ | Waktu penghapusan logis, kosong selama aktif |
| `deleted_by` | UUID | Pelaku penghapusan logis |
| `version` | INTEGER | Versi untuk optimistic locking |

Saat mengubah data, cocokkan versi tersimpan dengan versi yang dibaca pengguna. Jika cocok, naikkan versi dalam operasi yang sama. Jika berbeda, laporkan konflik agar perubahan pengguna lain tetap tersimpan.

Ikuti [aturan isolasi tenant](../architecture.md#keputusan-sistem). Kode bisnis seperti SKU unik dalam satu usaha. Relasi antarrecord milik usaha harus memastikan kedua sisi berada di tenant yang sama. Contoh implementasi yang diusulkan adalah foreign key gabungan `(tenant_id, product_id)` ke pasangan unik `products(tenant_id, id)`.

## Presisi dan waktu

| Data | Tipe | Contoh |
|---|---|---|
| Nominal uang | NUMERIC(19,4) | 15000.0000 |
| Harga modal per unit | NUMERIC(19,6) | 12500.123456 |
| Kuantitas | NUMERIC(19,6) | 1.500000 |
| Persentase | NUMERIC(9,6) | 11.000000 berarti 11% |
| Waktu kejadian | TIMESTAMPTZ | 2026-12-17T03:00:00Z |
| Tanggal bisnis | DATE | 2026-12-17 |
| Metadata tambahan | JSONB | Informasi perangkat |
| Status | VARCHAR + CHECK | completed |

Gunakan pustaka desimal di [stack teknologi](../tech-stack.md) untuk perhitungan TypeScript. Pertahankan angka sebagai string desimal saat melintasi API agar tidak melewati konversi floating point. Terapkan pembulatan akhir sesuai NFR-05 di [PRD](../prd.md#4-persyaratan-lintas-modul). Tentukan tanggal bisnis berdasarkan zona waktu outlet, termasuk ketika transaksi baru tersinkron pada hari berikutnya.

## Penghapusan dan koreksi

| Kelompok | Aturan |
|---|---|
| Produk, pelanggan, supplier dan kategori | Soft delete. Sembunyikan dari pilihan baru dan pertahankan referensi historis. |
| Penjualan selesai, pembayaran dibukukan, mutasi stok dan jurnal dibukukan | Immutable. Buat transaksi pembalik atau kompensasi dengan referensi ke transaksi asal. |
| Log audit | Append-only. Tambahkan peristiwa baru untuk setiap koreksi. |

Kolom edit dan penghapusan pada data master tidak berlaku untuk catatan immutable. Misalnya, retur satu unit menghasilkan dokumen retur, mutasi dan jurnal terkait tanpa mengubah struk awal. Penghapusan atau anonimisasi identitas pelanggan mengikuti NFR-04 secara terpisah dari soft delete.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan penamaan, UUID v7, kolom audit, presisi, isolasi usaha dan aturan koreksi. |
| 0.2 | 17 Desember 2026 | Tautkan penerapan fisik di TDD 03. |
