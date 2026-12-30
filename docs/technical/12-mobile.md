# TDD 12 — Arsitektur mobile kasir

Aktif v1.19 · 30 Desember 2026

Keputusan di dokumen ini sudah disepakati. Aplikasi kasir memakai React Native dan Expo sesuai [stack teknologi](../tech-stack.md). Perilaku offline mengacu ke [sinkronisasi offline](../sinkronisasi-offline.md). Protokol sinkronisasi mengacu ke [TDD 10](10-offline-sync.md). Autentikasi perangkat dan PIN mengacu ke [TDD 06](06-authentication.md).

## Target dashboard Android

Ikuti [HP-01–09](../prd.md#dashboard-usaha-di-android) dan [peta desain](../ui-status.md#hp-pemilik). Pilih navigasi setelah identitas dan izin diketahui. Pada pemasangan baru ikuti HP-01. Hanya jalur Siapkan kasir yang membuka pendaftaran terminal. Dari dashboard, buka katalog langsung dengan identitas pemilik dan outlet aktif. Gunakan sesi pemilik untuk meminta otorisasi jual di latar belakang sesuai [TDD 06](06-authentication.md#target-autentikasi-hp-pemilik). Ikuti [kuota](../database/03-subscription.md#paket-dan-harga) sebelum pembayaran. Pertahankan keranjang jika akses jual tertahan. Di tablet batasi lebar isi. Gunakan layanan laporan web untuk rincian. Beranda mengambil agregat kecil per outlet dan periode termasuk pembanding serta peringatan tanpa membuat riwayat laporan atau mengunduh semua stok. Hitung laba di server.

Pisahkan hasil terakhir terenkripsi menurut usaha, pengguna, outlet, periode dan izin. Sembunyikan saat terkunci atau berganti pengguna. Bersihkan saat keluar, izin berubah atau sesi dicabut. Saat kembali online validasi akses sebelum menampilkan ulang data. Simpan antrean penjualan secara terpisah agar pencabutan akses dashboard tidak menghapus struk.

## Implementasi dashboard dan penjualan pribadi

- Beranda menyimpan sampai delapan hasil terakhir pemilik dalam memori sesi berdasarkan keanggotaan, usaha, outlet dan periode. Saat pengguna berganti usaha atau mengunci aplikasi, hasil dibuang. Belum ada cache persisten laporan setelah aplikasi dimulai ulang. Akses staf diperiksa ulang saat mengambil data.
- Basis data SQLCipher perangkat pribadi memakai gabungan ID usaha dan perangkat. Kasir toko tetap memakai ID usaha. Saat ada transaksi tertunda, dashboard pemilik mencoba mengirim ulang untuk perangkat yang sesuai. Pengiriman memakai kunci idempotensi transaksi awal.
- Shift pemilik tanpa staf dimulai saat pembayaran pertama atau pengiriman pesanan pertama ke dapur. Tutup hari tanpa hitungan memerlukan sinkronisasi. Pemilik memasukkan jumlah fisik dan alasan melalui **Lainnya → Kas belum dihitung**. Worker memeriksa pergantian hari ketika mulai dan setiap pergantian jam. Tanggal mengikuti zona waktu usaha. Shift lama yang masih memiliki tagihan meja terbuka atau staf aktif dikecualikan. Server juga memeriksa shift sebelumnya saat transaksi pertama hari baru.
- Saat putus koneksi, sesi yang sudah divalidasi mempertahankan katalog dan keranjang. Perangkat baru tetap perlu validasi kuota saat pembayaran pertama. Lihat [aturan paket](../prd.md#dashboard-usaha-di-android) serta [hasil pemeriksaan](../ui-status.md#hasil-pemeriksaan-android).

## Penyimpanan terminal Android

Modul Expo lokal `Terminal` menyimpan kunci privat Ed25519, identitas terminal dan paket verifikasi di SQLite terpisah. Nilai tiap rekaman dienkripsi dengan AES-GCM dan kunci dari Android Keystore. Nama rekaman, termasuk kode karyawan, masih terlihat di metadata SQLite. Kunci privat hanya digunakan dalam modul native. Penyimpanan transaksi dengan SQLCipher di bawah tetap merupakan target terpisah.

Pemeriksaan PIN offline memakai Argon2id serta tanda tangan server. Penghitung percobaan disimpan sebelum menghitung hash. Batas waktu memakai waktu server, jam perangkat, waktu monoton dan nomor boot. Validasi offline tidak memperbarui batas 24 jam. Lihat [TDD 06](06-authentication.md#implementasi-kasir-android) untuk protokol dan batas sesi.

Saat akun pengelola memakai [verifikasi dua langkah](06-authentication.md#kata-sandi-dan-verifikasi-dua-langkah), layar masuk meminta kode autentikator atau kode pemulihan. Layar ini tidak ditutup ketika aplikasi masuk latar belakang karena pengguna perlu membuka autentikator. Tiketnya hanya ada di memori dan bukan sesi.

## Pencarian harga

Kasir dengan `products.read` dapat memakai kamera setelah memberi izin atau memasukkan kode secara manual. Dialog izin Android tidak mengakhiri sesi. Kamera hanya aktif saat memilih **Pindai**. Hasil pindai dikirim sebagai teks ke `POST /v1/identity/cashier/catalog` beserta jumlah, JWT kasir dan `X-Device-Id`. Server memvalidasi sesi dan menentukan outlet dari perangkat. Perubahan jumlah mengosongkan hasil sampai pengguna mencari ulang. Lihat [prioritas harga](../database/04-catalog.md#implementasi-awal).

Pencarian saat ini memerlukan koneksi. Penyimpanan dan sinkronisasi katalog offline masih mengikuti rancangan di bawah.

## Stok di kasir

Kasir dengan `inventory.read` mengetuk hasil pencarian harga untuk membuka panel stok varian tersebut. Panel memanggil `POST /v1/identity/cashier/inventory` dengan JWT kasir dan `X-Device-Id`. Outlet ditentukan dari perangkat. Panel menampilkan stok tersedia di Toko dan Gudang, rak dan bin, tanda di bawah minimum, jumlah dalam perjalanan serta permintaan Gudang ke Toko. Harga modal tidak dikirim.

Dengan `inventory.request`, kasir meminta stok dari Gudang beserta alasan atau membatalkan permintaan yang belum dikirim. Jumlah kosong memakai saran isi ulang. Dengan `inventory.receive_store`, kasir menerima kiriman sebagian atau seluruh sisa. Setiap aksi memakai UUID baru dari `uuid.v4()` milik Expo, dan aturannya mengikuti [domain 05](../database/05-inventory.md#implementasi-awal). Panel dikosongkan saat kasir dikunci. Fitur ini memerlukan koneksi.

## Barang masuk di kasir

Menu **Barang masuk** tampil untuk pemegang `purchasing.terminal` dan memerlukan koneksi. Kontraknya ada di [TDD 05](05-rest-api.md#pembelian).

- Draf disimpan di tabel `meta` pada database SQLCipher dengan kunci per petugas karena memuat harga beli. Draf tetap ada setelah aplikasi terkunci.
- Isi perintah beserta ID dibekukan di draf sebelum dikirim. Jika hasilnya tidak pasti, layar hanya menawarkan **Kirim ulang** dengan isi yang persis sama. Penolakan yang jelas dari server membuka draf kembali.
- Barang dipilih dari daftar, kamera, atau kotak cari yang menerima Enter dari pemindai HID. Barcode baru di usaha retail membuka pembuatan produk, lalu produk itu langsung masuk ke draf.
- Foto faktur dan surat jalan diambil di dalam aplikasi supaya sesi tidak terkunci, lalu diunggah sesuai [TDD 14](14-file-storage.md#alur-unggah).

## Penjualan kasir

- `expo-sqlite` memakai SQLCipher (`useSQLCipher`). Berkas `sales-<tenant>.db` dikunci dengan 32 byte acak dari `Terminal.databaseKey`, disimpan terenkripsi Keystore. Migrasi lokal memakai `PRAGMA user_version`.
- Tabel lokal `shifts`, `cash_movements`, `sales`, `meta` dan `local_outbox`. Baris bisnis dan event outbox ditulis dalam satu transaksi. ID memakai UUID v7 buatan perangkat.
- Layar kasir: buka shift dengan kas awal, cari atau pindai lalu **Tambah ke keranjang**, ubah jumlah (harga grosir dihitung ulang dari server), diskon persen per baris dalam batas outlet, bayar tunai dengan uang pas atau pecahan, lalu nomor struk tampil. Tab **Kas & shift** mencatat kas masuk dan keluar serta tutup shift per pecahan. Indikator menampilkan event tertunda dan gagal.
- Tombol **F&B · Meja & pesanan** hanya tampil bila status kasir memuat `fnb: true` ([SaaS-01](../prd.md#saas-dan-aktivasi)). Perubahan jenis usaha terbaca pada sinkron berikutnya, paling lama satu menit saat online.
- Satuan pecahan membuka sheet **Isi jumlah** saat dipilih atau dipindai: tombol ¼, ½ dan 1, jumlah desimal dengan koma atau titik, atau nominal yang diubah menjadi jumlah oleh `quantityForAmount` dari `@pos/business-logic`. Memilih barang yang sudah ada di keranjang mengganti jumlahnya. Angka jumlah di keranjang dapat diketuk untuk diketik. Satuan utuh menolak pecahan. Semua sheet naik mengikuti keyboard.
- PR B: persetujuan supervisor tampil sebagai formulir kode dan PIN. Keranjang dapat diparkir (tabel lokal `parked_carts`), dibatalkan dengan alasan, dan harganya diubah per baris setelah disetujui. Tab **Refund** mencari struk lalu mengirim refund online. Kasir memilih kondisi tiap baris; racikan bernilai awal "Sudah dibuat" agar stok bahan tidak bertambah keliru. Serah terima memakai hitungan pecahan yang sama lalu mengunci perangkat untuk kasir pengganti. Struk teks disimpan (`sales.printout`) dan dibagikan lewat `Share`. Kekurangan stok saat bayar menawarkan permintaan dari Gudang.
- Jualan offline: snapshot disimpan di tabel lokal `snapshot`, state kasir terakhir di `meta`. Saat server tidak terjangkau atau kasir masuk dengan paket PIN offline, pencarian dan harga memakai `searchItems` dan `quote` dari `@pos/business-logic`, stok memakai saldo snapshot dikurangi penjualan lokal yang belum terkirim. Penjualan baru ditolak setelah `validUntil` paket PIN. Persetujuan, refund dan permintaan Gudang menampilkan pesan perlu koneksi. Indikator offline menampilkan waktu sinkron terakhir. Saat sesi terkunci (batas offline atau validasi ulang online), keranjang yang masih terisi diparkir otomatis dengan nama `Otomatis`. Sinkron mengirim outbox lebih dulu, melaporkan status perangkat, lalu mengambil snapshot. Saat stok Toko kurang, pembayaran mengikuti kebijakan outlet: ditolak, dilanjutkan, atau meminta persetujuan supervisor.
- Shift yang ditutup dari dashboard dikenali saat sinkron, setelah outbox kosong dan shift di server tidak lagi sama dengan shift lokal. Penjualan dan kas baru ditahan, layar Tutup shift tampil dengan pemberitahuan, dan keranjang tetap tersimpan. Saat online, tutup shift diperiksa dulu terhadap tagihan meja yang masih terbuka.
- Tutup shift dan serah terima memakai hitungan buta (POS-01). Setelah hitungan disimpan, aplikasi mengirim outbox, mengambil isi shift dari server ke tabel lokal `shift_entries`, lalu menambah catatan perangkat yang ID-nya belum dikenal server. Bayar meja dan refund ditulis ke tabel yang sama dengan ID dari server. Saat offline, aplikasi memakai data server terakhir ditambah catatan perangkat dan menampilkan pemberitahuan. Event yang ditolak server tetap dihitung karena uangnya sudah berada di laci.

## Platform

- Android saja di MVP, minimal Android 8 (API 26) sesuai NFR-03.
- Development build Expo dengan modul native. Expo Go tidak dipakai.
- Orientasi lanskap dan potret didukung. Tata letak tablet dan HP dibedakan.

## Pustaka

| Kebutuhan | Pilihan | Alasan |
|---|---|---|
| Navigasi | Expo Router | Routing berbasis berkas dan deep link |
| Database lokal | expo-sqlite dengan SQLCipher | Driver resmi Expo dan enkripsi database |
| Akses data lokal | Drizzle ORM untuk SQLite | Query bertipe dan migrasi lokal berversi |
| Server state online | TanStack Query | Endpoint yang wajib online, seperti refund dan laporan shift |
| Client state | Zustand | Keranjang aktif, status printer dan status sinkronisasi |
| Penyimpanan rahasia | expo-secure-store | Refresh token, private key perangkat dan kunci database |
| Kamera barcode | expo-camera | Pemindaian barcode dengan kamera |
| Daftar panjang | FlashList | Katalog 10.000 SKU |

## Struktur aplikasi

```text
apps/mobile/src/
  app/              # Route Expo Router
  features/         # cart, checkout, shift, catalog, sync, settings, ...
  db/               # Skema Drizzle, migrasi lokal, repository lokal
  sync/             # Mesin push, pull, bootstrap dan status
  devices/          # Printer, laci kas, scanner
  shared/
```

Perhitungan keranjang, diskon, pajak, pembulatan dan kembalian memakai `@pos/business-logic` agar hasilnya sama dengan server. Nominal refund memakai `refundPart` dari paket yang sama.

## Data lokal

- Satu berkas database per tenant sesuai [TDD 04](04-multi-tenancy.md#cache-berkas-dan-data-lokal).
- Kunci SQLCipher dibuat acak saat registrasi perangkat dan disimpan di Keystore melalui secure storage.
- Penjualan, item, pembayaran, struk, mutasi lokal, audit dan `local_outbox` disimpan dalam satu transaksi SQLite.
- Migrasi lokal berjalan saat aplikasi dibuka, sebelum kasir dapat bertransaksi. Migrasi yang gagal menghentikan aplikasi tanpa menghapus data.
- Cadangan lokal terenkripsi dibuat setiap tutup shift dan dapat dipulihkan sesuai NFR-10.

## Perangkat kasir

| Perangkat | Pendekatan |
|---|---|
| Printer thermal Bluetooth Classic dan USB | Modul native Expo yang mengirim perintah ESC/POS. Pustaka dievaluasi pada perangkat pilot. |
| Laci kas | Perintah buka laci melalui printer |
| Scanner HID | Input keyboard yang ditangkap oleh field pemindaian khusus |
| Kamera | expo-camera untuk HP tanpa scanner |

Struk dibuat dari salinan data struk yang tersimpan, sehingga cetak ulang memakai nomor yang sama tanpa membuat transaksi baru sesuai NFR-06. Printer yang terputus tidak menggagalkan penjualan. Struk masuk antrean cetak.

## Performa

| Target NFR-03 | Pendekatan |
|---|---|
| Tambah item di bawah 200 ms pada persentil ke-95 | Index SQLite untuk barcode dan SKU, pencarian di thread database, keranjang di memori |
| Simpan pembayaran lokal di bawah 2 detik | Satu transaksi SQLite, cetak dan sinkronisasi berjalan setelah commit |
| Katalog 10.000 SKU di RAM 2 GB | Daftar virtual dengan FlashList dan gambar kecil yang di-cache |

Pengukuran dilakukan di perangkat Android 8 RAM 2 GB sebelum pilot.

## Pembaruan aplikasi

- Build native memakai EAS Build dan didistribusikan melalui Google Play.
- Perubahan JavaScript yang kompatibel dikirim melalui EAS Update dengan kebijakan runtime version per versi native.
- Pembaruan tidak dipasang saat shift terbuka atau ada transaksi yang sedang diproses. Pembaruan dipasang saat aplikasi dibuka ulang di luar transaksi.
- Server menolak versi di bawah minimum dengan 426 sesuai [TDD 05](05-rest-api.md#status-http), tetapi antrean lama tetap dapat dikirim.

## Verifikasi saat implementasi

- Aplikasi ditutup paksa saat menyimpan pembayaran. Setelah dibuka, transaksi lengkap atau tidak ada sama sekali.
- Database lokal tidak dapat dibaca tanpa kunci dari Keystore.
- Uji NFR-03, NFR-06, NFR-09 dan NFR-10 di perangkat pilot.
- Hasil perhitungan keranjang di perangkat sama dengan server untuk fixture PRD.
- Uji E2E alur kasir memakai Maestro sesuai [TDD 18](18-testing.md).

## Perangkat pilot

Aplikasi menolak koneksi tanpa SQLCipher. Koneksi baca dan penulis serial per usaha memakai kunci yang sama dari Keystore. Katalog lokal yang tersedia dipakai saat menambah dan menghitung ulang item. Grid memakai FlatList.

Pengaturan menyediakan printer Bluetooth Classic SPP yang telah dipasangkan atau USB host dengan endpoint bulk OUT. Izinkan akses lalu ulangi jika Android meminta izin. Pilih 58 mm (32 kolom) atau 80 mm (48 kolom). Pratinjau dan cetak memakai tata letak teks ASCII yang sama. Karakter di luar set printer diganti tanda tanya. Tes laci mengirim pulsa ESC/POS melalui printer.

Struk dan tiket disimpan dalam antrean terenkripsi per usaha sebelum dikirim. Cetak ulang memakai teks asli. Setelah kegagalan, cek kertas sebelum mengulang karena keberhasilan kirim tidak memastikan kertas keluar. USB yang berubah alamat perlu dipilih ulang. Tanpa printer terpilih, tiket dapur tetap bisa memakai dialog Android.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan platform, pustaka mobile, data lokal terenkripsi, integrasi perangkat kasir, target performa dan pembaruan aplikasi. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
| 1.1 | 18 Desember 2026 | Jelaskan penyimpanan terenkripsi dan validasi waktu terminal. |
| 1.2 | 18 Desember 2026 | Catat pencarian dan pemindaian harga saat kasir online. |
| 1.3 | 18 Desember 2026 | Catat panel stok kasir untuk melihat lokasi, meminta, menerima dan membatalkan perpindahan. |
| 1.4 | 18 Desember 2026 | Catat basis data penjualan lokal, layar shift dan keranjang tunai. |
| 1.5 | 18 Desember 2026 | Catat persetujuan, refund, parkir, void, ubah harga, serah terima dan struk bagikan. |
| 1.6 | 18 Desember 2026 | Catat jualan offline 24 jam dengan katalog dan stok lokal. |
| 1.7 | 18 Desember 2026 | Catat kebijakan stok minus saat bayar dan laporan status. |
| 1.8 | 22 Desember 2026 | Catat koneksi SQLCipher, katalog, printer dan antrean lokal. |
| 1.9 | 22 Desember 2026 | Catat deteksi shift yang ditutup dari dashboard dan pemeriksaan tagihan meja. |
| 1.10 | 23 Desember 2026 | Catat hitungan buta dan penggabungan isi laci perangkat dengan server. |
| 1.11 | 23 Desember 2026 | Catat pilihan kondisi retur. |
| 1.12 | 23 Desember 2026 | Samakan nominal retur dengan server. |
| 1.13 | 24 Desember 2026 | Catat isian jumlah pecahan dan nominal, serta sheet yang naik di atas keyboard. |
| 1.14 | 24 Desember 2026 | Catat tombol F&B yang mengikuti jenis usaha. |
| 1.15 | 24 Desember 2026 | Catat langkah kedua saat pengelola masuk. |
| 1.16 | 29 Desember 2026 | Catat barang masuk di kasir beserta draf, kirim ulang dan foto dokumen. |
| 1.17 | 30 Desember 2026 | Tambahkan rancangan navigasi pemilik dan isolasi data HP. |
| 1.18 | 30 Desember 2026 | Arahkan Jual ke katalog tanpa wizard terminal dan pisahkan penyiapan HP toko. |
| 1.19 | 30 Desember 2026 | Catat masa simpan laporan, antrean HP pemilik dan cara menutup hari. |
