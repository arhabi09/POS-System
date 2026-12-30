# POS-System

Aktif v0.54 · 30 Desember 2026

Aplikasi kasir, inventori dan pembukuan untuk UMKM retail dan F&B.

## Menjalankan secara lokal

Prasyarat:

- Node.js 24.7 atau lebih baru dalam seri 24. Jalankan `nvm use` untuk memakai versi dari `.nvmrc`.
- pnpm 12 melalui corepack: `corepack enable`.
- Docker Desktop atau runtime Docker lain dengan Docker Compose.

```bash
pnpm install --frozen-lockfile
pnpm infra:up           # PostgreSQL 18, Redis, SeaweedFS (S3) dan Mailpit
pnpm db:migrate         # memasang schema modul dan jobs sebagai pos_migrator
pnpm db:seed            # menyelaraskan katalog izin
pnpm dev                # API, worker, Vite dan Metro
```

| Layanan | Alamat lokal |
|---|---|
| PostgreSQL | `localhost:5432`, database `pos` |
| Redis | `localhost:6379` |
| SeaweedFS S3 | `http://localhost:8333`, bucket `pos-local` |
| Mailpit | SMTP `localhost:1025`, UI `http://localhost:8025` |

Untuk mengubah konfigurasi awal, salin `.env.example` ke `.env` sebelum menjalankan `pnpm infra:up`. Setelah infrastruktur siap, perintah tersebut membuat `apps/api/.env` dan `apps/worker/.env` yang belum ada. Jika port atau kredensial berubah kemudian, perbarui berkas aplikasi terkait secara manual. Kredensial migrator hanya masuk ke konfigurasi worker.

### Memeriksa startup

Buka [dashboard](http://localhost:5173) dan [health API](http://localhost:3000/v1/health). Pastikan status API `ok`, PostgreSQL dan Redis `up`, serta log worker menunjukkan kesiapan menerima job. [Status Metro](http://localhost:8081/status) harus memuat `packager-status:running`. Cara memasang aplikasi Android ada di bawah. Untuk menjalankan layanan secara terpisah, gunakan `pnpm dev:api` atau `pnpm dev:worker`.

Migrasi membaca `MIGRATOR_DATABASE_URL` dari lingkungan atau `apps/worker/.env`. Sesuaikan dengan port dan kata sandi PostgreSQL lokal. Untuk membatalkan migrasi TypeORM terakhir di development atau test, jalankan `pnpm db:rollback`. Riwayat migrasi dan antrean pg-boss tetap tersimpan. Lihat [TDD 03](docs/technical/03-database.md#migrasi).

Jalankan `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build` untuk memeriksa kualitas dan hasil build. [CI](.github/workflows/ci.yml) juga menjalankan urutan startup dari checkout bersih dan memeriksa penyelesaian job di antrean maintenance. `pnpm turbo run test:integration` menjalankan uji integrasi dengan Testcontainers dan membutuhkan Docker.

`pnpm infra:down` menghentikan layanan dan mempertahankan data. `pnpm infra:reset` menghapus data lokal. Aplikasi dan migrasi ditambahkan bertahap sesuai [rancangan basecode](docs/superpowers/specs/2026-12-17-basecode-design.md).

### Dashboard web dan kasir Android

Setelah startup, buka [dashboard](http://localhost:5173) di localhost. Vite meneruskan `/v1` ke API pada port 3000. Gunakan HTTPS di luar localhost untuk cookie aman.

1. Pilih **Daftar**, masukkan email lalu lihat kode enam digit di [Mailpit](http://localhost:8025). Kode berlaku sepuluh menit dengan maksimal lima percobaan. Lengkapi nama dan kata sandi minimal 12 karakter.
2. Buat usaha dengan outlet pertama dan pilih paket uji coba 14 hari. Sistem membuat gudang, lokasi stok dan akun pembukuan awal dalam transaksi yang sama. Belum ada penagihan.
3. Buka **Tim dan hak akses**, undang staf ke outlet, lalu buka browser lain dengan akun email tujuan. Gunakan kode undangan dari Mailpit untuk bergabung. Pemilik dapat mengubah peran, outlet, pengecualian izin dan status staf.
4. Coba beralih usaha dan mencabut sesi perangkat. Pengaturan tema dan bahasa tersedia di [/preferences](http://localhost:5173/preferences) tanpa login.

Kunci sementara development berubah saat API dimulai ulang sehingga pengguna perlu masuk kembali. Lihat [autentikasi](docs/technical/06-authentication.md) dan [hak akses](docs/technical/07-authorization.md) untuk batas implementasi dashboard. CI menjalankan `node --env-file=apps/worker/.env --env-file=apps/api/.env apps/api/test/accounts.mjs` setelah build API, migrasi dan seed. Gunakan database serta Redis terisolasi karena pengujian membuat akun dan usaha.

[Konsol lokal](http://localhost:5174) khusus pemilik platform. Ikuti [penyiapan akun dan konfigurasi CMS](docs/technical/23-platform-console.md#akses-free) sebelum masuk. Tanpa `CMS_OWNER_ID`, API konsol tertutup. Gunakan `pnpm admin:id <email>` untuk melihat ID akun aktif tanpa mengubah kredensial. Buka [panduan operasi](docs/technical/23-platform-console.md#operasi-pemilik) untuk akun, tagihan aplikasi dan penelusuran log. Periksa [retensi](docs/technical/23-platform-console.md#retensi-dan-kelengkapan) sebelum mengubah pengaturan.

Untuk Android, siapkan JDK 21, Android SDK dengan platform dan Build Tools 37, serta emulator atau perangkat Android 8 ke atas. Atur `JAVA_HOME` dan `ANDROID_HOME`, lalu pastikan perangkat muncul di `adb devices`.

Sebelum mendaftarkan terminal, jalankan migrasi dan seed terbaru. Tetapkan `AUTH_PRIVATE_KEY` yang stabil di `apps/api/.env`. Untuk development, perintah ini membuat kunci lokal jika belum dikonfigurasi. Jangan commit berkas tersebut.

```sh
grep -q '^AUTH_PRIVATE_KEY=' apps/api/.env || node -e "const {privateKey}=require('node:crypto').generateKeyPairSync('ed25519'); console.log('AUTH_PRIVATE_KEY='+privateKey.export({format:'der',type:'pkcs8'}).toString('base64'))" >> apps/api/.env
```

Mulai ulang API setelah mengubah konfigurasi. Jika kunci berubah, cabut dan hubungkan ulang terminal. Emulator memakai `http://10.0.2.2:3000` saat development. Untuk perangkat fisik, atur `EXPO_PUBLIC_API_URL` di `apps/mobile/.env` ke alamat API yang bisa dijangkau, tanpa akhiran `/v1`. Gunakan HTTPS di luar pengujian lokal.

1. Jalankan `pnpm android` untuk membangun dan memasang development build serta memulai Metro. Gradle dapat mengunduh NDK dan CMake saat build pertama.
2. Setelah aplikasi terpasang, gunakan `pnpm dev:mobile` untuk memulai Metro pada sesi berikutnya. Tekan `a` untuk membuka aplikasi di emulator. Ulangi build setelah mengubah dependensi native.
3. Uji pilihan bahasa dan tema, termasuk perubahan tema sistem. Buka ulang aplikasi untuk memeriksa preferensi perangkat.
4. Masuk dengan akun pemilik dari dashboard. Pilih usaha, outlet, lalu **Tambah kasir lokal**. Isi nama, kode unik 2–20 karakter (huruf, angka, garis bawah atau tanda hubung) dan PIN enam digit. Masukkan nama terminal dan pilih **Hubungkan perangkat**.
5. Masuk sebagai kasir saat online. Pilih **Kunci & ganti kasir**, matikan API uji, lalu coba lagi dengan kode dan PIN yang sama. Lihat [batas offline](docs/technical/06-authentication.md#implementasi-kasir-android). Halaman terakhir mengonfirmasi identitas. Pembukaan shift belum tersedia.
6. Untuk mencabut perangkat, gunakan **Kelola terminal** dan login lagi. Pencabutan jarak jauh baru diketahui terminal offline saat tersambung. Jangan rollback migrasi terminal setelah kasir lokal dibuat karena skema lama mewajibkan akun global.

`pnpm build` menghasilkan dashboard di `apps/web/dist` dan bundel JavaScript Android di `apps/mobile/dist`. Pembuatan APK lokal memakai `pnpm android`. Lihat [TDD web](docs/technical/11-web.md), [TDD mobile](docs/technical/12-mobile.md) dan [sistem desain](docs/technical/13-design-system.md).

### Mencoba katalog

Setelah memperbarui kode, jalankan `pnpm install --frozen-lockfile`, `pnpm db:migrate` dan `pnpm db:seed` lalu mulai ulang aplikasi. Bangun ulang Android dengan `pnpm android` karena pemindai memerlukan modul kamera native.

1. Di dashboard, pilih **Katalog produk**. Buat satuan PCS dan DUS di **Satuan**. Tambahkan kategori dan induknya bila perlu.
2. Pilih **Tambah produk**. Isi nama dan harga jual per PCS. Kosongkan SKU dan barcode internal agar dibuat otomatis. Untuk enam varian, isi kombinasi `Merah, Biru; S, M, L`. Setiap varian dapat memakai harga, satuan dan barcode sendiri.
3. Masukkan harga Rp20.000 sebagai `20000`. Tambahkan harga grosir `18000` untuk 10 PCS dan satuan DUS berisi 12 PCS dengan harga terpisah. Simpan. Buka baris produk untuk mencetak label Code 128 atau mengubah data. Pemilik bisa memeriksa riwayat harga.
4. Di **Cek harga**, coba 9 dan 10 PCS. Hasil per PCS harus berubah dari Rp20.000 menjadi Rp18.000. Di Android, masuk online dengan PIN kasir. Ketik nama, kategori, SKU atau barcode lalu pilih **Cari**, atau pilih **Pindai** dan izinkan kamera. Harga dan isi mengikuti satuan yang dipindai.
5. Tab **Excel** mengekspor berkas XLSX yang juga bisa dijadikan template impor produk baru. Simpan barcode sebagai teks. Periksa pratinjau sebelum konfirmasi. Rincian ada di [domain katalog](docs/database/04-catalog.md#implementasi-awal).

### Mencoba inventori dan gudang

Jalankan `pnpm db:migrate` lalu mulai ulang aplikasi. Hanya produk dengan pelacakan stok yang muncul.

1. Di dashboard, pilih **Inventori & gudang** dan outletnya. Isi saldo awal Toko dan Gudang beserta biaya satuan, misalnya 5 di Toko dan 48 di Gudang @Rp10.000.
2. Atur minimum 10, target 30, rak dan bin untuk Toko. Saran isi ulang muncul saat stok tersedia mencapai minimum.
3. Buat permintaan 5 dari Gudang, kirim, lalu terima 3. Total tetap 53, 2 dalam perjalanan dan nilai persediaan tidak berubah. Kartu stok menampilkan setiap mutasi dan jurnalnya bagi pengguna yang boleh melihat modal.
4. Catat opname, lalu minta pengguna lain dengan izin persetujuan menyetujui atau menolaknya.
5. Di Android, masuk online dengan PIN kasir, cari produk di **Cek harga** lalu ketuk hasilnya. Panel stok menampilkan Toko dan Gudang tanpa harga modal dan memungkinkan permintaan, penerimaan serta pembatalan. Rincian ada di [domain inventori](docs/database/05-inventory.md#implementasi-awal).

### Mencoba penjualan kasir

Jalankan `pnpm db:migrate`, lalu bangun ulang Android dengan `pnpm android` karena basis data lokal memakai SQLCipher.

1. Di dashboard, pilih **Penjualan**. Atur kode outlet dan terminal, pajak, biaya layanan dan diskon maksimal kasir.
2. Di Android, masuk dengan PIN kasir lalu isi kas awal untuk membuka shift.
3. Cari atau pindai barang, pilih **Tambah ke keranjang**, ubah jumlah atau diskon, lalu **Bayar tunai**. Nomor struk tampil dan event dikirim ke server.
4. Beri staf supervisor izin persetujuan di pengaturan tim. Kasir dapat memarkir keranjang, membatalkannya, mengubah harga, membagikan struk, me-refund lewat tab **Refund** dan menyerahkan shift; semuanya meminta kode dan PIN supervisor bila perlu.
5. Matikan internet lalu masuk dengan PIN kasir yang pernah login online. Cari, pindai dan jual tunai seperti biasa; indikator **Offline** menampilkan waktu sinkron terakhir. Nyalakan internet, transaksi terkirim otomatis dalam satu menit.
6. Di dashboard **Penjualan**, pilih **Lihat status** untuk melihat perangkat, **Muat** pada bagian **Perlu ditinjau** untuk menandai penjualan bertanda, dan atur kebijakan saat stok Toko kurang di pengaturan kasir.
7. Di tab **Kas & shift**, catat kas masuk atau keluar, isi hitungan per pecahan, lihat selisih, lalu tutup shift. Dashboard menampilkan shift dan transaksi beserta tanda tinjau. Rincian ada di [domain penjualan](docs/database/07-sales.md#implementasi-awal).


## Pindai barcode retail

1. Gunakan usaha bertipe **Retail**. Di **Katalog → Satuan**, siapkan kode `PCS` untuk pembuatan cepat dari kasir.
2. Buka **Katalog → Produk → Pindai barcode**. Izinkan kamera di HTTPS atau localhost, gunakan pemindai yang mengirim Enter, atau ketik kode. Untuk satu dus, pindai di baris satuan DUS setelah mengatur konversinya.
3. Jika produk baru, lengkapi nama dan harga lalu simpan. Untuk kode terdaftar, gunakan **Tambah stok** bila berizin. Masukkan jumlah dan biaya per satuan dasar, misalnya 12 PCS untuk satu dus isi 12.
4. Di kasir, pindai produk untuk menjualnya. Jika belum dikenal, kasir online berizin dapat menambah produk per PCS. Catat barang masuk di dashboard atau kasir dan sinkronkan sebelum menjual.

## Barang masuk di kasir

1. Di **Tim**, beri staf izin individual `purchasing.terminal`. Tambahkan `suppliers.pay` untuk Admin atau Akuntan yang boleh membayar pemasok.
2. Masuk online di kasir, buka shift, lalu pilih **☰ → Barang masuk**.
3. Pilih pemasok, isi nomor faktur, lalu pindai atau tambah barang beserta jumlah dan harga beli. Ongkir, bonus, barang rusak, kiriman sebagian dan foto faktur bersifat opsional.
4. Pilih **Periksa harga & total**, lalu **Simpan barang masuk**. Dokumen muncul di **Pembelian** pada dashboard.

## Dokumen

- [PRD MVP](docs/prd.md) memuat kebutuhan, kriteria penerimaan dan keputusan terbuka.
- [Audit kesesuaian PRD](docs/audit-prd.md) mencatat status setiap kebutuhan, bukti dan urutan perbaikan sebelum pilot.
- [Roadmap](docs/roadmap.md) mengatur urutan modul dan PR setelah basecode.
- [Status UI terhadap desain](docs/ui-status.md) memetakan setiap layar POS.pen ke status fitur dan kesesuaian UI.
- [Aplikasi HP untuk pemilik](docs/aplikasi-hp-pemilik.md) memetakan fitur dan tahapan [dashboard Android](docs/prd.md#dashboard-usaha-di-android).
- [Konsep produk](docs/konsep-produk.md) menjelaskan latar belakang, contoh HPP dan arah pengembangan.
- [Stack teknologi](docs/tech-stack.md) mencatat pilihan teknologi dan tanggung jawab tiap komponen.
- [Arsitektur backend](docs/architecture.md) menjelaskan batas dependensi Clean Architecture dan contoh alur penjualan.
- [Indeks TDD](docs/technical/README.md) memuat urutan 23 topik desain teknis.
- [TDD 01 — Monorepo](docs/technical/01-monorepo.md) menetapkan struktur target dan aturan dependensi.
- [TDD 02 — Arsitektur backend](docs/technical/02-backend-architecture.md) menetapkan 23 modul, lapisan, komunikasi antarmodul dan Unit of Work.
- [TDD 03 — Database](docs/technical/03-database.md) menetapkan schema per modul, migrasi, role, index dan partisi.
- [TDD 04 — Multi-tenancy](docs/technical/04-multi-tenancy.md) menetapkan penerapan RLS, operasi lintas tenant dan uji isolasi.
- [TDD 05 — REST API](docs/technical/05-rest-api.md) menetapkan URL, format respons, status HTTP, pagination dan idempotensi.
- [TDD 06 — Autentikasi](docs/technical/06-authentication.md) menetapkan JWT, sesi, registrasi perangkat, PIN offline dan superadmin.
- [TDD 07 — Otorisasi](docs/technical/07-authorization.md) menetapkan evaluasi izin, titik penegakan, field sensitif dan persetujuan.
- [TDD 08 — Transaksi](docs/technical/08-transactions.md) menetapkan strategi lock, pencegahan deadlock, idempotensi dan uji konkurensi.
- [TDD 09 — Event dan realtime](docs/technical/09-events.md) menetapkan outbox, consumer idempotent dan SSE dashboard.
- [TDD 10 — Sinkronisasi offline](docs/technical/10-offline-sync.md) menetapkan protokol push, pull dan bootstrap.
- [TDD 11 — Web](docs/technical/11-web.md) menetapkan pustaka, struktur dan pengelolaan data dashboard.
- [TDD 12 — Mobile](docs/technical/12-mobile.md) menetapkan data lokal terenkripsi, perangkat kasir dan pembaruan aplikasi.
- [TDD 13 — Sistem desain](docs/technical/13-design-system.md) menetapkan token, komponen dan prinsip antarmuka kasir.
- [TDD 14 — Penyimpanan berkas](docs/technical/14-file-storage.md) menetapkan alur unggah, unduh dan retensi berkas.
- [TDD 15 — Pekerjaan latar belakang](docs/technical/15-background-jobs.md) menetapkan pg-boss, antrean dan jadwal.
- [TDD 16 — Keamanan](docs/technical/16-security.md) menetapkan enkripsi, rahasia, perlindungan data dan cadangan.
- [TDD 17 — Observabilitas](docs/technical/17-observability.md) menetapkan log, trace, SLO dan peringatan.
- [TDD 18 — Pengujian](docs/technical/18-testing.md) menetapkan lapisan uji, fixture dan target cakupan.
- [TDD 19 — Infrastruktur](docs/technical/19-infrastructure.md) menetapkan development lokal tanpa biaya dan mengusulkan rencana deployment.
- [TDD 20 — CI/CD](docs/technical/20-ci-cd.md) menetapkan pipeline PR, rilis production dan rilis mobile.
- [TDD 21 — Standar kode](docs/technical/21-coding-standards.md) menetapkan penamaan, aturan TypeScript dan review.
- [TDD 22 — Alur pengembangan](docs/technical/22-development-workflow.md) menetapkan branch, PR, Definition of Done dan aturan AI agent.
- [TDD 23 — Konsol platform](docs/technical/23-platform-console.md) menetapkan akses, data dan API pemantauan untuk pemilik platform.
- [Rancangan basecode](docs/superpowers/specs/2026-12-17-basecode-design.md) menetapkan cakupan dan urutan kerja fondasi kode.
- [Rencana basecode langkah 1](docs/superpowers/plans/2026-12-17-basecode-step1-root-tooling.md) merinci root workspace, tooling dan infrastruktur lokal.
- [Rencana basecode langkah 2](docs/superpowers/plans/2026-12-17-basecode-step2-shared-packages.md) merinci paket bersama dan shared-kernel.
- [Rencana basecode langkah 3a](docs/superpowers/plans/2026-12-17-basecode-step3a-api-worker.md) merinci API NestJS, worker pg-boss dan schema `jobs`.
- [Prompt desain UI](docs/design-prompts.md) memuat prompt alat desain untuk dashboard, aplikasi kasir, tema gelap dan dua bahasa.
- [Desain database](docs/database/README.md) memuat hierarki usaha dan roadmap 12 domain.
- [Konvensi database](docs/database/conventions.md) menetapkan standar tabel, presisi dan koreksi transaksi.
- [Core, tenant dan pengguna](docs/database/01-core.md) menjelaskan kepemilikan, staf lokal dan akses outlet.
- [Autentikasi dan otorisasi](docs/database/02-auth.md) merangkum sesi, perangkat kasir, izin dan audit keamanan.
- [Langganan dan penagihan](docs/database/03-subscription.md) mencakup paket, kuota, siklus dan pembayaran platform.
- [Produk dan katalog](docs/database/04-catalog.md) menjelaskan varian, satuan, barcode, harga dan paket.
- [Inventori dan gudang](docs/database/05-inventory.md) menjelaskan saldo Toko dan Gudang, perpindahan, opname dan HPP.
- [Pembelian dan supplier](docs/database/06-purchasing.md) membahas penerimaan, faktur, biaya, utang dan retur.
- [Penjualan dan POS](docs/database/07-sales.md) membahas keranjang, pembayaran, insentif, retur dan shift.
- [F&B, resep dan produksi](docs/database/08-fnb.md) membahas menu, hasil produksi, dapur dan meja.
- [Desain teknis QRIS merchant](docs/qris-merchant.md) menjelaskan pembuatan QR offline, verifikasi dan penanganan pembayaran bermasalah.
- [Pembayaran dan kas](docs/database/09-payments.md) menjelaskan verifikasi, pencairan, rekonsiliasi dan saldo akun.
- [Akuntansi dan buku besar](docs/database/10-accounting.md) mencakup daftar akun, jurnal, rekonsiliasi dan penutupan periode.
- [Audit dan pemantauan sinkronisasi](docs/database/11-audit-sync.md) menjelaskan log, peringatan dan resolusi konflik.
- [Pelaporan dan analitik](docs/database/12-reporting.md) menjelaskan KPI, akses dan kelengkapan data.
- [Katalog 106 laporan](docs/database/report-catalog.md) memuat definisi dan usulan fase per ID.
- [Sinkronisasi offline](docs/sinkronisasi-offline.md) menjelaskan penyimpanan lokal, pengiriman ulang dan pemulihan transaksi.

Setiap dokumen memiliki versi sendiri. Lihat [aturan versi dokumen](AGENTS.md) sebelum membuat atau memperbarui dokumen.

## Pedoman modul backend

Jalankan `pnpm test:architecture` untuk memeriksa batas impor. Untuk modul baru, daftarkan kepemilikan data di [TDD 02](docs/technical/02-backend-architecture.md#modul-backend), lalu jalankan `pnpm new-module <nama> "<invariant>"`. Tinjau pedoman hasil generator, tautkan di sini, tambahkan dependensi workspace dan daftarkan modul di `backend-modules.ts` pada aplikasi terkait. Jalankan `pnpm install` untuk memperbarui lockfile.

- [shared-kernel](packages/backend/shared-kernel/AGENTS.md)
- [core](packages/backend/core/AGENTS.md)
- [identity](packages/backend/identity/AGENTS.md)
- [authorization](packages/backend/authorization/AGENTS.md)
- [subscription](packages/backend/subscription/AGENTS.md)
- [catalog](packages/backend/catalog/AGENTS.md)
- [pricing](packages/backend/pricing/AGENTS.md)
- [inventory](packages/backend/inventory/AGENTS.md)
- [purchasing](packages/backend/purchasing/AGENTS.md)
- [sales](packages/backend/sales/AGENTS.md)
- [fnb](packages/backend/fnb/AGENTS.md)
- [production](packages/backend/production/AGENTS.md)
- [payment](packages/backend/payment/AGENTS.md)
- [cash-management](packages/backend/cash-management/AGENTS.md)
- [accounting](packages/backend/accounting/AGENTS.md)
- [fixed-assets](packages/backend/fixed-assets/AGENTS.md)
- [customer](packages/backend/customer/AGENTS.md)
- [audit](packages/backend/audit/AGENTS.md)
- [sync](packages/backend/sync/AGENTS.md)
- [reporting](packages/backend/reporting/AGENTS.md)
- [notification](packages/backend/notification/AGENTS.md)
- [file-storage](packages/backend/file-storage/AGENTS.md)
- [platform](packages/backend/platform/AGENTS.md)

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Mulai mencatat versi README dan tautkan pedoman dokumentasi. |
| 0.2 | 17 Desember 2026 | Tambahkan tautan ke dokumen stack dan sinkronisasi offline. |
| 0.3 | 17 Desember 2026 | Tambahkan dokumen arsitektur backend ke indeks. |
| 0.4 | 17 Desember 2026 | Tambahkan indeks dan konvensi database. |
| 0.5 | 17 Desember 2026 | Tambahkan rancangan core, tenant dan pengguna. |
| 0.6 | 17 Desember 2026 | Tautkan desain autentikasi dan otorisasi. |
| 0.7 | 17 Desember 2026 | Tambahkan tautan langganan dan penagihan. |
| 0.8 | 17 Desember 2026 | Tautkan produk dan katalog. |
| 0.9 | 17 Desember 2026 | Tautkan inventori dan gudang. |
| 0.10 | 17 Desember 2026 | Tautkan pembelian dan supplier. |
| 0.11 | 17 Desember 2026 | Tautkan penjualan dan POS. |
| 0.12 | 17 Desember 2026 | Tautkan F&B, resep dan produksi. |
| 0.13 | 17 Desember 2026 | Tautkan pembayaran dan kas. |
| 0.14 | 17 Desember 2026 | Tautkan akuntansi dan buku besar. |
| 0.15 | 17 Desember 2026 | Tautkan audit dan pemantauan sinkronisasi. |
| 0.16 | 17 Desember 2026 | Tautkan domain 12 dan katalog laporan. |
| 0.17 | 17 Desember 2026 | Tambahkan indeks TDD dan struktur monorepo. |
| 0.18 | 17 Desember 2026 | Tautkan TDD 02 arsitektur backend. |
| 0.19 | 17 Desember 2026 | Tautkan TDD 03 database fisik. |
| 0.20 | 17 Desember 2026 | Tautkan TDD 04 multi-tenancy. |
| 0.21 | 17 Desember 2026 | Tautkan TDD 05 REST API. |
| 0.22 | 17 Desember 2026 | Tautkan TDD 06 autentikasi. |
| 0.23 | 17 Desember 2026 | Tautkan TDD 07 otorisasi. |
| 0.24 | 17 Desember 2026 | Tautkan TDD 08 transaksi dan konkurensi. |
| 0.25 | 17 Desember 2026 | Tautkan TDD 09 sampai 22. |
| 0.26 | 17 Desember 2026 | Perbarui ringkasan TDD 19 untuk tahap development lokal. |
| 0.27 | 17 Desember 2026 | Tandai seluruh TDD disepakati dan tautkan prompt desain UI. |
| 0.28 | 17 Desember 2026 | Tambahkan cara menjalankan secara lokal serta tautan rancangan dan rencana basecode. |
| 0.29 | 17 Desember 2026 | Tautkan rencana basecode langkah 2. |
| 0.30 | 17 Desember 2026 | Tambahkan cara menjalankan API dan worker serta tautkan rencana basecode langkah 3a. |
| 0.31 | 18 Desember 2026 | Dokumentasikan migrasi fondasi, seed dan rollback lokal. |
| 0.32 | 18 Desember 2026 | Indeks pedoman 22 modul backend, generator dan uji arsitektur. |
| 0.33 | 18 Desember 2026 | Tambahkan cara menjalankan dashboard dan development build kasir Android. |
| 0.34 | 18 Desember 2026 | Dokumentasikan konfigurasi otomatis, startup empat aplikasi dan verifikasi CI. |
| 0.35 | 18 Desember 2026 | Tambahkan langkah verifikasi email, pembuatan usaha dan pengelolaan tim. |
| 0.36 | 18 Desember 2026 | Jelaskan setup terminal, kasir lokal dan uji PIN offline. |
| 0.37 | 18 Desember 2026 | Tambahkan panduan katalog, harga jual, Excel dan pemindaian Android. |
| 0.38 | 18 Desember 2026 | Tambahkan panduan inventori, gudang, opname dan stok di kasir Android. |
| 0.39 | 18 Desember 2026 | Tambahkan roadmap ke indeks dokumen. |
| 0.40 | 18 Desember 2026 | Tambahkan panduan mencoba penjualan kasir. |
| 0.41 | 18 Desember 2026 | Tambahkan langkah persetujuan, refund, parkir dan serah terima. |
| 0.42 | 18 Desember 2026 | Tambahkan langkah uji jualan offline. |
| 0.43 | 18 Desember 2026 | Tambahkan langkah status perangkat, tinjau dan kebijakan stok. |
| 0.44 | 18 Desember 2026 | Tambahkan status UI terhadap desain ke indeks. |
| 0.45 | 21 Desember 2026 | Tambahkan desain teknis QRIS merchant ke indeks. |
| 0.46 | 22 Desember 2026 | Tambahkan audit kesesuaian PRD ke indeks. |
| 0.47 | 24 Desember 2026 | Tambahkan konsol platform, modul platform dan TDD 23 ke indeks. |
| 0.48 | 29 Desember 2026 | Tambahkan petunjuk aktivasi Free oleh pemilik platform. |
| 0.49 | 29 Desember 2026 | Perjelas aktivasi CMS pemilik tunggal. |
| 0.50 | 29 Desember 2026 | Tautkan panduan operasi dan batas log pemilik platform. |
| 0.51 | 29 Desember 2026 | Tambahkan panduan uji pindai kemasan retail. |
| 0.52 | 29 Desember 2026 | Tambahkan panduan barang masuk di kasir. |
| 0.53 | 30 Desember 2026 | Tautkan usulan aplikasi HP untuk pemilik. |
| 0.54 | 30 Desember 2026 | Tautkan rancangan HP pemilik yang sudah masuk PRD. |
