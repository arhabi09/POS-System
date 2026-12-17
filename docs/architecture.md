# Arsitektur backend — POS UMKM

Draft v0.2 · 17 Desember 2026

**Keputusan** — Backend menggunakan Clean Architecture. Aturan bisnis dan alur aplikasi harus bisa diuji tanpa menjalankan NestJS atau membuka koneksi database. Lihat [stack teknologi](tech-stack.md) untuk pilihan framework dan penyimpanan.

## Keputusan sistem

- **Modular monolith** — Modul penjualan, inventori dan pembukuan berjalan dalam satu aplikasi backend. Setiap modul menyediakan kontrak aplikasi untuk operasi lintas modul.
- **Monorepo** — Dashboard, kasir, backend dan paket bersama berada dalam satu repositori. Lihat [stack teknologi](tech-stack.md) untuk orkestrasi build.
- **REST** — Dashboard dan kasir mengakses backend melalui API REST, termasuk saat mengirim ulang transaksi offline.
- **Shared database + Row-Level Security (RLS)** — Data bisnis tiap usaha memiliki `tenant_id`. Backend memverifikasi keanggotaan pengguna sebelum menetapkan konteks usaha untuk transaksi database. Kebijakan RLS membatasi pembacaan dan penulisan sesuai konteks tersebut. Uji SaaS-02 dengan dua usaha, termasuk penggunaan ulang koneksi dan permintaan tanpa konteks usaha.

## Batas dependensi

Dependensi kode mengarah ke dalam. Lapisan luar mengimplementasikan kontrak yang dibutuhkan lapisan dalam.

| Lapisan | Tanggung jawab | Contoh |
|---|---|---|
| Domain | Menjaga aturan bisnis tanpa dependensi pada lapisan lain | Menghitung HPP dan menolak jurnal yang tidak seimbang |
| Application | Mengatur urutan operasi, memanggil domain dan mendefinisikan kontrak akses data | Use case `CompleteSale` dan kontrak `SaleRepository` |
| Presentation | Memetakan permintaan dan identitas yang sudah diverifikasi ke input use case serta menerjemahkan hasil ke respons | Controller dan DTO NestJS |
| Infrastructure | Mengimplementasikan kontrak aplikasi untuk penyimpanan dan layanan eksternal | Repository PostgreSQL dan pengelola transaksi |

Modul NestJS menghubungkan implementasi ke kontrak saat aplikasi dimulai. Domain dan application tidak mengimpor controller, decorator NestJS, model ORM atau klien database.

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

Batas rinci tiap modul, kontrak endpoint dan pemrosesan latar belakang masih perlu dibahas.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan Clean Architecture untuk backend dan uraikan contoh penerapan pada penjualan. |
| 0.2 | 17 Desember 2026 | Tetapkan modular monolith, monorepo, REST dan isolasi tenant dengan RLS. |
