# TDD 23 — Konsol pemantauan platform

Draft v0.4 · 29 Desember 2026

Dokumen ini menjabarkan kebutuhan [OPS-01 sampai OPS-14](../prd.md#konsol-pengelola-platform). Hanya pemilik platform yang dapat memakai konsol. Aturan dasar superadmin tetap di [TDD 04](04-multi-tenancy.md#akses-superadmin) dan [TDD 06](06-authentication.md#superadmin).

## Batas

- Pemilik dapat mengatur akses akun, Free, penagihan aplikasi, promo dan telemetri. Tidak ada fitur masuk sebagai pengguna toko.
- Nilai uang terbatas pada langganan aplikasi. Omzet, struk, HPP, harga produk, stok, pelanggan dan buku besar usaha tetap privat.
- Nama dan email tersedia untuk pengelolaan akun dan staf. Pembukaan detail toko tercatat. Log teknis tidak memuat isi formulir atau kata kunci pencarian.

## Akses Free

Satu identitas mengatur seluruh konsol, termasuk pemberian dan pencabutan Free.

1. Pada instalasi baru, [buat akun pertama](#masuk-dan-sesi). Ambil UUID akun konsol pemilik melalui `pnpm admin:id <email>`. Perintah ini membaca akun aktif tanpa menerbitkan ulang kata sandi atau mereset autentikator.
2. Pasang UUID sebagai `CMS_OWNER_ID` di lingkungan API dan mulai ulang API. Ganti konfigurasi lama `FREE_PLAN_ADMIN_ID` jika ada. Tanpa `CMS_OWNER_ID`, seluruh API konsol mengembalikan 404. Menghapusnya tidak mencabut akses toko yang sudah diberikan.
3. Masuk dengan autentikator, buka **Toko**, pilih usaha dan konfirmasi **Berikan Free** atau **Cabut Free**. Periksa nama usaha sebelum menyetujui.

Server membandingkan UUID sesi dengan konfigurasi. Detail mengembalikan `canManageFree` tanpa membuka UUID pemilik. API memeriksa sesi dan cakupan toko, memilih tenant dalam transaksi, mengunci langganan dan memeriksa [syarat Free](../database/03-subscription.md#paket-dan-harga). Perubahan dan kedua jejak audit harus berhasil bersama. Sesi milik akun lain mendapat 401. Perubahan yang sudah kedaluwarsa atau bertentangan dengan tagihan mendapat 422.

## Susunan

| Bagian | Lokasi | Isi |
|---|---|---|
| Tampilan | `apps/admin` | Aplikasi web terpisah dengan alamat sendiri, misalnya `admin.<domain>`. Development memakai port 5174. |
| API | `apps/api/src/platform` | Jalur `/v1/platform/*` di proses API yang sama agar cukup untuk server kecil |
| Modul | `packages/backend/platform` | Akun, sesi, pembacaan metadata, catatan error dan aturan "Perlu perhatian" |
| Komponen | `packages/ui-web` | Tombol, isian, kartu, tabel, pil status, dialog dan pengalih tema yang juga dipakai dashboard |
| Worker | `apps/worker/src/jobs/platform-beat.ts` | Detak tiap menit dan penghapusan catatan error yang lewat 90 hari |

`POS.pen` belum memiliki frame konsol. Tampilannya mengikuti ukuran Sidebar, TopBar, Bottom Nav, kartu dan tabel dashboard. Status terhadap desain dicatat di [status UI](../ui-status.md#konsol-platform).

## Data

Schema `platform` menyimpan data operasional. Identitas usaha pada riwayat perubahan mengacu ke log keamanan.

| Tabel | Isi | Hak `pos_app` |
|---|---|---|
| `platform.admins` | Email, nama, digest kata sandi, rahasia autentikator terenkripsi, langkah kode terakhir | Baca, dan ubah hanya kolom autentikator |
| `platform.sessions` | Digest token, waktu terakhir aktif, batas 8 jam, waktu dicabut | Tambah saja. Digest tidak dapat dibaca. |
| `platform.errors` | Jumlah error server per hari, metode, pola jalur dan jenis, beserta ID permintaan terakhir | Penuh |
| `platform.heartbeats` | Waktu detak terakhir worker | Baca, tambah dan ubah |

Tabel tambahan ada di [migrasi operasi](../../packages/backend/platform/src/migrations/20261229090000-operations.ts). API dapat menambah baris ke `requests`, `faults` dan `metrics` serta membaca sakelar `settings.clients`. Perubahan tersimpan di `changes` dengan ID log keamanan yang sama.

### Membaca lintas toko

RLS membatasi `pos_app` ke satu tenant. Konsol membaca lewat fungsi `SECURITY DEFINER` untuk `shops`, `devices`, `business` dan `operations`.

1. Fungsi memeriksa token sesi pengelola melalui `platform.require`. Token yang salah atau berakhir ditolak dengan SQLSTATE `28000`.
2. Fungsi menyalakan `app.platform` untuk transaksi itu, membaca metadata, lalu mematikannya kembali.
3. Kebijakan RLS `platform_read` hanya berlaku bagi `pos_migrator` sebagai pemilik fungsi. `pos_app` yang menyalakan `app.platform` sendiri tetap tidak melihat apa pun.

Kebijakan itu dipasang pada tabel usaha, keanggotaan, outlet, terminal, perangkat, sesi pengguna, status dan konflik sinkronisasi, langganan, tagihan, produk, izin, cakupan outlet, metadata berkas, aktivitas dan peristiwa langganan. Tabel penjualan, pembayaran, stok, jurnal dan pelanggan tidak memilikinya.

Penjagaan ini menahan kebocoran karena query yang keliru atau celah injeksi. Proses API yang diambil alih penuh masih dapat membuat sesi pengelola, sehingga allowlist alamat dan pemisahan rahasia tetap diperlukan.

## Masuk dan sesi

1. Akun pertama hanya dibuat dari server dengan `pnpm admin:issue <email> "<nama>"`. Penerbitan mengunci tabel akun dan menolak email berbeda sekalipun pemilik dinonaktifkan. Menjalankan ulang untuk email pemilik mereset akses. Perintah memakai `MIGRATOR_DATABASE_URL`, mencetak kata sandi acak sekali, melepas autentikator lama dan mengakhiri semua sesi akun itu. Di server production yang sudah dibangun, jalankan `node dist/admin.cli.js <email> "<nama>"` dari `apps/worker`.
2. `pnpm admin:issue --off <email>` mematikan akses. Riwayat akun tetap tersimpan.
3. Login pertama wajib memasang autentikator. Kata sandi awal yang tidak dipakai dalam tiga hari hangus.
4. Login berikutnya memerlukan kata sandi dan kode enam digit. Satu kode hanya berlaku sekali. Tidak ada kode pemulihan. Autentikator yang hilang diganti lewat perintah nomor 1.
5. Sesi disimpan di cookie `__Host-pos-admin` dengan `HttpOnly`, `Secure` dan `SameSite=Strict`. Sesi berakhir setelah 30 menit tanpa aktivitas atau 8 jam sejak masuk.
6. Layar memperbarui data tiap menit selama tab terlihat. Pembaruan tanpa aktivitas pengguna mengirim `X-Pos-Idle: 1` dan tidak memperpanjang sesi.

Periksa UUID pemilik sebelum menerbitkan tiket, saat verifikasi autentikator dan saat memvalidasi sesi. Halaman masuk dapat dimuat tanpa sesi. Lindungi akses server, konfigurasi dan akun migrator karena pihak yang menguasainya dapat mengubah pemilik atau menerbitkan ulang kredensial.

Tiket, hitungan gagal dan tabel pengelola terpisah dari akun usaha. Token usaha ditolak di `/v1/platform/*`, dan sesi pengelola ditolak di jalur lain.

`ADMIN_ALLOWED_IPS` berisi IP atau CIDR yang boleh membuka konsol. Alamat lain menerima 404. Nilai ini opsional, tetapi disarankan di production.

## API

Setiap permintaan wajib membawa `X-Pos-Console: 1`. Header ini mencegah situs lain memicu permintaan memakai cookie pengelola.

| Endpoint | Hasil |
|---|---|
| `POST platform/login` | Tiket lima menit, dan rahasia autentikator bila belum terpasang |
| `POST platform/verify` | Cookie sesi dan profil pengelola |
| `POST platform/logout` | Sesi dicabut di server |
| `GET platform/me` | Profil pengelola |
| `GET platform/overview` | Jumlah toko per status, perangkat per kondisi, layanan dan daftar "Perlu perhatian" |
| `GET platform/shops` | 25 toko per halaman dengan `q`, `state` dan `page` |
| `GET platform/shops/:id` | Metadata satu toko, kontak pemilik dan perangkatnya |
| `POST platform/shops/:id/free` | Kirim `{"enabled":true}` untuk memberi atau `{"enabled":false}` untuk mencabut. Wajib sesi pemilik platform. |
| `GET platform/devices` | 25 perangkat per halaman dengan `q`, `health` dan `page` |
| `GET platform/server` | Layanan, memori, disk, beban, ukuran database, error dan antrean job |
| `GET platform/business` | Indikator SaaS dan toko baru per hari |
| `GET platform/ops/:section` | Daftar 25 baris per halaman. Gunakan `q`, `page`, `shop` untuk data bertoko serta `from` dan `to` inklusif dalam WIB. |
| `POST platform/manage` | Konfirmasi tindakan sesuai [kontrak operasi](../../packages/contracts/src/operations.ts). Perubahan dan audit berada dalam satu transaksi. |

Saringan dan halaman dihitung di API karena status langganan memakai fungsi yang sama dengan penagihan. Cara ini cukup untuk beberapa ribu toko. Pindahkan ke query bila jumlahnya melampaui itu.

## Operasi pemilik

- **Pengguna dan staf.** Akun tanpa toko tetap muncul di Pengguna. Staf menampilkan keanggotaan, peran, izin efektif dan outlet, termasuk kasir lokal. Penangguhan dan keluar paksa mencabut sesi akun di semua usaha dan kepercayaan perangkat. Pemulihan memerlukan login baru. PIN kasir dan izin offline yang sudah terbit terpisah.
- **Langganan dan pembayaran.** Gunakan [aturan penagihan](../database/03-subscription.md). Cocokkan transfer, usaha, nomor tagihan dan jumlah sebelum memasukkan referensi unik. Perintah `paid` memilih tenant dan memanggil `settle`. Kesalahan membatalkan perubahan dan audit sukses. Periksa hasil di Tagihan dan Audit pemilik. Kontrak Enterprise dan promo berlaku untuk penghitungan baru.
- **Ringkasan.** Estimasi MRR memakai harga paket aktif saat ini atau kontrak Enterprise setelah diskon siklus ditambah add-on per bulan, sebelum voucher. Free, trial, pembatalan dan tenggang tidak masuk. Pembayaran bulan ini menjumlahkan tagihan SaaS yang lunas sejak awal bulan WIB. Toko yang membatalkan dapat tetap memiliki akses sampai akhir periode sehingga kategori berhenti dan akses aktif bisa beririsan.
- **Penyimpanan.** Hitung ukuran berkas siap dan reservasi tertunda, tanpa nama atau tautan berkas. Free mengikuti batas Lite.
- **Log.** Aktivitas memuat jenis tindakan dari audit dan perintah langganan. Keamanan menampilkan peristiwa identitas. Audit pemilik menyaring peristiwa platform. Konflik dan pekerjaan gagal menampilkan identitas teknis tanpa muatan. Gunakan ID permintaan dari Log error untuk mencari Request API.

## Arti status

| Kondisi | Batas |
|---|---|
| Perangkat online | Melapor dalam 15 menit terakhir |
| Perangkat offline | Melapor terakhir 15 menit sampai 24 jam lalu. Wajar saat toko tutup. |
| Perangkat hilang | Tidak melapor lebih dari 24 jam. Tidak diperingatkan bila langganannya sudah berakhir. |
| Worker mati | Tidak berdetak selama 3 menit |
| Disk | Peringatan mulai 85%, mendesak mulai 95% |
| Memori | Peringatan mulai 90% |

## Catatan error

Filter HTTP mencatat setiap respons 5xx yang berasal dari error. Yang disimpan hanya metode, pola jalur seperti `/v1/sales/:outlet/orders`, kode atau nama kelas error, jumlah dan ID permintaan. Pesan error, alamat lengkap dan isi permintaan tidak disimpan. ID permintaan dipakai untuk mencari rinciannya di log server.

Pencatatan berjalan setelah respons dan dibatasi lima sekaligus. Bila database mati, error hanya ada di log.

## Retensi dan kelengkapan

Setelah respons, API mencatat ID, metode, pola rute, status dan durasi. Antrean dalam memori menampung 5.000 entri dan mencoba menulis tiap detik. Sampel per menit memuat memori, disk, beban satu menit relatif terhadap jumlah inti dan ukuran database. Pembersihan per menit memakai retensi awal 14 hari untuk permintaan, metrik dan error klien. Memperpendek retensi dapat menghapus data lama secara permanen. Ringkasan 5xx tetap 90 hari. Log audit, keamanan, konflik dan job mengikuti sumber masing-masing.

Riwayat lama tersedia bila sudah tercatat di sumber. Permintaan dan sampel baru mulai saat versi ini berjalan. Proses berhenti, antrean penuh, database mati atau klien offline dapat menyebabkan celah. [Laporan klien](17-observability.md#telemetri-klien) bersifat indikatif. CMS tidak membaca log mentah mesin atau isi pesan error.

## Keterbatasan

- Bila API atau database mati, konsol ikut tidak dapat dibuka. Pasang pemantau dari luar yang memeriksa `/v1/health` saat deployment.
- Belum ada peringatan lewat email atau WhatsApp. Pengelola harus membuka konsol.
- Belum ada pemantauan cadangan harian karena jadwal cadangan production belum dipasang.
- Laporan crash native bergantung pada Android 11 atau lebih baru dan aplikasi dibuka kembali.
- Tarif publik tetap dikelola melalui konfigurasi. Konfirmasi manual tidak memeriksa rekening bank secara otomatis.

## Verifikasi

[platform.mjs](../../apps/api/test/platform.mjs) menguji daftar operasi, privasi, perubahan pengguna, voucher, pembayaran berulang, pengaturan, pemberian dan pencabutan Free, penolakan pengelola lain, autentikator wajib, pemisahan token, kode sekali pakai, batas sesi, allowlist, catatan error dan penolakan role `pos_app`. Uji aturan "Perlu perhatian" ada di modul `platform`, dan format tampilan di `apps/admin`.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 24 Desember 2026 | Tetapkan batas, data, akses, API dan keterbatasan konsol pemantauan platform. |
| 0.2 | 29 Desember 2026 | Tambahkan otorisasi satu pengelola, konfigurasi dan audit Free. |
| 0.3 | 29 Desember 2026 | Ganti izin Free terpisah dengan satu identitas pemilik untuk seluruh CMS dan cegah akun kedua. |
| 0.4 | 29 Desember 2026 | Definisikan operasi pemilik, batas lintas usaha, metrik, pencarian log dan retensi. |
