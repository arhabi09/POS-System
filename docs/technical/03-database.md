# TDD 03 — Database fisik

Aktif v1.1 · 18 Desember 2026

Keputusan di dokumen ini sudah disepakati. Dokumen ini menjelaskan penerapan fisik [konvensi database](../database/conventions.md) di PostgreSQL. Penamaan, UUID v7, kolom standar, presisi dan aturan koreksi tetap mengacu ke konvensi tersebut. Batas modul mengikuti [TDD 02](02-backend-architecture.md). RLS dibahas di TDD 04.

## PostgreSQL

| Item | Keputusan |
|---|---|
| Versi | PostgreSQL 18 atau lebih baru |
| ID | Aplikasi dan perangkat membuat UUID v7. `uuidv7()` bawaan hanya menjadi fallback. |
| Ekstensi | `pgcrypto` untuk hash, `pg_trgm` untuk pencarian teks dan `btree_gist` jika membutuhkan exclusion constraint |

## Schema per modul

Setiap modul backend memiliki schema PostgreSQL sendiri, misalnya `sales.orders` dan `inventory.stock_movements`. Nama tabel di dalam schema mengikuti konvensi snake_case jamak. Modul hanya menulis ke schema miliknya. `reporting` membaca melalui view dan read model di schema `reporting`. Grant per schema menegaskan batas ini.

## Migrasi

Saat volume lokal pertama kali dibuat, [skrip inisialisasi](../../infrastructure/docker/postgres/init/00-roles.sh) membuat empat role dan membatasi hak database. Lingkungan lain harus menyediakan role yang sama sebelum migrasi. Runner di `apps/worker/src/migrate.ts` memakai `pos_migrator` untuk menyiapkan `shared_kernel` sebagai tempat riwayat migrasi. Migrasi fondasi membuat 21 schema lain sesuai [daftar modul](02-backend-architecture.md#modul-backend). Tanda hubung pada nama modul menjadi garis bawah. Schema `jobs` dikelola pg-boss secara terpisah.

Daftarkan kelas migrasi baru pada daftar `migrations` di runner. Tabel modul baru tidak otomatis mendapat grant. Panggil [fungsi RLS](04-multi-tenancy.md#kebijakan-rls) dalam migrasi pembuat tabel tenant untuk memberikan DML kepada aplikasi dan SELECT kepada pembaca. Berikan hak tabel global secara eksplisit sesuai kebutuhan.

- Gunakan migrasi TypeORM dengan `synchronize: false`.
- Setiap modul menyimpan migrasi di folder `migrations/` miliknya. Satu runner menjalankan semua migrasi berdasarkan urutan timestamp.
- Format nama file adalah `<yyyyMMddHHmmss>-<modul>-<deskripsi>.ts`, misalnya `20261217093000-sales-create-orders.ts`.
- Production hanya bergerak maju. Fungsi `down` dipakai di local dan test. Pembatalan di production memakai migrasi baru.
- Perubahan yang tidak kompatibel memakai pola expand–contract: tambah struktur baru, isi data, pindahkan kode, lalu hapus struktur lama. Aplikasi kasir versi lama harus tetap bisa sinkron selama masa transisi.
- Kebijakan RLS, trigger, view, fungsi dan grant ditulis di migrasi. Tidak ada perubahan skema manual.
- CI menjalankan migrasi dari database kosong dan dari versi rilis sebelumnya, lalu menolak drift antara hasil migrasi dan entity.

## Role database

| Role | Hak |
|---|---|
| `pos_migrator` | Pemilik schema. Dipakai hanya oleh proses migrasi. |
| `pos_app` | Dipakai API dan worker. Boleh DML, tidak boleh DDL dan tidak memiliki `BYPASSRLS`. |
| `pos_readonly` | Untuk support dan analisis. Hanya SELECT dan tetap dibatasi RLS. |

Role `pos_maintenance` untuk pekerjaan lintas tenant dijelaskan di [TDD 04](04-multi-tenancy.md#operasi-lintas-tenant).

## Index

- Index tabel milik usaha diawali `tenant_id`, misalnya `(tenant_id, outlet_id, business_date)`.
- Data yang memakai soft delete menggunakan partial index `WHERE deleted_at IS NULL`.
- Unique constraint bisnis berlaku per tenant dan mengabaikan data terhapus, misalnya `uq_products_tenant_sku`.
- Pencarian produk memakai index GIN `pg_trgm` pada nama, SKU dan barcode.
- Setiap foreign key memiliki index.
- PR yang menambah query berat melampirkan hasil `EXPLAIN`.

## Partisi

| Tabel | Kunci partisi |
|---|---|
| Log audit | Bulanan berdasarkan `created_at`, sesuai [domain 11](../database/11-audit-sync.md) |
| Mutasi stok | Bulanan berdasarkan `business_date` |
| Baris jurnal | Bulanan berdasarkan `business_date` |
| Outbox dan inbox sinkronisasi | Bulanan. Partisi lama dihapus setelah masa retensi. |
| Penjualan | Tidak dipartisi di MVP. Evaluasi ulang berdasarkan volume data. |

Worker membuat partisi beberapa bulan sebelum dibutuhkan. Partisi default menjadi pengaman jika jadwal pembuatan terlambat.

## Penomoran dokumen

Nomor struk mengikuti aturan [penjualan](../database/07-sales.md). Dokumen yang dibuat server, seperti PO, faktur dan jurnal, memakai tabel `document_sequences` dengan kunci `(tenant_id, outlet_id, doc_type, period)`. Nomor berikutnya diambil dengan `UPDATE … RETURNING` dalam transaksi pembuat dokumen. `SEQUENCE` PostgreSQL tidak dipakai karena nomor dokumen harus per tenant dan tanpa lompatan.

## Constraint database

- `CHECK` untuk status, kuantitas positif dan persentase 0–100.
- Foreign key gabungan `(tenant_id, <entity>_id)` sesuai konvensi.
- Trigger menolak `UPDATE` dan `DELETE` pada tabel immutable, yaitu penjualan selesai, mutasi stok, jurnal yang diposting dan log audit.
- Constraint trigger yang ditunda sampai commit memastikan debit dan kredit setiap jurnal seimbang.

## Seed data

| Jenis | Isi | Lingkungan |
|---|---|---|
| Sistem | Daftar izin, peran bawaan, template daftar akun dan satuan dasar | Semua |
| Tenant baru | Dibuat oleh use case onboarding, bukan seed | — |
| Demo | Satu usaha retail dan satu usaha F&B beserta transaksi contoh | Local dan staging |

Seed sistem bersifat idempotent sehingga aman dijalankan ulang.

## Verifikasi saat implementasi

- Migrasi berhasil dari database kosong dan dari rilis sebelumnya tanpa drift.
- `pos_app` gagal menjalankan DDL dan gagal membaca data tenant lain.
- `UPDATE` pada mutasi stok atau jurnal yang diposting ditolak database.
- Jurnal tidak seimbang gagal saat commit.
- Dua permintaan nomor dokumen bersamaan menghasilkan nomor berurutan tanpa duplikat.
- Penulisan ke bulan tanpa partisi khusus tetap berhasil melalui partisi default.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan PostgreSQL 18+, schema per modul, migrasi, role, index, partisi, penomoran, constraint dan seed. |
| 0.2 | 17 Desember 2026 | Rujuk role pemeliharaan di TDD 04. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
| 1.1 | 18 Desember 2026 | Catat bootstrap role, runner TypeORM dan pemberian hak akses tabel. |
