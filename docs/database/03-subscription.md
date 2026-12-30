# 03 — Langganan dan penagihan

Draft v0.7 · 30 Desember 2026

Domain ini menjabarkan SaaS-03, SaaS-04 dan SaaS-06 sampai SaaS-08 di [PRD](../prd.md). Satu usaha berlangganan satu paket dasar dengan kuota dan add-on. Tagihan platform terpisah dari pembayaran di kasir, omzet, piutang dan buku besar merchant.

## Paket dan harga

Superadmin platform mengatur paket, fitur, kuota, harga per siklus, voucher dan promo melalui data konfigurasi. Semua paket mencakup kasir, inventori, HPP, resep F&B dan pembukuan lengkap. Hanya tawarkan fitur yang sudah tersedia sesuai [fase produk](../konsep-produk.md#11-usulan-pembagian-fase).

Tarif per usaha berlaku untuk [SaaS-06 dan SaaS-07](../prd.md). Semua paket mendukung transaksi tanpa batas, dashboard HP sesuai HP-02, pembelian, supplier dan laporan keuangan. Owner tidak dihitung sebagai staf.

| Komponen | Lite | Starter | Business | Enterprise |
|---|---:|---:|---:|---:|
| Per bulan | Rp49.000 | Rp99.000 | Rp199.000 | Kontrak |
| Outlet | 1 | 1 | 3 | Kontrak |
| Kasir offline hingga 24 jam | Tidak | Ya | Ya | Ya |
| Perangkat kasir | 1 | 2 | 6 | Kontrak |
| Staf aktif | 3 | 5 | 20 | Kontrak |
| Produk induk | 1.000 | 10.000 | Tanpa batas | Tanpa batas |
| Penyimpanan | 250 MB | 1 GB | 5 GB | Kontrak |

Lite mencakup lokasi Toko dan Gudang bawaan. Produksi batch mulai dari Starter. Sasaran Business mencakup transfer antar-outlet, peran kustom dan analitik lanjutan. Enterprise menambahkan API eksternal dan pendampingan sesuai kontrak. Transfer antar-outlet penuh, peran kustom, analitik lanjutan khusus paket serta API eksternal belum tersedia sebagai hak terpisah. Jangan menjanjikannya saat menjual paket.

Trial mengikuti kolom paket pilihan. Ikuti SaaS-07 untuk waktu pemakaian kuota. Sesi pemantauan tidak membuat terminal. Untuk penjualan pertama pemilik, periksa dan reservasi kapasitas sebelum penagihan secara atomik. Saat berhasil, ubah reservasi menjadi pemakaian aktif. Lepaskan jika batal atau gagal terkonfirmasi. Konfirmasi terputus harus ditelusuri dengan ID transaksi yang sama. Gunakan kembali ikatan perangkat yang sah dan cegah dua HP mengambil slot terakhir bersamaan. Saat turun ke Lite, ikuti peringatan dan sinkronisasi SaaS-07. Hentikan penerbitan izin offline baru dan batasi izin yang diterbitkan menjelang pergantian hingga waktu efektif perubahan. Sinkronisasi struk lama tetap tersedia.

**Free privat (OPS-07).** Paket ini memakai batas dan fitur Lite tanpa add-on. Hanya pemilik platform dapat memberi atau mencabutnya melalui [detail toko di konsol](../technical/23-platform-console.md#akses-free). Status internal `free` menghasilkan akses aktif tanpa tenggat. Paket dan tanggal asal disimpan. Masa trial tetap berjalan. Pencabutan tidak memulai trial baru, memulihkan perpanjangan otomatis atau menghapus data. Pemilik toko tetap dapat mengunduh tagihan lama. Setelah Free dicabut, pemilik dapat kembali memesan paket publik.

Siklus tagihan tersedia untuk 1, 3, 6 dan 12 bulan. Contoh diskon masing-masing 0%, 5%, 10% dan 20%. Contoh add-on bulanan mencakup satu outlet Rp75.000, lima karyawan Rp25.000, satu perangkat Rp25.000, 1.000 produk Rp15.000 dan analitik lanjutan Rp50.000.

Kuota produk dihitung per [produk induk](04-catalog.md#identitas-dan-histori), termasuk saat impor dan perubahan paket.

## Siklus langganan

| Status | Pemicu dan hak akses | Transisi |
|---|---|---|
| `free` | Akses privat tanpa tagihan | Pencabutan mengembalikan sisa trial atau akses terbatas. |
| `trialing` | Uji coba 14 hari | Pembayaran terkonfirmasi mengaktifkan paket. Tanpa pembayaran, masuk expired saat trial berakhir. |
| `active` | Akses sesuai paket dan add-on | Perpanjangan otomatis opsional. Tagihan jatuh tempo yang belum dibayar memulai past_due. Pembatalan perpanjangan memulai cancelled. |
| `past_due` | Masa tenggang 7 hari dengan akses penuh | Pembayaran memulihkan active. Setelah tenggang habis, masuk suspended. |
| `cancelled` | Perpanjangan dibatalkan, akses berlaku sampai akhir periode berbayar | Masuk expired pada akhir periode. |
| `suspended` | Akses terbatas karena tunggakan | Pelunasan memulihkan active. |
| `expired` | Trial atau periode yang dibatalkan telah berakhir | Pembayaran langganan baru memulihkan active. |

Kirim pengingat pada H-7, H-3 dan H-1 sebelum jatuh tempo. Owner dapat melihat riwayat pembayaran, mengunduh invoice PDF, memilih perpanjangan otomatis dan menghentikannya.

Pada suspended atau expired, Owner tetap dapat masuk, melihat dan mengekspor data serta membayar. Perangkat berhenti menerima penjualan baru saat mengetahui pembatasan atau ketika [otorisasi offline](02-auth.md#sesi-dan-perangkat) berakhir, mana yang lebih dahulu. Pertahankan sinkronisasi transaksi lama tanpa membuka akses transaksi baru.

Target retensi adalah 180 hari setelah expired. Kebijakan akhir, termasuk penanganan data saat suspended dan setelah masa retensi, perlu ditinjau sebelum mengaktifkan penghapusan otomatis.

## Perubahan paket dan penagihan

- Upgrade berlaku segera setelah pembayaran selisih prorata terkonfirmasi. Sebagai contoh, selisih harga Rp100.000 dengan setengah periode tersisa menghasilkan Rp50.000 sebelum promo. Simpan periode, dasar hitung dan pembulatan di rincian invoice.
- Downgrade berlaku pada periode berikutnya. Jika penggunaan 1.200 produk turun ke kuota 1.000, pertahankan seluruh produk dan izinkan penjualan produk lama. Blokir penambahan yang melampaui kuota, termasuk impor, sampai ada kapasitas.
- Simpan versi harga dan salinan nilai setiap baris saat menerbitkan invoice. Perubahan harga atau voucher berikutnya tidak mengubah PDF lama.
- Verifikasi konfirmasi gateway terhadap tagihan, nominal dan mata uang. Catat ID event unik per penyedia. Proses pembayaran dan aktivasi sekali per transaksi penyedia, termasuk jika beberapa event berbeda melaporkan pembayaran yang sama. Catat kegagalan tanpa mengaktifkan paket.

## Rancangan data

Ikuti [konvensi database](conventions.md). Gunakan ruang nama khusus billing platform agar nama tabel pembayaran tidak berbenturan dengan transaksi POS. Definisi paket bersifat global. Langganan, penggunaan, tagihan dan pembayaran terikat ke tenant. Event yang belum terverifikasi hanya dapat diproses layanan platform.

| Tabel | Data dan relasi utama |
|---|---|
| `plans`, `plan_prices` | Kode paket, siklus, mata uang, nominal, versi dan rentang berlaku |
| `features`, `plan_features` | Kode fitur, satuan kuota dan batas tiap paket |
| `subscriptions` | Tenant, status, awal dan akhir periode, akhir trial, batas tenggang, perpanjangan otomatis dan waktu pembatalan |
| `subscription_items` | Langganan, paket dasar atau add-on, versi harga dan jumlah |
| `subscription_changes` | Paket asal, tujuan, pemohon, waktu efektif dan tagihan prorata |
| `invoices`, `invoice_items` | Nomor invoice, jatuh tempo, status, rincian harga, diskon dan total |
| `payments`, `payment_attempts` | Invoice, penyedia, referensi transaksi, nominal dan hasil setiap percobaan |
| `payment_webhook_events` | Penyedia, ID event, status verifikasi dan hasil pemrosesan |
| `coupons`, `coupon_redemptions` | Syarat, masa aktif, batas pemakaian serta pemakaian per tenant dan invoice |
| `usage_counters` | Tenant, fitur, periode dan jumlah terpakai |
| `billing_events` | Riwayat perubahan status, aktor dan dokumen sumber secara append-only |

## Keputusan terbuka

Pilih gateway pembayaran SaaS secara terpisah dari pembayaran POS. Tetapkan harga add-on, cakupan trial, aturan penggabungan diskon dan kebijakan retensi final.

## Implementasi modul 8

[Migrasi billing](../../packages/backend/subscription/src/migrations/20261222130000-billing.ts) dan [kontrak API](../technical/05-rest-api.md#langganan-modul-8) mencakup langganan platform tanpa pencatatan di akun merchant.

- `subscription.prices` menyimpan konfigurasi global `public-1`. Harga Enterprise berasal dari kolom `contract` per usaha. Tanpa harga, penerbitan tagihan Enterprise ditolak. Kuota dihitung dari paket dan jumlah unit add-on. Pemakaian dihitung dari outlet, staf aktif selain Owner, terminal kasir yang belum dicabut dan produk induk.
- [Kontrak paket](../../packages/contracts/src/billing.ts) menetapkan MB desimal. Hitung byte lampiran pembelian dan pembayaran siap pakai serta reservasi aktif per usaha. Permintaan unggah berikutnya membebaskan reservasi tertunda setelah 24 jam. Penguncian baris langganan melindungi pemeriksaan sampai reservasi tersimpan. Foto produk belum memakai jalur unggah ini. Kuota Enterprise tanpa konfigurasi khusus dibaca tanpa batas.
- `subscriptions` menyimpan pilihan saat ini, batas waktu dan paket berikutnya. Status efektif dihitung saat membaca data. Trial berakhir langsung setelah 14 hari. Periode berbayar yang dibatalkan tetap berlaku hingga batas periode. Periode lain memiliki masa tenggang tujuh hari. Setelah pembatasan, Owner tetap bisa mengunduh laporan dan membayar. Perangkat hanya mendapat token sinkronisasi tanpa paket PIN offline. Server mengenali pengiriman ulang event yang telah diproses. Setelah batas paket, struk dari sesi offline yang masih sah diterima hingga perangkat pertama kali menerima pembatasan atau otorisasi 24 jam berakhir, mana yang lebih dahulu.
- `invoices` menyimpan salinan harga, versi, baris, jatuh tempo dan diskon. Setiap usaha boleh mempunyai satu tagihan terbuka. Diskon siklus berlaku pada paket dasar. Biaya add-on dikalikan jumlah bulan. Upgrade memakai selisih harga siklus dikalikan proporsi waktu tersisa, dibulatkan ke atas dalam rupiah. Upgrade berlaku saat lunas. Pembayaran awal untuk siklus berikutnya disimpan sebagai `prepaid` dan baru mengubah kuota di batas periode.
- `promos` membatasi paket, jumlah bulan minimum, rentang waktu dan kapasitas. Satu voucher per invoice, sesudah diskon siklus atau prorata. Diskon voucher dibulatkan ke bawah. Penerbitan memesan satu pemakaian, pembatalan melepaskannya. Satu usaha dapat menggunakan setiap kode satu kali. Tagihan yang dibatalkan tidak dihitung.
- Perpanjangan otomatis menerbitkan invoice sejak H-7 tanpa mendebit rekening. Pengingat muncul di aplikasi. Pemilik platform dapat mengatur harga kontrak Enterprise dan voucher serta mengonfirmasi penerimaan dana secara manual melalui [operasi konsol](../technical/23-platform-console.md#operasi-pemilik). Masa voucher mencakup hari terakhir dalam WIB. Penghentian tidak mengubah invoice yang sudah terbit. Tidak ada penghapusan otomatis.
- `events` merekam perintah dan konfirmasi. ID event dan referensi transaksi berhasil bersifat unik. `calendar` memuat ID usaha untuk penjadwalan. Hasil pengingat disimpan menurut usaha, batas periode dan jumlah hari di `reminders`.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Catat paket, siklus, perubahan akses, pembayaran dan rancangan data billing platform. |
| 0.2 | 17 Desember 2026 | Tetapkan satuan kuota produk induk. |
| 0.3 | 22 Desember 2026 | Catat skema aktual, penagihan simulasi, akses saat terlambat dan aktivasi pembayaran. |
| 0.4 | 29 Desember 2026 | Tetapkan tarif dan kuota public-1, penyimpanan, serta pemberian dan pencabutan Free. |
| 0.5 | 29 Desember 2026 | Hubungkan voucher, kontrak dan konfirmasi pembayaran manual dengan audit CMS. |
| 0.6 | 30 Desember 2026 | Bedakan kuota terminal dan hak offline dari akses dashboard HP. |
| 0.7 | 30 Desember 2026 | Perjelas pemakaian kuota saat transaksi pertama pemilik. |
