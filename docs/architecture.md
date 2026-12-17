# Arsitektur backend — POS UMKM

Draft v0.7 · 17 Desember 2026

**Keputusan** — Backend menggunakan Clean Architecture. Aturan bisnis dan alur aplikasi harus bisa diuji tanpa menjalankan NestJS atau membuka koneksi database. Lihat [stack teknologi](tech-stack.md) untuk pilihan framework dan penyimpanan.

## Keputusan sistem

- **Modular monolith** — Satu backend modular memiliki dua proses, API dan worker. Keduanya menggunakan modul di `packages/backend/` sesuai [TDD 01](technical/01-monorepo.md). Setiap modul menyediakan facade publik untuk operasi lintas modul. Daftar modul, struktur lapisan dan aturan komunikasi ada di [TDD 02](technical/02-backend-architecture.md).
- **Monorepo** — Dashboard, kasir, backend dan paket bersama berada dalam satu repositori. Lihat [stack teknologi](tech-stack.md) untuk orkestrasi build.
- **REST** — Dashboard dan kasir mengakses backend melalui API REST, termasuk saat mengirim ulang transaksi offline.
- **Shared database + Row-Level Security (RLS)** — Data bisnis tiap usaha memiliki `tenant_id`. Backend memverifikasi keanggotaan pengguna sebelum menetapkan konteks usaha untuk transaksi database. Kebijakan RLS membatasi pembacaan dan penulisan sesuai konteks tersebut. Uji SaaS-02 dengan dua usaha, termasuk penggunaan ulang koneksi dan permintaan tanpa konteks usaha. Rincian penerapan ada di [TDD 04](technical/04-multi-tenancy.md).

## Batas dependensi

Dependensi kode mengarah ke dalam. Lapisan luar mengimplementasikan kontrak yang dibutuhkan lapisan dalam.

| Lapisan | Tanggung jawab | Contoh |
|---|---|---|
| Domain | Menjaga aturan bisnis tanpa dependensi pada lapisan lain | Menghitung HPP dan menolak jurnal yang tidak seimbang |
| Application | Mengatur urutan operasi, memanggil domain dan mendefinisikan kontrak akses data | Use case `CompleteSale` dan kontrak `SaleRepository` |
| Presentation | Memetakan permintaan dan identitas yang sudah diverifikasi ke input use case serta menerjemahkan hasil ke respons | Controller dan DTO NestJS |
| Infrastructure | Mengimplementasikan kontrak aplikasi untuk penyimpanan dan layanan eksternal | Repository PostgreSQL dan pengelola transaksi |

Modul NestJS menghubungkan implementasi ke kontrak saat aplikasi dimulai. Domain dan application tidak mengimpor controller, decorator NestJS, model ORM atau klien database.

## Akses data backend

Implementasi [ORM backend](tech-stack.md) berada di infrastructure. Usulan standar penerapannya meliputi hal berikut.

- **Data Mapper** — Pisahkan entity TypeORM dari objek domain. Repository menerjemahkan keduanya melalui mapper dan memenuhi kontrak yang ditentukan application.
- **Unit of Work** — Untuk satu penjualan, semua repository menggunakan `EntityManager` dari transaksi yang sama. Tetapkan konteks usaha hanya selama transaksi tersebut sebelum mengakses data usaha. Hindari repository global dalam transaksi. Strategi lock dan konkurensi ada di [TDD 08](technical/08-transactions.md).
- **Migrasi** — Gunakan `synchronize: false` dan simpan perubahan skema serta kebijakan RLS dalam migrasi berversi. Uji migrasi pada database kosong dan dari versi sebelumnya.

## Contoh penerapan yang diusulkan

Untuk menyelesaikan penjualan sesuai ACC-02 dan NFR-02 di [PRD](prd.md), gunakan alur berikut dalam satu transaksi database.

1. Controller membentuk perintah dari data struk dan konteks usaha yang telah diverifikasi.
2. `CompleteSale` memeriksa izin dan membuka transaksi melalui kontrak aplikasi. Kombinasi ID usaha dan ID transaksi harus unik, termasuk saat dua permintaan tiba bersamaan.
3. Untuk penjualan baru, domain menghitung HPP dan memvalidasi jurnal. Aplikasi menyimpan penjualan, catatan pembayaran, mutasi stok, jurnal dan perubahan shift dalam transaksi yang sama.
4. Jika satu penulisan gagal, batalkan seluruh perubahan database. Kirim konfirmasi sukses hanya setelah commit. Pembayaran eksternal yang sudah terjadi perlu direkonsiliasi terpisah.
5. Jika konfirmasi hilang, ikuti aturan pengiriman ulang dalam [sinkronisasi offline](sinkronisasi-offline.md).

## Cara menguji batas arsitektur

- **Domain** — jalankan contoh HPP dari skenario A PRD dan uji penolakan jurnal tidak seimbang dengan data di memori.
- **Application** — gunakan implementasi kontrak pengganti untuk memastikan permintaan tanpa izin berhenti sebelum penulisan.
- **Infrastructure** — uji dengan database nyata. Simulasikan kegagalan saat menyimpan jurnal dan dua permintaan identik bersamaan. Verifikasi rollback dan tidak adanya transaksi ganda.

## Keputusan terbuka

Batas modul sudah ditetapkan di [TDD 02](technical/02-backend-architecture.md). Kontrak endpoint dan mekanisme pekerjaan latar belakang masih perlu dibahas di TDD 05 dan TDD 15.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan Clean Architecture untuk backend dan uraikan contoh penerapan pada penjualan. |
| 0.2 | 17 Desember 2026 | Tetapkan modular monolith, monorepo, REST dan isolasi tenant dengan RLS. |
| 0.3 | 17 Desember 2026 | Jelaskan batas akses data dan usulan standar transaksi serta migrasi TypeORM. |
| 0.4 | 17 Desember 2026 | Perjelas dua proses backend dan lokasi modul bersama. |
| 0.5 | 17 Desember 2026 | Tautkan standar implementasi modul di TDD 02 dan perbarui keputusan terbuka. |
| 0.6 | 17 Desember 2026 | Tautkan rincian RLS di TDD 04. |
| 0.7 | 17 Desember 2026 | Tautkan strategi lock dan konkurensi di TDD 08. |
