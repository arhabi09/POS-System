# TDD 18 — Strategi pengujian

Aktif v1.1 · 22 Desember 2026

Keputusan di dokumen ini sudah disepakati. Kriteria penerimaan berasal dari [PRD](../prd.md). Bagian verifikasi di setiap TDD menjadi daftar uji teknis yang wajib dicakup.

## Lapisan uji

| Lapisan | Alat | Cakupan |
|---|---|---|
| Unit | Vitest | Domain, policy, `@pos/business-logic`, mapper dan komponen |
| Integrasi backend | Vitest + Testcontainers PostgreSQL 18 dan Redis | Repository, Unit of Work, RLS, migrasi, outbox dan job |
| Kontrak | Skema Zod dan perbandingan OpenAPI | Kompatibilitas API dan event |
| Arsitektur | dependency-cruiser dan tes metadata | Aturan dependensi, use case tanpa izin dan tabel tanpa RLS |
| Konkurensi | Testcontainers PostgreSQL | Skenario [TDD 08](08-transactions.md#verifikasi-saat-implementasi) |
| E2E web | Playwright | Alur Owner, Admin dan Akuntan |
| E2E mobile | Maestro di emulator dan perangkat pilot | Alur kasir, offline dan pemulihan |
| Beban | k6 | API transaksi, sinkronisasi dan laporan |
| Performa perangkat | Pengukuran di Android 8 RAM 2 GB | NFR-03 |

Database tidak di-mock pada uji integrasi. Uji integrasi memakai PostgreSQL asli dengan RLS aktif dan role `pos_app`.

## Fixture bersama

- Skenario penerimaan PRD, seperti contoh HPP, pembelian, opname dan tutup buku, ditulis sebagai fixture di `@pos/testing`.
- Fixture yang sama dijalankan terhadap `@pos/business-logic` di Node, web dan mobile untuk memastikan hasil identik.
- Matriks peran dan izin domain 02 menjadi fixture uji otorisasi sesuai [TDD 07](07-authorization.md#verifikasi-saat-implementasi).
- Data uji memakai dua tenant dengan SKU yang sama untuk uji isolasi.

## Skenario wajib

- Isolasi tenant sesuai [TDD 04](04-multi-tenancy.md#pengujian-isolasi).
- Pengiriman ulang dan konflik sinkronisasi sesuai NFR-02 dan NFR-10.
- Operasi offline 24 jam dan pemulihan antrean sesuai NFR-01 dan NFR-09.
- Kegagalan audit membatalkan perubahan sesuai NFR-07.
- Pembulatan nominal sesuai NFR-05.

## Target cakupan

| Area | Target cakupan baris |
|---|---|
| Domain dan `@pos/business-logic` | 90% |
| Application | 80% |
| Keseluruhan backend | 75% |

Angka cakupan menjadi sinyal, bukan tujuan. Review memastikan aturan bisnis penting memiliki uji eksplisit.

## Kapan uji dijalankan

| Pemicu | Uji |
|---|---|
| Setiap PR | Unit, integrasi, kontrak, arsitektur dan konkurensi untuk paket yang berubah |
| Merge ke `main` | Semua uji dan E2E web di staging |
| Sebelum rilis production | E2E web dan mobile, uji migrasi dari rilis sebelumnya dan smoke test |
| Mingguan dan sebelum pilot | Uji beban k6 dan pengukuran perangkat |

## Uji yang tidak stabil

Uji yang gagal acak dikarantina dalam 24 jam, diberi issue dan diperbaiki sebelum dikembalikan. Retry otomatis tidak dipakai untuk menyembunyikan uji yang tidak stabil.

## Hardening pilot

| Kriteria | Verifikasi lokal dan batas uji |
|---|---|
| NFR-03 | Dalam build debug buka Pengaturan, Printer dan perangkat, Benchmark. Emulator Android 16 dengan RAM 2.560 MB, 10.000 SKU sintetis dan 100 transaksi satu baris menghasilkan p95 pencarian, penambahan dan kalkulasi 1,54 ms serta penyimpanan lokal 9,39 ms. Basis data uji terpisah. Pengukuran tidak mencakup render, jaringan atau cetak. Ulangi pada Android 8 RAM 2 GB termasuk respons layar sebelum pilot. |
| NFR-04 | Uji integrasi sesi, PIN, ekspor dan anonimisasi. [Latihan pemulihan](16-security.md#cadangan-dan-latihan-pemulihan) PostgreSQL 18 lokal cocok untuk 1.694 penjualan, 217 refund, 7.440 baris jurnal event, 5.720 mutasi dan 124 aktivitas serta total penjualan, refund dan jurnal. Data sintetis kumulatif. Uji jadwal, penyimpanan dan pemulihan lingkungan tujuan masih diperlukan. |
| NFR-05 | Uji presisi harga empat desimal, penambahan kuantitas pecahan, pembulatan keranjang, alokasi, stok, HPP dan jurnal. |
| NFR-06 | Build Android arm64, pemeriksaan visual layar printer dan pratinjau 58/80 mm serta simulasi antrean putus-sambung. Di lokasi pilot pindai barcode, cetak lewat Bluetooth dan USB, buka laci, cetak tiket dapur, putuskan printer dan ulangi. Cocokkan nomor struk dan pastikan jumlah penjualan tidak bertambah. |
| NFR-07 | Paksa benturan sumber audit setelah pembaruan harga, periksa rollback, larangan edit dan hapus, serta data log tanpa PIN pengujian. |
| NFR-08 | Periksa ambang lima, refund keenam, pengiriman ulang, filter, tinjauan ganda dan isolasi dengan Owner usaha terpisah. |

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan lapisan uji, fixture bersama, skenario wajib, target cakupan dan jadwal uji. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
| 1.1 | 22 Desember 2026 | Rekam bukti uji modul 9 dan syarat validasi perangkat fisik. |
