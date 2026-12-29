# TDD 05 — REST API

Aktif v1.23 · 29 Desember 2026

Keputusan di dokumen ini sudah disepakati. Dokumen ini menetapkan konvensi API REST yang dipakai dashboard dan kasir. Hierarki error mengacu ke [TDD 02](02-backend-architecture.md#penanganan-error). Penetapan tenant mengacu ke [TDD 04](04-multi-tenancy.md). Format angka dan waktu mengikuti [konvensi database](../database/conventions.md#presisi-dan-waktu).

## URL dan versi

```text
https://api.<domain>/v1/<modul>/<resource>
```

| Contoh | Arti |
|---|---|
| `GET /v1/catalog/products` | Daftar produk |
| `GET /v1/catalog/products/{id}` | Detail produk |
| `POST /v1/sales/orders` | Membuat penjualan |
| `POST /v1/sales/orders/{id}/void` | Menjalankan aksi bisnis |
| `POST /v1/sync/push`, `GET /v1/sync/pull` | Sinkronisasi offline, dirinci di TDD 10 |

- Versi mayor berada di path. Versi naik hanya untuk perubahan yang tidak kompatibel. Penambahan field tidak menaikkan versi.
- Resource memakai kata benda jamak dalam kebab-case, misalnya `/purchase-orders`.
- Aksi bisnis memakai `POST` pada sub-resource, misalnya `/approve`, `/void`, `/close` dan `/post`. Status tidak diubah melalui `PATCH`, sehingga setiap aksi memiliki izin, validasi dan audit sendiri.
- Tenant tidak ditulis di URL. Outlet ditulis di path atau filter jika relevan.

## Metode HTTP

| Metode | Penggunaan |
|---|---|
| `GET` | Membaca tanpa efek samping |
| `POST` | Membuat data atau menjalankan aksi |
| `PATCH` | Mengubah sebagian data master dengan `version` |
| `DELETE` | Soft delete data master |

`PUT` tidak dipakai di MVP. Transaksi immutable tidak menerima `PATCH` atau `DELETE`. Koreksi memakai aksi seperti `/void` atau `/reverse`.

## Format respons

```json
{ "data": { "id": "..." }, "requestId": "..." }

{ "data": [], "page": { "nextCursor": "...", "hasMore": true }, "requestId": "..." }

{ "error": { "code": "INVENTORY_INSUFFICIENT_STOCK", "message": "...", "details": {} }, "requestId": "..." }
```

Respons tidak memakai field `success`. Status HTTP dan keberadaan `error` sudah menjadi penanda.

| Data | Format |
|---|---|
| Nama field JSON | camelCase. Mapper menerjemahkan dari snake_case database. |
| Uang dan kuantitas | String desimal, misalnya `"15000.0000"` |
| Waktu | ISO 8601 UTC, misalnya `2026-12-17T03:00:00Z` |
| Tanggal bisnis | `YYYY-MM-DD` |
| ID | String UUID v7 |
| Nilai kosong | `null`. Field tetap dikirim. |

## Status HTTP

| Status | Error | Contoh |
|---|---|---|
| 200, 201 | — | Berhasil atau data dibuat |
| 202 | — | Job asinkron diterima |
| 204 | — | Soft delete berhasil |
| 400 | `ValidationError` | Format request salah |
| 401 | — | Sesi tidak valid atau kedaluwarsa |
| 403 | `AuthorizationError` | Tanpa izin atau di luar cakupan outlet |
| 404 | `NotFoundError` | Data tidak ada, termasuk data milik tenant lain |
| 409 | `ConflictError` | Versi tidak cocok atau idempotency key dipakai dengan isi berbeda |
| 422 | `DomainError` | Aturan bisnis menolak, misalnya stok kurang atau periode terkunci |
| 426 | — | Versi aplikasi di bawah versi minimum |
| 429 | — | Melewati rate limit |
| 502, 503 | `ExternalServiceError`, `InfrastructureError` | Gangguan layanan eksternal atau sistem |

Data milik tenant lain dijawab 404 agar keberadaannya tidak terungkap.

## Pagination, filter dan sort

- Daftar memakai pagination berbasis cursor: `?limit=50&cursor=...`. Nilai default 50 dan maksimum 200. Offset tidak dipakai.
- Filter memakai query parameter eksplisit, misalnya `?status=completed&outletId=...&businessDateFrom=...&businessDateTo=...`.
- Sort memakai daftar kolom yang diizinkan per endpoint, misalnya `?sort=-createdAt,name`.
- Pencarian memakai `?q=` pada endpoint yang mendukungnya.
- Ekspor dan laporan besar berjalan asinkron. `POST /v1/reporting/exports` menjawab 202 dengan ID job. Pemrosesan job dirinci di TDD 15.

## Idempotensi dan konkurensi

- Setiap `POST` yang membuat data atau menjalankan aksi wajib menyertakan `Idempotency-Key` berformat UUID. `@pos/api-client` membuat key secara otomatis dan memakainya ulang saat retry.
- Server menyimpan key per tenant bersama sidik isi request dan respons pertama. Key dan isi yang sama mendapat respons pertama. Key sama dengan isi berbeda dijawab 409.
- Key request online disimpan 7 hari. Transaksi offline memakai ID transaksi sebagai kunci permanen sesuai [domain 11](../database/11-audit-sync.md).
- `PATCH` wajib menyertakan `version`. Versi yang tidak cocok dijawab 409 bersama data terbaru.
- Penguncian dan konkurensi lain dirinci di TDD 08.

## Header standar

| Header | Arah | Fungsi |
|---|---|---|
| `Authorization: Bearer` | Request | Token akses |
| `Idempotency-Key` | Request | Wajib pada `POST` yang mengubah data |
| `X-Correlation-Id` | Request dan respons | Pelacakan lintas layanan |
| `X-Request-Id` | Respons | ID request dari server |
| `X-Client-Version`, `X-Client-Platform` | Request | Pemeriksaan versi minimum |
| `X-Device-Id` | Request dari POS | Dicocokkan dengan perangkat di token |
| `Accept-Language` | Request | `id` sebagai default, `en` tersedia |

## Kontrak dan dokumentasi

- Kontrak ditulis lebih dulu di `@pos/contracts` sebagai skema Zod request dan respons.
- Backend memvalidasi request dengan skema yang sama. OpenAPI 3.1 dihasilkan dari skema tersebut.
- Swagger UI tersedia di local dan staging saja.
- `@pos/api-client` dibuat dari kontrak sehingga web dan mobile memakai tipe yang sama.
- CI membandingkan OpenAPI dengan `main`. Perubahan yang tidak kompatibel ditolak kecuali berada di versi API baru.

## Batas request

| Item | Nilai awal |
|---|---|
| Rate limit | 1.200 per menit per IP dan 300 per menit per token melalui Redis, diatur dengan `RATE_LIMIT_PER_IP` dan `RATE_LIMIT_PER_SESSION`. IPv6 dihitung per blok /64. Bila Redis mati, batas umum ini dilewati agar kasir tetap berjalan. Login dan OTP memakai batas lebih ketat yang tidak dilewati. |
| Undangan staf | 10 per 10 menit dan 50 per hari per pengirim, 5 per hari per email tujuan |
| Ukuran body | Maksimum 1 MB. Batas batch sinkronisasi dirinci di TDD 10. |
| Unggah berkas | Signed URL langsung ke penyimpanan, dirinci di TDD 14 |
| Timeout | 30 detik. Operasi lebih lama dijadikan job asinkron. |

## Verifikasi saat implementasi

- Request ulang dengan `Idempotency-Key` yang sama tidak membuat data ganda dan mengembalikan respons pertama.
- Key yang sama dengan isi berbeda menghasilkan 409.
- ID milik tenant lain menghasilkan 404 pada detail, aksi dan ekspor.
- `PATCH` dengan versi lama menghasilkan 409.
- Klien di bawah versi minimum menerima 426.
- Setiap respons error memiliki `error.code` yang terdaftar dan `requestId`.
- Perubahan kontrak yang tidak kompatibel membuat CI gagal.

## Keamanan akun

Semua jalur memakai awalan `/v1/`. Perilaku dan masa berlaku ada di [TDD 06](06-authentication.md#kata-sandi-dan-verifikasi-dua-langkah).

| Endpoint | Isi | Hasil |
|---|---|---|
| `POST identity/login` | `email`, `password` | Sesi, atau `{ mfa: true, ticket }` bila langkah kedua diperlukan |
| `POST identity/mfa/verify` | `ticket`, `code` atau `recovery`, `trust` | Sesi |
| `POST identity/password/forgot` | `email` | Selalu berhasil agar email terdaftar tidak dapat ditebak |
| `POST identity/password/reset` | `email`, `otp`, `password` | Semua sesi berakhir |
| `POST identity/password` | `current`, `password` | Sesi lain berakhir |
| `GET identity/security` | — | Status verifikasi dua langkah dan sisa kode pemulihan |
| `POST identity/mfa/setup` | `password` | Rahasia dan URI autentikator |
| `POST identity/mfa/enable` | `code` | Sepuluh kode pemulihan, tampil sekali |
| `POST identity/mfa/disable` | `password`, `code` atau `recovery` | Verifikasi dua langkah mati |
| `POST team/pin` | `id`, `pin` | Pemilik mengganti PIN kasir. Sesi kasir tersebut berakhir. |
| `POST payments/{outlet}/pin` | `otp`, `pin`, `replace` | PIN Owner dibuat. `replace: true` diperlukan untuk mengganti PIN yang sudah ada. |

Kata sandi atau kode yang salah pada endpoint terautentikasi dijawab 403, bukan 401, agar klien tidak menganggap sesinya berakhir.

## Pembayaran dan pelanggan

Seluruh jalur memakai awalan `/v1`. ID outlet diperiksa terhadap sesi. Angka uang dikirim sebagai string rupiah bulat. Klien mempertahankan ID operasi yang sama saat mengulang perintah.

| Jalur | Perilaku |
|---|---|
| `GET/POST customers/:outlet` | Cari dengan `q`, buat pelanggan, ubah limit atau arsipkan. Saldo mencakup seluruh usaha dan rincian faktur dibatasi ke outlet. |
| `POST identity/cashier/catalog/retail` | POS-02. Sesi terminal aktif, usaha retail, langganan aktif, izin `products.read` dan `products.create`. Kirim hanya `barcode` (1–80 karakter ASCII cetak tanpa spasi atau koma), `name` dan `price` (teks angka positif). Buat produk standar satu varian PCS, SKU otomatis, stok nol. Balas 201 dengan `id`, 400 bila input salah atau PCS belum ada, 403 bila akses ditolak, 409 bila bentrok atau kuota habis. |
| `GET/POST identity/cashier/customers` | Cari atau buat pelanggan dari kasir. Kirim profil lokal sebelum penjualan terkait. |
| `POST identity/cashier/collections` | Terima tunai untuk satu pelanggan dan daftar pasangan order serta amount. |
| `POST payments/:outlet/preview` dan `/pin` | Periksa payload QRIS dan atur PIN pembayaran dengan OTP email Owner. |
| `GET/POST sales/:outlet/promotions` | Owner membaca atau mengganti promo per varian dan satuan. Perubahan membuat versi baru. |
| `GET cash/:outlet/assigned` | Kasir membaca laci yang ditugaskan dan pengajuannya sendiri untuk tanggal yang dipilih. |
| `GET cash/:outlet/closings/:id/:format` | Unduh rekap tetap sebagai berkas biner PDF atau XLSX tanpa pembungkus JSON. |
| `GET/POST payments/:outlet` | Baca rekap atau kirim [perintah pembayaran](../../packages/backend/payment/src/domain/commands.ts). Perubahan metode, refund dan penyelesaian kelebihan bayar memerlukan PIN Owner. Ganti rekening refund memerlukan kode dan PIN supervisor lain dalam `supervisor`. Owner dapat mengirim `cancelled` untuk QRIS tanpa faktur berdasarkan `qrisVersions`. |
| `GET payments/:outlet/verification` dan `/evidence/:id` | Owner atau Admin berizin memeriksa laporan dan mendapatkan URL bukti yang berlaku 60 detik. |
| `POST payments/:outlet/statements` | Owner mengirim versi 1, ID, bank, format csv atau xlsx dan content base64. Header reference, amount, date, description, sender opsional. Maksimum 1.000 baris dan 699.052 karakter base64. |
| `GET/POST identity/cashier/payments` | Baca metode terminal atau catat laporan, keputusan atau penebusan deposit pada shift aktif. |
| `GET customers/:outlet/:customer/payments` | Baca saldo deposit dan riwayat pembayaran pelanggan. |
| `GET/POST sales/:outlet/incentive-policy` | Owner membaca atau mengubah kebijakan insentif. |
| `POST sales/shifts/:id/settle` | Pemilik atau pemegang `sales.void.approve` menyetujui selisih kas dengan `reason`. `counted` hanya untuk shift yang ditutup paksa tanpa hitungan. |
| `GET identity/cashier/shifts/:id` | Isi laci dan rekap shift terminal sendiri per ID transaksi, untuk pemegang `cash.record`. Diminta setelah kasir menyimpan hitungan. |
| `GET identity/cashier/receipts/:nomor` | Struk outlet beserta sisa yang bisa diretur. `prepared` menandai racikan per pesanan. `returned` berisi nominal baris yang sudah diretur. |
| `POST identity/cashier/refund` | Refund tunai. `condition` tiap baris: `resellable`, `damaged` atau `consumed`. |
| `GET identity/cashier/checkout` | Daftar jasa, sisa penyerahan dan aturan insentif. |
| `POST identity/cashier/checkout` | [Prabayar, penyerahan, pertukaran dan insentif](../../apps/api/src/accounts/extras.ts). |
| `cash/:outlet` | [Aturan pengeluaran, pengajuan, keputusan, rekap harian dan ekspor](../../apps/api/src/accounts/cash.ts). |
| `POST files/uploads` dan `files/:id/complete` | Unggah bukti privat. Tambahkan awalan `identity/cashier/` untuk sesi kasir. |

## Pembelian

Gunakan awalan `/v1/purchasing/:outlet`. Akses memerlukan izin melihat pemasok dan harga modal. Semua penulisan memakai ID perintah unik.

| Metode | Perilaku |
|---|---|
| `GET` | Profil, katalog, riwayat harga, faktur, usia utang, sisa penerimaan, retur, saldo dan saran pengadaan. |
| `POST /preview` | Simulasi diskon, biaya dan harga efektif tanpa posting. Periksa peringatan harga dan persetujuan nominal secara terpisah. |
| `POST` | Kirim [perintah pembelian](../../packages/backend/purchasing/src/domain/purchase.ts). Sertakan `ack` dari simulasi untuk konfirmasi kenaikan oleh Owner. Jenis `direct` dan `receipt` menerima `received` (`YYYY-MM-DD`) untuk tanggal terima. Tanggal di periode tertutup menghasilkan `PERIOD_LOCKED`. Respons memuat `corrections` berisi jumlah mutasi (`count`) dan perubahan HPP (`cogs`). |
| `GET /files/:file` | URL sementara lampiran yang ditautkan ke dokumen outlet. Gunakan unggahan privat dengan `purpose=purchasing`. |

Aplikasi kasir memakai `/v1/identity/cashier/purchasing` dengan sesi terminal, `X-Device-Id`, langganan aktif dan izin `purchasing.terminal`. Outlet ditentukan dari perangkat. [Skema respons](../../packages/contracts/src/purchasing.ts) dibagi dengan aplikasi.

| Metode | Perilaku |
|---|---|
| `GET` | Pemasok aktif, satuan beli beserta barcode, sisa faktur yang belum datang dan 20 penerimaan terakhir. |
| `POST /preview` | Simulasi yang sama dengan dashboard, tanpa posting. |
| `POST` | Hanya jenis `direct`, `receipt` dan `supplier` baru. Jenis lain serta perubahan pemasok lama dijawab 403. `pay` memerlukan `suppliers.pay`. Kenaikan harga dan ambang nominal mengikuti aturan dashboard. Tunai mengurangi laci shift terbuka, atau 422 bila shift belum tersinkron. Pengiriman ulang ID dan isi yang sama tidak membukukan dua kali. |

## Pembukuan

- `GET /v1/books/:outlet?from=YYYY-MM-DD&to=YYYY-MM-DD` memerlukan akses outlet dan `accounting.read`. Hasil mencakup jurnal, saldo, pembanding, umur tagihan, register aset, operasi dan penghambat penutupan. Opsi `format=pdf` atau `format=xlsx` membutuhkan `reports.export`.
- `POST /v1/books/:outlet` menerima [perintah tervalidasi](../../packages/backend/accounting/src/domain/books.ts) dengan UUID unik. Pengulangan identik oleh pelaku yang sama mengembalikan ID semula. Perubahan isi pada ID yang sama menghasilkan konflik. Staf dengan `accounting.post` dapat mencatat draf, mengajukan jurnal dan menulis catatan. Owner mengelola akun, pemetaan, saldo awal, persetujuan, pembalik, aset, jadwal dan periode.

## Modul 6 · F&B

- `GET /v1/fnb/:outlet` memerlukan akses outlet dan `products.view_cost`. Untuk `POST`, perintah `recipe` dan `table` memerlukan `products.update`, sedangkan `batch` memerlukan `inventory.adjust`.
- `GET /v1/identity/cashier/fnb` memerlukan sesi perangkat dan `sales.create`. Respons memuat meja, tagihan terbuka, kapasitas dan resep tanpa biaya. `POST` menerima `send`, `move`, `merge`, `ticket`, `split`, `cancel` dan `pay` pada shift aktif. Pembayaran memerlukan `payments.receive`.
- Ikuti [skema perintah](../../packages/contracts/src/fnb.ts). Gunakan UUID tetap untuk percobaan ulang. Sertakan versi terkini setiap tagihan yang akan diubah, termasuk kedua versi saat menggabungkan meja.

## Laporan modul 7

[Kontrak laporan](../../packages/contracts/src/reports.ts) menggunakan sesi web dan usaha aktif. Lihat [definisi hasil](../database/12-reporting.md#implementasi-modul-7).

- `POST /v1/reports` menerima `type`. Gunakan `run` dengan `filter` berisi outlet, tanggal awal dan akhir inklusif, serta pilihan halaman, kategori, kasir dan lokasi. Respons memuat ID hasil, versi KPI, waktu data, status, perbandingan dan tabel sesuai izin.
- `save` menyimpan filter dengan nama pribadi. `remove` menghapus filter berdasarkan ID. `open` membaca hasil terdahulu berdasarkan ID hasil. `threshold` menetapkan ambang 1–3650 hari untuk outlet dan kategori opsional.
- `GET /v1/reports/:id/:format` mengunduh PDF, XLSX atau CSV dengan format huruf kecil. Parameter `page` memilih tabel yang tersedia. Untuk `receipts`, gunakan `day` dan/atau `sku` untuk membatasi baris. Izin yang dicabut berlaku juga untuk hasil lama.

## Langganan modul 8

- `POST /v1/billing` khusus Owner aktif. [Kontrak](../../packages/contracts/src/billing.ts) menerima `view`, `order` dengan paket, siklus, add-on dan satu voucher opsional, `renew` dengan `enabled`, atau `void` dengan ID tagihan terbuka. Respons memuat status, pemakaian, kuota, pengingat, paket berikutnya dan riwayat tagihan. `storageBytes` menunjukkan pemakaian ruang. Saat `free=true`, `choice.plan` menunjukkan Lite sebagai acuan kuota. Abaikan tanggal asal untuk masa berlaku Free. Hanya `view` yang diizinkan.
- `GET /v1/billing/:id/pdf` mengunduh invoice milik usaha aktif berdasarkan nilai saat terbit.
- `POST /v1/billing/confirm` khusus layanan platform tepercaya melalui TLS. Gunakan Bearer `BILLING_CONFIRMATION_TOKEN` minimal 32 karakter. Endpoint dinonaktifkan jika token kosong. Layanan memverifikasi pembayaran di penyedia sebelum meneruskan tenant, invoice, event, transaction, amount, currency IDR dan paid. Server memeriksa tagihan dan nominal, lalu mencatat hasil secara idempoten. Jangan simpan token di aplikasi klien. Gateway komersial belum terhubung.
- Saat akses jual dibatasi, respons login kasir memuat `syncOnly` tanpa paket PIN. Perangkat mengirim antrean lama dan kembali ke layar PIN. Lihat [aturan akses](../database/03-subscription.md#implementasi-modul-8).
- `POST /v1/catalog/products` menerima `opening` opsional dengan outlet dan maksimal 1.000 baris SKU, lokasi, kuantitas dan biaya satuan. Lihat [impor stok awal](../database/04-catalog.md#impor-stok-awal).

## Jenis usaha

- `POST /v1/workspace/profile` khusus pemilik menerima `name` dan `businessType` opsional (`retail`, `fnb` atau `hybrid`). Tanpa `businessType`, jenis usaha tidak berubah. Perpindahan ke `retail` menghasilkan 409 selama masih ada tagihan meja terbuka.
- `GET /v1/identity/cashier/sales` memuat `fnb`. Nilainya `true` untuk usaha F&B dan campuran, atau bila outlet retail masih mempunyai tagihan meja terbuka agar tagihan itu dapat dilunasi.
- Endpoint F&B tidak menolak usaha retail. Pembatasan hanya pada tampilan.

## Satuan pecahan

`POST /v1/catalog/master` menerima `fractional` opsional pada satuan. Tanpa field ini, nilai lama dipertahankan. Satuan baru mengikuti [bawaan kode](../database/04-catalog.md#satuan-harga-dan-impor). Respons katalog, hasil `POST /v1/identity/cashier/catalog` dan satuan pada `GET /v1/identity/cashier/snapshot` selalu memuat `fractional`.

## Audit pilot

Owner menggunakan `POST /v1/audit` dengan [kontrak audit](../../packages/contracts/src/audit.ts). Perintah `list` mengembalikan 100 aktivitas per halaman, peringatan dan aturan terkini. Filter opsional meliputi outlet, aksi, tanggal WIB, nominal minimum, teks, ID peringatan dan offset. Gunakan semua outlet untuk harga katalog. Perintah `rule` menerima status aktif dan ambang 1–10.000. Perintah `review` menerima ID, keputusan wajar atau tindak lanjut serta catatan wajib. Keputusan kedua menghasilkan HTTP 409.

`GET /v1/audit/profile/:id` mengunduh lampiran JSON profil aktif. Owner dengan izin limit dapat mengirim `archive` ke `POST /v1/customers/:outlet` untuk menghapus nama dan nomor HP. Piutang atau saldo deposit menahan penghapusan. ID pelanggan dan riwayat keuangan tetap ada.

## Konsol platform

Pemilik membaca indikator dan daftar operasi serta mengonfirmasi perubahan lewat [kontrak operasi](../../packages/contracts/src/operations.ts). Jalur terpisah `POST /v1/telemetry` menerima [kategori error klien](17-observability.md#telemetri-klien) dengan batas 30 laporan per menit per alamat IP. Jalur ini tidak dapat membaca data.

Jalur `/v1/platform/*` khusus satu pemilik platform. Tanpa konfigurasi pemilik, seluruh jalur ini mengembalikan 404. Daftar endpoint, header dan aturannya ada di [TDD 23](23-platform-console.md#api).

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan URL, versi, metode, format respons, status HTTP, pagination, idempotensi, header, kontrak dan batas request. |
| 1.0 | 17 Desember 2026 | Setujui dokumen dan sediakan bahasa Inggris sejak MVP. |
| 1.1 | 21 Desember 2026 | Catat kontrak operasional modul 3. |
| 1.2 | 21 Desember 2026 | Tambahkan promosi, akses laci dan unduhan rekap. |
| 1.3 | 21 Desember 2026 | Lengkapi pembacaan data kasir, deposit, insentif, laporan tanpa faktur dan persetujuan refund. |
| 1.4 | 22 Desember 2026 | Tambahkan kontrak pembelian dan akses dokumen privat. |
| 1.5 | 22 Desember 2026 | Tambahkan API dan ekspor pembukuan. |
| 1.6 | 22 Desember 2026 | Tambahkan kontrak resep, produksi, meja dan kasir F&B. |
| 1.7 | 22 Desember 2026 | Tambahkan laporan, filter pribadi, ambang stok mati dan unduhan hasil. |
| 1.8 | 22 Desember 2026 | Tambahkan perintah langganan, konfirmasi platform, invoice dan impor saldo awal. |
| 1.9 | 22 Desember 2026 | Tambahkan operasi audit dan ekspor profil Owner. |
| 1.10 | 22 Desember 2026 | Tambahkan persetujuan selisih kas shift. |
| 1.11 | 23 Desember 2026 | Tambahkan rekap shift untuk kasir. |
| 1.12 | 23 Desember 2026 | Tambahkan kondisi retur `consumed` dan penanda racikan. |
| 1.13 | 23 Desember 2026 | Tambahkan tanggal terima dan ringkasan koreksi HPP pada pembelian. |
| 1.14 | 23 Desember 2026 | Tambahkan nominal yang sudah diretur pada pencarian struk. |
| 1.15 | 24 Desember 2026 | Tambahkan `fractional` pada satuan, harga dan snapshot kasir. |
| 1.16 | 24 Desember 2026 | Tambahkan jenis usaha pada profil dan `fnb` pada status kasir. |
| 1.17 | 24 Desember 2026 | Tambahkan endpoint kata sandi, verifikasi dua langkah, reset PIN dan angka batas request. |
| 1.18 | 24 Desember 2026 | Tautkan endpoint konsol platform. |
| 1.19 | 29 Desember 2026 | Perjelas respons langganan, kuota berkas dan pembatasan Free. |
| 1.20 | 29 Desember 2026 | Tegaskan pembatasan seluruh API konsol. |
| 1.21 | 29 Desember 2026 | Rujuk API operasi CMS dan penerimaan telemetri klien. |
| 1.22 | 29 Desember 2026 | Tambahkan kontrak pembuatan produk retail dari terminal. |
| 1.23 | 29 Desember 2026 | Tambahkan kontrak barang masuk dari terminal kasir. |
