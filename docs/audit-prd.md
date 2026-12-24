# Audit kesesuaian PRD

Draft v0.9 · 24 Desember 2026

Audit ini membandingkan kode di commit `597126f` dengan 88 kebutuhan [PRD v0.20](prd.md). Tambahan v0.19 untuk jual pecahan dan v0.20 untuk jenis usaha diperiksa pada 24 Desember 2026 setelah fiturnya dibuat. Versi 0.2 memperbarui status setelah perbaikan urutan 1, 2, 3 dan 9. Belum semua kriteria bagian 3–5 PRD lulus, sehingga [syarat pilot](prd.md#6-batas-rilis-dan-kelulusan-pilot) belum terpenuhi.

Kebutuhan OPS-01 sampai OPS-06 dari PRD v0.21 adalah alat internal di luar syarat pilot dan tidak dihitung di sini. Buktinya ada di [TDD 23](technical/23-platform-console.md#verifikasi).

## Ringkasan

| Area | Jumlah | Gagal | Belum lengkap | Perlu bukti | Sesuai |
|---|---|---|---|---|---|
| Langganan dan aktivasi | 8 | 0 | 0 | 4 | 4 |
| Katalog | 4 | 0 | 0 | 1 | 3 |
| Kasir | 15 | 0 | 4 | 1 | 10 |
| F&B | 10 | 0 | 2 | 3 | 5 |
| Inventori | 9 | 0 | 0 | 1 | 8 |
| Pembelian | 5 | 0 | 0 | 1 | 4 |
| Pembayaran dan kas | 8 | 0 | 1 | 2 | 5 |
| Pembukuan | 13 | 0 | 1 | 2 | 10 |
| Laporan | 5 | 0 | 0 | 2 | 3 |
| Lintas modul | 11 | 0 | 3 | 3 | 5 |
| **Total** | **88** | **0** | **11** | **20** | **57** |

- **Gagal** — perilaku utama tidak memenuhi kriteria.
- **Belum lengkap** — sebagian kriteria belum dibangun atau keliru.
- **Perlu bukti** — kodenya ada, tetapi pengujian belum membuktikan seluruh kriteria.
- **Sesuai** — kode dan pengujian yang diperiksa mendukung kriteria. Catatan pengujian lanjutan ada di kolom tindak lanjut.

## Perbaikan sebelum pilot

Urutan berdasarkan risiko uang atau transaksi hilang. Hanya urutan 7 yang masih terbuka. Perbaikan lainnya dicakup [closing.mjs](../apps/api/test/closing.mjs), [kitchen.mjs](../apps/api/test/kitchen.mjs), [recost.mjs](../apps/api/test/recost.mjs) dan [rounding.mjs](../apps/api/test/rounding.mjs).

| Urutan | Masalah | Dampak | ID |
|---|---|---|---|
| 1 | Penjualan offline yang tiba setelah Owner menutup paksa shift ditolak tanpa bukti di server | Uang sudah diterima, tetapi penjualan tidak masuk omzet, stok atau antrean tinjau | NFR-02, NFR-10 |
| 2 | Satu buka shift yang ditolak menahan semua event sesudahnya | Penjualan perangkat berhenti terkirim dan sinkron ulang tidak memulihkannya | NFR-02 |
| 3 | Bulan bisa dikunci saat selisih kas belum dijurnal atau perangkat lama belum melapor | Laporan terkunci dengan angka yang salah | ACC-07 |
| 4 | Kas seharusnya di aplikasi tidak memuat pembayaran meja dan sudah terlihat sebelum hitungan selesai | Selisih kas palsu dan hitungan fisik mudah disesuaikan | POS-01 |
| 5 | Retur menu racikan mengembalikan stok menu, bukan bahan, tanpa pilihan sudah dikonsumsi | Stok, HPP dan margin salah | POS-06, ACC-08 |
| 6 | Penerimaan mundur tidak menghitung ulang HPP | Laba periode terbuka salah | INV-05 |
| 7 | Tagihan meja hanya bisa dibayar tunai dan semua barang mendapat tiket dapur | Skenario B tidak dapat diselesaikan | FNB-02, FNB-09, POS-04 |
| 8 | Diskon dapat membuat baris gratis bernilai minus Rp1, sedangkan retur kehilangan sisa pembulatan pajak | Struk, retur dan jurnal selisih | POS-03, NFR-05 |
| 9 | Konflik yang sudah ditinjau tetap muncul di laporan | Peringatan laporan tidak pernah bersih | REP-04 |

Setelah itu lengkapi kebutuhan yang belum memiliki layar atau alur: pembayaran EDC dan dompet digital, cicilan dan pelunasan beberapa bon, izin rekonsiliasi untuk Akuntan, penggantian segmen usaha, cadangan lokal, bahasa Inggris, laci otomatis, pemulihan keranjang aktif dan alasan tutup paksa di PDF.

## Skenario penerimaan

| Skenario PRD | Hasil | Keterangan |
|---|---|---|
| A. Toko retail | Lulus lewat API | Stok akhir 16 unit senilai Rp192.000, penjualan bersih Rp72.000 dan HPP Rp48.000 |
| B. Kedai | Terhambat | Belum dijalankan. Kode belum menyediakan QRIS untuk bagian tagihan dan pilihan barang tanpa tiket dapur |
| C. Offline akhir bulan | Perlu diulang | Penyebab gagal sudah diperbaiki: selisih Rp5.000 menahan kunci bulan sampai disetujui. Skenario utuh belum dijalankan ulang |

## Reproduksi masalah

Hasil berikut adalah keadaan sebelum perbaikan. Semuanya sudah diperbaiki.

| Kode | Langkah | Hasil |
|---|---|---|
| C | Tutup shift dengan selisih Rp5.000 lalu kunci bulan | Penguncian diterima dan daftar penghambat kosong |
| D | Beri diskon transaksi pada keranjang yang memuat baris gratis | Baris gratis bernilai minus Rp1. Kontrak API menolak nilai minus, sehingga seluruh kiriman antrean kasir ikut tertahan |
| E | Kunci periode saat perangkat lama terakhir melaporkan nol transaksi tertunda | Penguncian diterima |
| F | Selesaikan semua konflik di antrean tinjau lalu buka laporan | Dua konflik masih tampil |
| G | Tutup paksa shift lalu kirim penjualan dari shift itu | `rejected`, pesan "Shift sudah ditutup.". Tidak ada pesanan, bukti event atau entri antrean tinjau |
| H | Kirim buka shift saat terminal masih punya shift terbuka, lalu penjualan shift itu dan satu event kas yang sah | Buka shift `rejected`. Penjualan dan event kas tetap `retry` pada tiga kali kirim |

Kasus H dapat terjadi pada F&B. Server menolak tutup shift jika masih ada tagihan meja terbuka, sedangkan aplikasi kasir sudah menutup shift itu di perangkat. Aplikasi kini memeriksa tagihan meja sebelum menutup shift dan server menunda tutup shift itu. Di emulator, penyimpanan hitungan ditahan selama tagihan meja terbuka dan shift dapat ditutup setelah tagihan dibayar.

## Keputusan terbuka

D-01, D-02, D-04, D-05, D-06 dan D-07 masih memerlukan [keputusan atau konfirmasi](prd.md#7-keputusan-terbuka). D-05 menahan uji perangkat. D-04 menahan tinjauan akuntan. D-06 menahan pemakaian QRIS dengan uang asli.

## Cara dan batas audit

- Rangkaian build, uji unit dan uji integrasi API yang ada lulus pada 22 Desember 2026. Uji tersebut belum mencakup masalah di atas saat audit dibuat.
- Reproduksi A, C sampai H memakai data sintetis di lingkungan lokal.
- Temuan tanpa kode reproduksi berasal dari pembacaan kode dan pengujian.
- Belum diuji: printer, laci, scanner, Android 8, QRIS merchant asli, operasi 24 jam di perangkat dan lingkungan staging.
- Kesesuaian tampilan terhadap POS.pen dicatat terpisah di [status UI](ui-status.md).

## Rincian per kebutuhan

### Langganan dan aktivasi

| ID | Status | Temuan | Tindak lanjut | Rujukan |
|---|---|---|---|---|
| SaaS-01 | Sesuai | Usaha baru memilih segmen dan mengundang staf. Pemilik mengganti jenis usaha di Pengaturan. F&B hanya tampil untuk usaha F&B dan campuran. Resep, meja, tagihan, stok dan biaya tetap sama setelah pindah ke retail lalu kembali. | Pertahankan uji perpindahan segmen. | [kitchen.mjs](../apps/api/test/kitchen.mjs), [workspaces.ts](../apps/api/src/accounts/workspaces.ts), [nav.ts](../apps/web/src/app/nav.ts) |
| SaaS-02 | Perlu bukti | Ada isolasi tenant dan database lokal per usaha. Tes outlet asing dan audit lintas usaha belum membuktikan semua jalur dengan SKU identik. | Pakai dua usaha dengan SKU sama di perangkat yang sama. Uji struk, hasil pencarian, unduhan dan ganti akun. | [accounts.mjs:317](../apps/api/test/accounts.mjs#L317), [reports.mjs:8](../apps/api/test/reports.mjs#L8), [db.ts:46](../apps/mobile/src/sales/db.ts#L46) |
| SaaS-03 | Sesuai | Invoice, riwayat, konfirmasi ulang dan aktivasi ada di domain langganan yang terpisah dari penjualan. | Pertahankan pengujian konfirmasi berulang dan cek omzet sebelum serta sesudah aktivasi. | [billing.mjs:22](../apps/api/test/billing.mjs#L22), [billing.ts:216](../packages/backend/subscription/src/infrastructure/billing.ts#L216) |
| SaaS-04 | Sesuai | Pengingat H-7/3/1, tenggang, blokir transaksi baru, ekspor dan aktivasi kembali diuji. Perangkat punya jalur khusus mengirim struk lama. | Ulangi pada terminal pilot dengan antrean sebelum dan sesudah batas. | [billing.mjs:74](../apps/api/test/billing.mjs#L74), [terminal.ts:125](../apps/mobile/src/terminal.ts#L125) |
| SaaS-05 | Sesuai | Pratinjau memeriksa barcode dan satuan. Ada pengujian data pembukaan ganda dan jurnal stok. | Ulangi impor file yang sudah dikoreksi dan cocokkan histori. | [sheet.ts:81](../apps/web/src/catalog/sheet.ts#L81), [catalog.mjs:157](../apps/api/test/catalog.mjs#L157) |
| SaaS-06 | Perlu bukti | Kombinasi harga diuji di domain. Pemesanan Enterprise pada konfigurasi tes ditolak. Opsi otomatis membuat invoice, aktivasi menunggu konfirmasi. | Uji kontrak Enterprise yang valid dan perpanjangan satu siklus penuh. Putuskan kebutuhan penagihan otomatis di D-02. | [billing.test.ts:13](../packages/backend/subscription/src/domain/billing.test.ts#L13), [billing.ts:118](../packages/backend/subscription/src/infrastructure/billing.ts#L118), [billing.mjs:19](../apps/api/test/billing.mjs#L19) |
| SaaS-07 | Perlu bukti | Prorata, downgrade dan kuota tersedia. Bukti belum mencakup penurunan saat data melebihi kuota lalu pemulihan lewat add-on di semua jenis sumber daya. | Uji produk, staf dan perangkat dengan data lama melebihi batas. | [billing.mjs:63](../apps/api/test/billing.mjs#L63), [setup.ts:54](../packages/backend/subscription/src/infrastructure/setup.ts#L54), [catalog.ts:182](../apps/api/src/accounts/catalog.ts#L182) |
| SaaS-08 | Perlu bukti | Ada pembatasan voucher dan pembandingan PDF. Tes yang ditemukan menolak voucher invalid, belum membuktikan persaingan atas kuota terakhir. | Uji dua klaim serentak untuk satu kuota dan unduh ulang setelah tarif berubah. | [billing.ts:63](../packages/backend/subscription/src/infrastructure/billing.ts#L63), [billing.mjs:18](../apps/api/test/billing.mjs#L18) |

### Katalog

| ID | Status | Temuan | Tindak lanjut | Rujukan |
|---|---|---|---|---|
| CAT-01 | Sesuai | Pembentuk kombinasi varian, pembatasan SKU dan kuota berbasis produk tersedia. | Pertahankan contoh dua warna kali tiga ukuran. | [editor.tsx:192](../apps/web/src/catalog/editor.tsx#L192), [catalog.ts:182](../apps/api/src/accounts/catalog.ts#L182), [catalog.mjs:60](../apps/api/test/catalog.mjs#L60) |
| CAT-02 | Perlu bukti | Label, pencarian dua sumber barcode dan izin pecahan per satuan ada. Cetak dan pemindaian hasil impor pada alat fisik belum terbukti. | Ekspor, impor, cetak dan pindai kode bernol awal dengan scanner pilot. | [catalog.tsx:184](../apps/web/src/catalog/catalog.tsx#L184), [sheet.ts:81](../apps/web/src/catalog/sheet.ts#L81), [catalog.mjs:64](../apps/api/test/catalog.mjs#L64) |
| CAT-03 | Sesuai | Ada penguncian tipe dan satuan setelah varian dipakai, penonaktifan serta pencarian berdasarkan riwayat. | Pertahankan uji struk lama sesudah penggantian produk. | [catalog.mjs:76](../apps/api/test/catalog.mjs#L76), [catalog.ts](../packages/backend/catalog/src/catalog.ts) |
| CAT-04 | Sesuai | Paket diekspansi menjadi bahan dan komponen. Uji mencakup pengiriman pembayaran berulang serta jejak biaya. | Retur paket diuji pada POS-06. | [kitchen-stock.ts:41](../apps/api/src/accounts/kitchen-stock.ts#L41), [kitchen.mjs:175](../apps/api/test/kitchen.mjs#L175) |

### Kasir

| ID | Status | Temuan | Tindak lanjut | Rujukan |
|---|---|---|---|---|
| POS-01 | Sesuai | Kas seharusnya tampil setelah hitungan disimpan, dan hitung ulang tercatat di alasan. Rekap memuat tunai, QRIS, lainnya, kasbon, void dan refund. Pembayaran meja dan biaya dari dashboard ikut dihitung, termasuk saat offline setelah data server pernah diambil. | Uji di ponsel dan tablet asli. Biaya dari dashboard yang belum sempat diambil perangkat baru terhitung setelah online. | [recap.ts](../packages/backend/sales/src/infrastructure/recap.ts), [useCount.ts](../apps/mobile/src/shift/useCount.ts), [logic.test.ts](../apps/mobile/src/shift/logic.test.ts), [closing.mjs](../apps/api/test/closing.mjs), [kitchen.mjs](../apps/api/test/kitchen.mjs) |
| POS-02 | Sesuai | Ada kode kamera, input scanner, konversi dus, jumlah desimal, isian nominal dan penghitungan kembali harga grosir. | Uji scanner fisik bersama NFR-06. | [catalog.mjs:64](../apps/api/test/catalog.mjs#L64), [sales.mjs:77](../apps/api/test/sales.mjs#L77), [weighed.mjs](../apps/api/test/weighed.mjs), [sale.ts:99](../apps/mobile/src/sales/sale.ts#L99) |
| POS-03 | Sesuai | Diskon transaksi per baris dibatasi nilai barisnya. Sisa pembulatan jatuh ke baris terakhir yang masih bernilai, sehingga baris gratis tetap nol. | Pertahankan uji acak alokasi. | [cart.ts](../packages/business-logic/src/cart.ts), [cart.test.ts](../packages/business-logic/src/cart.test.ts), [rounding.mjs](../apps/api/test/rounding.mjs) |
| POS-04 | Belum lengkap | Kontrak mengenal EDC dan wallet. Kasir hanya menawarkan tunai, QRIS, transfer, tempo dan kasbon. Transfer menyaring channel transfer saja. Campuran QRIS dan tunai tersedia. | Sediakan konfigurasi serta pembayaran EDC dan dompet digital, termasuk kombinasi, verifikasi dan kembalian. | [PayScreen.tsx:32](../apps/mobile/src/sell/PayScreen.tsx#L32), [Transfer.tsx:35](../apps/mobile/src/sell/Transfer.tsx#L35), [commands.ts:26](../packages/backend/payment/src/domain/commands.ts#L26), [Qris.tsx:666](../apps/web/src/settings/Qris.tsx#L666) |
| POS-05 | Perlu bukti | Cetak, antrean, cetak ulang dan berbagi sistem tersedia. Simulasi belum membuktikan keluaran kertas dan WhatsApp. | Cabut dan sambung ulang kedua printer. Hitung nomor struk serta transaksi di server. | [thermal.test.ts:19](../apps/mobile/src/thermal.test.ts#L19), [PayScreen.tsx](../apps/mobile/src/sell/PayScreen.tsx), [History.tsx:144](../apps/mobile/src/more/History.tsx#L144) |
| POS-06 | Sesuai | Kasir memilih kondisi tiap baris. Racikan yang belum dibuat mengembalikan bahan sesuai penjualan, makanan yang sudah dibuat tidak mengubah stok dan HPP, dan paket rusak hanya memasukkan barang jadinya ke stok rusak. | Satu paket hanya memiliki satu kondisi per retur. Pertimbangkan retur per komponen bila pilot membutuhkannya. | [refunds.ts](../packages/backend/sales/src/infrastructure/refunds.ts), [kitchen-stock.ts](../apps/api/src/accounts/kitchen-stock.ts), [RefundScreen.tsx](../apps/mobile/src/more/RefundScreen.tsx), [kitchen.mjs](../apps/api/test/kitchen.mjs) |
| POS-07 | Belum lengkap | API cicilan tersedia. Layar pelanggan menyediakan deposit, tetapi belum ditemukan pemanggil collections dari web atau Android untuk langsung menerima cicilan tunai. | Tambahkan penerimaan tunai dan telusuri umur piutang serta jurnal tanpa omzet ulang. | [payments.mjs:76](../apps/api/test/payments.mjs#L76), [Deposit.tsx:49](../apps/web/src/customers/Deposit.tsx#L49) |
| POS-08 | Sesuai | Parkir eksplisit menyimpan nama, nomor dan keranjang di SQLite serta memuat kembali daftar. | Uji mati paksa saat pemulihan keranjang. Lihat NFR-01. | [sale.ts:445](../apps/mobile/src/sales/sale.ts#L445), [db.ts:271](../apps/mobile/src/sales/db.ts#L271) |
| POS-09 | Sesuai | Ada uang muka dan penyerahan bertahap dengan sisa kuantitas. Uji penyerahan ada di suite penjualan. | Cocokkan uang muka dan mutasi setelah pengiriman ulang. | [sales.mjs:343](../apps/api/test/sales.mjs#L343), [extras.ts:360](../packages/backend/sales/src/infrastructure/extras.ts#L360) |
| POS-10 | Sesuai | Izin insidental, persetujuan harga dan kombinasi diskon promosi punya implementasi serta tes. | Tambahkan kasus baris gratis di POS-03. | [sales.mjs:295](../apps/api/test/sales.mjs#L295), [sales.test.ts:181](../packages/business-logic/src/sales.test.ts#L181), [sales-b.mjs:7](../apps/api/test/sales-b.mjs#L7) |
| POS-11 | Belum lengkap | API memproses beberapa tagihan dan menandai kasbon offline. Layar deposit memilih satu tagihan. Tidak ditemukan formulir alokasi multi-bon untuk satu pembayaran kasir. | Hubungkan UI ke collections dan uji dua bon pelanggan sama dengan satu pembayaran. | [payments.mjs:49](../apps/api/test/payments.mjs#L49), [events.ts:255](../packages/backend/sales/src/infrastructure/events.ts#L255), [Deposit.tsx:28](../apps/web/src/customers/Deposit.tsx#L28) |
| POS-12 | Sesuai | Tukar barang menghubungkan retur dan pengganti, serta membebankan selisih. Diperlukan akses online dan persetujuan. | Pertahankan tes pengulangan dan batas sisa retur. | [extras.ts:189](../packages/backend/sales/src/infrastructure/extras.ts#L189), [sales-b.mjs:175](../apps/api/test/sales-b.mjs#L175), [RefundScreen.tsx:129](../apps/mobile/src/more/RefundScreen.tsx#L129) |
| POS-13 | Sesuai | Insentif default mati. Izin, nominal, penerima, bukti dan cara bayar diperiksa saat checkout. | Ulangi tes pembayaran transfer dan kas dengan bukti asli di staging. | [sales.mjs:372](../apps/api/test/sales.mjs#L372), [extras.ts:262](../packages/backend/sales/src/infrastructure/extras.ts#L262), [CheckoutTools.tsx:278](../apps/mobile/src/sell/CheckoutTools.tsx#L278) |
| POS-14 | Belum lengkap | Alasan tutup paksa disimpan dan terlihat di web. Ekspor shift yang ditemukan memuat status dan angka tanpa alasan tutup paksa. | Tambahkan alasan dan pelaku di PDF serta uji isi file. | [events.ts:506](../packages/backend/sales/src/infrastructure/events.ts#L506), [Sales.tsx:354](../apps/web/src/sales/Sales.tsx#L354), [export.ts:17](../packages/backend/cash-management/src/infrastructure/export.ts#L17) |
| POS-15 | Sesuai | Pelanggan offline, sinkronisasi, penanda nomor sama, izin limit dan penolakan hapus saat berpiutang tersedia. | Uji gabungan dua terminal setelah offline. | [customers.ts:21](../apps/mobile/src/sales/customers.ts#L21), [payments.mjs:19](../apps/api/test/payments.mjs#L19), [payments.ts:211](../apps/api/src/accounts/payments.ts#L211) |

### F&B

| ID | Status | Temuan | Tindak lanjut | Rujukan |
|---|---|---|---|---|
| FNB-01 | Sesuai | Dua kopi dengan extra shot memakai 54 g. Baris menyimpan komposisi dan versi. | Pertahankan histori saat resep berubah. | [kitchen.mjs:66](../apps/api/test/kitchen.mjs#L66), [kitchen.mjs:170](../apps/api/test/kitchen.mjs#L170), [service.ts:347](../packages/backend/fnb/src/infrastructure/service.ts#L347) |
| FNB-02 | Belum lengkap | Semua tambahan mendapat tiket. Produk tanpa resep atau stasiun mendapat Dapur. Skenario B meminta hanya kopi masuk dapur. | Sediakan opsi tanpa tiket untuk barang kemasan dan uji tambahan item. | [service.ts:345](../packages/backend/fnb/src/infrastructure/service.ts#L345), [Kitchen.tsx:36](../apps/mobile/src/sell/Kitchen.tsx#L36) |
| FNB-03 | Sesuai | Pecah tagihan, tolak bayar ulang dan finalisasi setelah semua bagian dibayar tersedia untuk tunai. | Tambahkan pengujian lintas metode pada skenario B. | [service.ts:457](../packages/backend/fnb/src/infrastructure/service.ts#L457), [kitchen.mjs:197](../apps/api/test/kitchen.mjs#L197) |
| FNB-04 | Sesuai | Produksi, pemotongan bahan saat final, penjualan barang hasil dan limbah pesanan batal memiliki jalur terpisah. | Pertahankan uji retur racikan sesuai POS-06. | [kitchen-stock.ts:48](../apps/api/src/accounts/kitchen-stock.ts#L48), [kitchen.mjs:104](../apps/api/test/kitchen.mjs#L104), [kitchen.mjs:235](../apps/api/test/kitchen.mjs#L235) |
| FNB-05 | Sesuai | Versi menurut tanggal, bahan setengah jadi dan penolakan siklus tercakup. | Uji pesanan terbuka lintas perubahan versi. | [recipe.test.ts:42](../packages/backend/fnb/src/domain/recipe.test.ts#L42), [kitchen.mjs:92](../apps/api/test/kitchen.mjs#L92) |
| FNB-06 | Sesuai | Kapasitas, reservasi, substitusi dan pembatasan jumlah tersedia. | Uji ulang dua terminal memesan bahan terakhir. | [service.ts:68](../packages/backend/fnb/src/infrastructure/service.ts#L68), [recipe.test.ts:42](../packages/backend/fnb/src/domain/recipe.test.ts#L42), [Kitchen.tsx:467](../apps/mobile/src/sell/Kitchen.tsx#L467) |
| FNB-07 | Perlu bukti | Ada rekonsiliasi produksi dan kasus target 100 hasil 95. Belum dibuktikan penuh perlakuan saat semua hasil gagal beserta jurnal kerugian. | Uji output nol, overhead dan pemisahan kerugian abnormal. | [service.ts:244](../packages/backend/fnb/src/infrastructure/service.ts#L244), [kitchen.mjs:110](../apps/api/test/kitchen.mjs#L110), [Kitchen.tsx:359](../apps/web/src/fnb/Kitchen.tsx#L359) |
| FNB-08 | Perlu bukti | Ada alokasi beberapa hasil. Contoh integrasi memakai dua keluaran. Belum ada bukti lengkap empat keluaran bernilai Rp60.000. | Ulangi konfirmasi empat hasil lalu cocokkan nilai dan kuantitas per SKU. | [service.ts:262](../packages/backend/fnb/src/infrastructure/service.ts#L262), [kitchen.mjs:127](../apps/api/test/kitchen.mjs#L127) |
| FNB-09 | Belum lengkap | Gabung, pindah dan split tersedia. Setiap pembayaran bagian mengirim tendered dan menambah laci, tanpa metode QRIS. Ini menghambat skenario B. | Pisahkan metode per bagian dan lepaskan meja setelah konfirmasi bagian terakhir. | [Kitchen.tsx:690](../apps/mobile/src/sell/Kitchen.tsx#L690), [Kitchen.tsx:725](../apps/mobile/src/sell/Kitchen.tsx#L725), [kitchen.ts:45](../apps/api/src/accounts/kitchen.ts#L45), [kitchen.mjs:179](../apps/api/test/kitchen.mjs#L179) |
| FNB-10 | Perlu bukti | Pemakaian, limbah dan margin tersedia. Contoh margin 65,2% belum diverifikasi dari pesanan sampai tampilan. | Uji omzet Rp25.000 dan HPP Rp8.700 lalu cocokkan dengan jurnal. | [Kitchen.tsx:335](../apps/web/src/fnb/Kitchen.tsx#L335), [Kitchen.tsx:441](../apps/web/src/fnb/Kitchen.tsx#L441) |

### Inventori

| ID | Status | Temuan | Tindak lanjut | Rujukan |
|---|---|---|---|---|
| INV-01 | Sesuai | Penerimaan tempo dengan ongkir, utang dan penolakan nomor faktur duplikat lulus. Lihat skenario A. | Pertahankan uji faktur berulang dari pemasok yang sama. | [purchasing.mjs:62](../apps/api/test/purchasing.mjs#L62), [execute.ts:254](../packages/backend/purchasing/src/infrastructure/execute.ts#L254) |
| INV-02 | Sesuai | Rata-rata bergerak, bonus, alokasi nilai, kuantitas, berat dan manual tersedia. A menghasilkan Rp12.000 per unit. | Uji pembulatan biaya lintas banyak baris. | [purchase.ts:193](../packages/backend/purchasing/src/domain/purchase.ts#L193), [Receiving.tsx:285](../apps/web/src/purchasing/Receiving.tsx#L285), [purchasing.mjs:70](../apps/api/test/purchasing.mjs#L70) |
| INV-03 | Sesuai | Kartu stok dan opname memakai dokumen, alasan dan persetujuan. Kasir tanpa izin ditolak. | Cocokkan ulang selisih dengan jurnal kehilangan saat pilot. | [inventory.mjs:69](../apps/api/test/inventory.mjs#L69), [mutate.ts:148](../packages/backend/inventory/src/infrastructure/mutate.ts#L148), [screen.tsx:555](../apps/web/src/inventory/screen.tsx#L555) |
| INV-04 | Sesuai | Retur terhubung ke penerimaan dan faktur. Tersedia jalur klaim, kredit, penggantian dan koreksi nilai. | Pertahankan uji batas sisa penerimaan dan keterlacakan selisih. | [purchasing.mjs:119](../apps/api/test/purchasing.mjs#L119), [Settlement.tsx:170](../apps/web/src/purchasing/Settlement.tsx#L170), [execute.ts](../packages/backend/purchasing/src/infrastructure/execute.ts) |
| INV-05 | Sesuai | Penerimaan memakai tanggal terima. HPP dihitung ulang sejak tanggal itu dan sejak stok minus tertutup, lalu diteruskan ke retur dan hasil produksi lewat jurnal koreksi. Tanggal masa depan dan tanggal di periode terkunci ditolak. Stok minus menahan kunci bulan walau pesanannya sudah ditinjau. | Batch dan retur yang tercatat sebelum migrasi tidak memiliki penghubung, sehingga koreksinya tidak diteruskan. Penerimaan barang pengganti selalu memakai tanggal hari ini. | [recost.ts](../packages/backend/inventory/src/domain/recost.ts), [stock.ts](../apps/api/src/accounts/stock.ts), [costs.ts](../packages/backend/accounting/src/infrastructure/costs.ts), [recost.mjs](../apps/api/test/recost.mjs) |
| INV-06 | Sesuai | Toko dan Gudang, rak, bin dan permintaan kekurangan tersedia. Pengujian memakai 5 dan 48 unit. | Pertahankan pengujian data kasir tanpa modal. | [inventory.mjs:32](../apps/api/test/inventory.mjs#L32), [query.ts:80](../packages/backend/inventory/src/infrastructure/query.ts#L80), [sale.ts:147](../apps/mobile/src/sales/sale.ts#L147) |
| INV-07 | Sesuai | Ada pengajuan, pengiriman, penerimaan parsial, sisa perjalanan dan idempotensi. | Ulangi transfer dua arah dengan petugas berbeda. | [inventory.mjs:42](../apps/api/test/inventory.mjs#L42), [stock.ts:102](../packages/backend/inventory/src/domain/stock.ts#L102) |
| INV-08 | Sesuai | Reservasi, pembatalan, persaingan reservasi, minimum dan saran berbasis sumber tersedia. | Pertahankan contoh 100 fisik, 20 reservasi dan 5 rusak. | [inventory.mjs:81](../apps/api/test/inventory.mjs#L81), [query.ts:70](../packages/backend/inventory/src/infrastructure/query.ts#L70) |
| INV-09 | Perlu bukti | Hitung buta, lokasi, kelompok dan selisih saat simpan tersedia. Tes belum membedakan penjualan antara hitung fisik, kirim dan persetujuan. | Jalankan hitung penuh serta parsial saat transaksi berjalan di dua lokasi. | [screen.tsx:509](../apps/web/src/inventory/screen.tsx#L509), [mutate.ts:196](../packages/backend/inventory/src/infrastructure/mutate.ts#L196), [inventory.mjs:69](../apps/api/test/inventory.mjs#L69) |

### Pembelian

| ID | Status | Temuan | Tindak lanjut | Rujukan |
|---|---|---|---|---|
| PUR-01 | Perlu bukti | Alur 60 lalu 40 serta urutan dokumen tersedia. Penyimpanan objek asli belum diuji dalam audit ini. | Unggah faktur dan surat jalan nyata di staging lalu uji kembali otorisasi unduhan. | [purchasing.mjs:75](../apps/api/test/purchasing.mjs#L75), [purchasing.ts:75](../apps/api/src/accounts/purchasing.ts#L75), [Receiving.tsx](../apps/web/src/purchasing/Receiving.tsx) |
| PUR-02 | Sesuai | Perbandingan harga efektif, peringatan kenaikan dan persetujuan nominal terpisah diuji. | Pertahankan kasus batas 10% dan kenaikan 11%. | [queries.ts:91](../packages/backend/purchasing/src/infrastructure/queries.ts#L91), [execute.ts:234](../packages/backend/purchasing/src/infrastructure/execute.ts#L234), [purchasing.mjs:157](../apps/api/test/purchasing.mjs#L157) |
| PUR-03 | Sesuai | Ada uang muka, cicilan, deposit, nota kredit dan alokasi ke beberapa faktur satu pemasok. | Rekonsiliasi saldo pemasok pada tanggal tutup bulan. | [Settlement.tsx:103](../apps/web/src/purchasing/Settlement.tsx#L103), [purchasing.mjs:112](../apps/api/test/purchasing.mjs#L112) |
| PUR-04 | Sesuai | Pasokan masuk diperhitungkan pada saran dan harga pemasok dapat dibandingkan di draf. | Jaga draf tetap tanpa pengiriman otomatis. | [purchase.test.ts:60](../packages/backend/purchasing/src/domain/purchase.test.ts#L60), [Suppliers.tsx:497](../apps/web/src/purchasing/Suppliers.tsx#L497) |
| PUR-05 | Sesuai | Uji dua arah pencocokan dan koreksi saat sebagian stok sudah keluar tersedia. | Pisahkan pengujian perubahan tanggal dari koreksi biaya INV-05. | [purchasing.mjs:90](../apps/api/test/purchasing.mjs#L90), [purchasing.mjs:199](../apps/api/test/purchasing.mjs#L199), [execute.ts:161](../packages/backend/purchasing/src/infrastructure/execute.ts#L161) |

### Pembayaran dan kas

| ID | Status | Temuan | Tindak lanjut | Rujukan |
|---|---|---|---|---|
| PAY-01 | Sesuai | Konfirmasi mengikuti konfigurasi metode. Ada jalur verifikator, transaksi tertunda dan pengiriman ulang. | Pertahankan uji dua QRIS dan satu transfer dengan izin berbeda. | [operations.ts:282](../packages/backend/payment/src/infrastructure/operations.ts#L282), [payments.ts:333](../apps/api/src/accounts/payments.ts#L333), [payments.mjs:145](../apps/api/test/payments.mjs#L145) |
| PAY-02 | Sesuai | Saldo akhir deposit Rp100.000 diuji. Kelebihan non-tunai memiliki alur penyelesaian tersendiri. | Pertahankan tes pengiriman ulang dan persetujuan pemilik deposit. | [payments.mjs:433](../apps/api/test/payments.mjs#L433), [operations.ts:317](../packages/backend/payment/src/infrastructure/operations.ts#L317) |
| PAY-03 | Sesuai | Ada kebijakan, bukti biaya, persetujuan dan setoran laci ke brankas. | Uji ulang limit harian bersama dua shift. | [cash.ts:105](../apps/api/src/accounts/cash.ts#L105), [payments.mjs:445](../apps/api/test/payments.mjs#L445), [Cash.tsx:390](../apps/web/src/cash/Cash.tsx#L390) |
| PAY-04 | Sesuai | Bruto, biaya, sisa dan keterlambatan pencairan tersedia. Ada pemeriksaan nilai belum cair. | Rekonsiliasi dua pencairan dengan akun perantara. | [operations.ts:432](../packages/backend/payment/src/infrastructure/operations.ts#L432), [Bank.tsx:125](../apps/web/src/cash/Bank.tsx#L125), [payments.mjs:278](../apps/api/test/payments.mjs#L278) |
| PAY-05 | Belum lengkap | Impor CSV/XLSX dan pencocokan ada. Izin bank.reconcile dapat diberikan, tetapi API hanya mengizinkan Owner untuk import dan match. Akuntan yang diberi izin masih ditolak. Lihat PRD bagian 2. | Hubungkan izin yang diberikan Owner ke API dan layar. Uji sebelum pemberian, sesudah dan setelah pencabutan. | [permissions.ts:69](../packages/backend/authorization/src/permissions.ts#L69), [payments.ts:325](../apps/api/src/accounts/payments.ts#L325), [payments.ts:333](../apps/api/src/accounts/payments.ts#L333), [statements.ts:17](../apps/api/src/accounts/statements.ts#L17) |
| PAY-06 | Perlu bukti | Rekap lintas shift, perangkat tertinggal, PDF dan Excel berbagi sumber. Kesamaan isi kedua hasil unduhan belum diperiksa per angka. | Baca kembali kedua file dan cocokkan semua metode serta selisih, termasuk POS-14. | [day.ts:45](../packages/backend/cash-management/src/infrastructure/day.ts#L45), [export.ts:6](../packages/backend/cash-management/src/infrastructure/export.ts#L6), [Cash.tsx:307](../apps/web/src/cash/Cash.tsx#L307) |
| PAY-07 | Sesuai | Refund pembayaran digital memerlukan bukti dan pemeriksaan rekening pengganti, membalik alokasi dan menjurnal. | Bedakan pembalikan pembayaran dari retur barang POS-06. | [operations.ts:449](../packages/backend/payment/src/infrastructure/operations.ts#L449), [payments.ts:350](../apps/api/src/accounts/payments.ts#L350), [payments.mjs:278](../apps/api/test/payments.mjs#L278) |
| PAY-08 | Perlu bukti | Pembentukan lokal, masa berlaku 300 detik, versi merchant dan peninjauan kelebihan tersedia. Data tes sintetis. Penerimaan QR merchant asli serta satu QR aktif setelah ganti perangkat belum terbukti. | Uji QR statis milik Owner di perangkat pilot, termasuk offline, batal, ganti QR, kedaluwarsa dan bayar kedua. Catat D-06 secara eksplisit. | [MerchantQr.tsx:30](../apps/mobile/src/sell/MerchantQr.tsx#L30), [MerchantQr.tsx:96](../apps/mobile/src/sell/MerchantQr.tsx#L96), [operations.ts:239](../packages/backend/payment/src/infrastructure/operations.ts#L239), [payments.mjs:353](../apps/api/test/payments.mjs#L353) |

### Pembukuan

| ID | Status | Temuan | Tindak lanjut | Rujukan |
|---|---|---|---|---|
| ACC-01 | Sesuai | Akun detail, keseimbangan dan rincian akun kontrol diperiksa. Stok awal diposting lewat persediaan. | Cocokkan buku pembantu dengan saldo pembukaan pilot. | [commands.ts:122](../packages/backend/accounting/src/infrastructure/commands.ts#L122), [books.mjs:17](../apps/api/test/books.mjs#L17) |
| ACC-02 | Perlu bukti | Ada jurnal berpasangan, referensi sumber dan pembalik. Cakupan seluruh pemetaan belum disahkan akuntan. Jalur selisih akhir shift belum lengkap. | Cocokkan tabel pemetaan transaksi dan jurnal, terutama C, retur dan biaya sementara. | [events.ts:23](../packages/backend/accounting/src/infrastructure/events.ts#L23), [stock.ts:16](../packages/backend/accounting/src/infrastructure/stock.ts#L16), [books.mjs:66](../apps/api/test/books.mjs#L66) |
| ACC-03 | Sesuai | Jurnal kas, bank, transfer serta pemisahan bruto, biaya dan neto tersedia. Uji perantara QRIS ada. | Pertahankan kasus Rp100.000, Rp99.300 dan Rp700. | [books.test.ts:17](../packages/backend/accounting/src/domain/books.test.ts#L17), [operations.ts:445](../packages/backend/payment/src/infrastructure/operations.ts#L445), [Controls.tsx:83](../apps/web/src/books/Controls.tsx#L83) |
| ACC-04 | Sesuai | Saldo per tanggal menggunakan koleksi serta pembayaran pemasok. Ada filter pihak, jatuh tempo dan pemeriksaan akun kontrol. | Cocokkan lagi umur piutang setelah cicilan dan retur lintas bulan. | [reports.ts:55](../packages/backend/accounting/src/infrastructure/reports.ts#L55), [Books.tsx:664](../apps/web/src/books/Books.tsx#L664), [payments.mjs:86](../apps/api/test/payments.mjs#L86) |
| ACC-05 | Sesuai | Jurnal penyesuaian, pembalikan dan penyusutan bulanan diuji sampai nilai buku nol. | Pertahankan pengulangan jadwal satu periode. | [books.mjs:66](../apps/api/test/books.mjs#L66), [books.mjs:102](../apps/api/test/books.mjs#L102), [commands.ts:231](../packages/backend/accounting/src/infrastructure/commands.ts#L231) |
| ACC-06 | Sesuai | Laporan utama, saldo, jurnal, aset, perubahan ekuitas dan catatan tersedia. Neraca dan kas diuji. | Validasi format dan angka dengan akuntan sebelum pilot. | [Books.tsx:296](../apps/web/src/books/Books.tsx#L296), [export.ts:46](../packages/backend/accounting/src/infrastructure/export.ts#L46), [books.mjs:103](../apps/api/test/books.mjs#L103) |
| ACC-07 | Sesuai | Reproduksi C dan E diperbaiki di v0.2. Selisih kas wajib disetujui dan dijurnal ke 6230 sebelum bulan dikunci. Perangkat dengan sinkron terakhir sebelum akhir periode menahan kunci. | Ulangi skenario C dengan perangkat pilot. | [reports.ts](../packages/backend/accounting/src/infrastructure/reports.ts), [events.ts](../packages/backend/sales/src/infrastructure/events.ts), [closing.mjs](../apps/api/test/closing.mjs) |
| ACC-08 | Belum lengkap | HPP penjualan dan retur di beranda, laporan dan pembukuan kini memakai mutasi serta nilai retur yang sama, termasuk racikan. Koreksi harga faktur atas barang yang sudah terjual masuk HPP buku besar, tetapi tidak masuk margin produk. | Tampilkan koreksi harga faktur sebagai baris tersendiri agar HPP laporan sama dengan buku besar. | [state.ts](../packages/backend/sales/src/infrastructure/state.ts), [reports.ts](../packages/backend/accounting/src/infrastructure/reports.ts), [read.ts](../packages/backend/reporting/src/infrastructure/read.ts), [kitchen.mjs](../apps/api/test/kitchen.mjs) |
| ACC-09 | Sesuai | Kedua mode menggunakan hasil yang sama. Perubahan tampilan tidak mengubah peran pengguna. | Pertahankan tes peran dan kesamaan laba, kas serta piutang. | [Books.tsx:157](../apps/web/src/books/Books.tsx#L157), [Books.tsx:228](../apps/web/src/books/Books.tsx#L228) |
| ACC-10 | Sesuai | Aturan berversi dan pemeriksaan akun detail aktif tersedia. Pengulangan mengecek jurnal asal. | Pertahankan replay setelah perubahan pemetaan. | [posting.ts:13](../packages/backend/accounting/src/infrastructure/posting.ts#L13), [events.ts:23](../packages/backend/accounting/src/infrastructure/events.ts#L23), [books.mjs:41](../apps/api/test/books.mjs#L41) |
| ACC-11 | Sesuai | Draft, pengajuan, penolakan dan posting setelah keputusan serta pembalikan memiliki tes. | Uji ulang dua persetujuan bersamaan. | [commands.ts:161](../packages/backend/accounting/src/infrastructure/commands.ts#L161), [books.mjs:61](../apps/api/test/books.mjs#L61) |
| ACC-12 | Sesuai | Jadwal berulang, tutup sementara, penguncian dan penahanan struk didukung. Kekurangan prasyarat penguncian dicatat di ACC-07. | Verifikasi lintas tahun dan replay struk tertahan di pilot. | [books.mjs:96](../apps/api/test/books.mjs#L96), [sales.ts:421](../apps/api/src/accounts/sales.ts#L421), [billing.mjs:82](../apps/api/test/billing.mjs#L82) |
| ACC-13 | Perlu bukti | Periode pembanding, referensi HPP dan ekspor tersedia. Tes file memeriksa penanda format, belum memeriksa semua angka dan tautan. | Baca kembali PDF serta XLSX dan cocokkan jurnal, aset dan HPP ke layar. | [reports.ts:76](../packages/backend/accounting/src/infrastructure/reports.ts#L76), [export.ts:63](../packages/backend/accounting/src/infrastructure/export.ts#L63), [books.mjs:115](../apps/api/test/books.mjs#L115) |

### Laporan

| ID | Status | Temuan | Tindak lanjut | Rujukan |
|---|---|---|---|---|
| REP-01 | Perlu bukti | Agregasi berbasis order dan drill-down tersedia. Belum ada bukti alur nyata satu pesanan, dua tagihan, tiga pembayaran dari HP. | Uji setelah pembayaran campuran F&B tersedia. | [read.ts:7](../packages/backend/reporting/src/infrastructure/read.ts#L7), [reports.mjs:43](../apps/api/test/reports.mjs#L43), [Reports.tsx:125](../apps/web/src/reports/Reports.tsx#L125) |
| REP-02 | Sesuai | Margin gabungan 36,53% diuji. Hasil laporan disimpan dengan versi dan dapat dibuka lagi. | Pertahankan arsip ketika versi KPI berubah. | [metrics.test.ts:19](../packages/backend/reporting/src/domain/metrics.test.ts#L19), [service.ts:386](../packages/backend/reporting/src/infrastructure/service.ts#L386), [reports.mjs:48](../apps/api/test/reports.mjs#L48) |
| REP-03 | Perlu bukti | Otorisasi saat membuka hasil dan tiga format tersedia. Belum ada pembuktian lengkap cabut izin pada filter lama dan pembacaan nilai PDF/XLSX. | Cabut izin sesudah penyimpanan, buka filter dan hasil lama, lalu bandingkan tiga file. | [service.ts:74](../packages/backend/reporting/src/infrastructure/service.ts#L74), [reports.mjs:60](../apps/api/test/reports.mjs#L60), [Reports.tsx:258](../apps/web/src/reports/Reports.tsx#L258) |
| REP-04 | Sesuai | Reproduksi F diperbaiki di v0.2. Laporan dan antrean memakai ID konflik yang sama. | Pertahankan uji konflik yang sudah ditinjau. | [read.ts](../packages/backend/reporting/src/infrastructure/read.ts), [closing.mjs](../apps/api/test/closing.mjs) |
| REP-05 | Sesuai | Ambang, umur histori, lokasi, SKU dan modal tertahan tersedia. Produk baru dibedakan. | Uji lagi saat barang bergerak hanya di salah satu lokasi. | [read.ts:42](../packages/backend/reporting/src/infrastructure/read.ts#L42), [reports.mjs:14](../apps/api/test/reports.mjs#L14), [reports.mjs:41](../apps/api/test/reports.mjs#L41) |

### Lintas modul

| ID | Status | Temuan | Tindak lanjut | Rujukan |
|---|---|---|---|---|
| NFR-01 | Belum lengkap | Penjualan offline, antrean dan keranjang parkir tersimpan di SQLite. Keranjang aktif hanya ada di memori dan baru diparkir saat sesi terkunci, sehingga hilang bila aplikasi mati mendadak. | Simpan keranjang aktif setiap berubah, lalu uji matikan proses di tengah transaksi. | [register.ts:65](../apps/mobile/src/sales/register.ts#L65), [db.ts:271](../apps/mobile/src/sales/db.ts#L271) |
| NFR-02 | Sesuai | Kirim ulang tidak menggandakan data. Reproduksi G dan H diperbaiki di v0.2. Penjualan terlambat dibukukan dan ditandai, event tertolak menyimpan bukti, dan antrean tetap berjalan. | Ulangi dengan antrean besar di perangkat pilot. | [sales.ts](../apps/api/src/accounts/sales.ts), [events.ts](../packages/backend/sales/src/infrastructure/events.ts), [closing.mjs](../apps/api/test/closing.mjs) |
| NFR-03 | Perlu bukti | Angka p95 berasal dari emulator Android 16 dan tidak mencakup render layar. | Ukur 100 transaksi pada Android 8 RAM 2 GB termasuk respons layar. | [benchmark.ts:7](../apps/mobile/src/sales/benchmark.ts#L7) |
| NFR-04 | Perlu bukti | PIN, pencabutan akses, ekspor dan anonimisasi diuji. Latihan pemulihan database lokal tercatat di TDD 18. Jadwal cadangan, objek bukti dan enkripsi lingkungan tujuan belum terbukti. | Jalankan cadangan terjadwal dan pemulihan penuh di staging, termasuk berkas bukti. | [backup.sh](../infrastructure/scripts/backup.sh), [restore-drill.sh](../infrastructure/scripts/restore-drill.sh), [activity.ts:22](../apps/api/src/accounts/activity.ts#L22) |
| NFR-05 | Sesuai | Penjualan dan nominal retur memakai desimal. Retur bertahap dihitung kumulatif, sehingga nominal, layanan dan pajak kembali persis seperti struk asal. Laporan memakai pembagian yang sama dengan jurnal. | Retur sebelum migrasi memakai pembulatan lama. Biaya bahan F&B masih dihitung dengan bilangan pecahan JavaScript lalu dibulatkan ke enam desimal. | [refund.ts](../packages/business-logic/src/refund.ts), [refunds.ts](../packages/backend/sales/src/infrastructure/refunds.ts), [rounding.mjs](../apps/api/test/rounding.mjs) |
| NFR-06 | Belum lengkap | Laci hanya terbuka lewat tombol tes, tidak saat pembayaran tunai. Layar meja di Android dan sejumlah layar web, seperti Pembukuan, Pembelian, Rekonsiliasi bank dan Langganan, hanya berbahasa Indonesia. Belum ada uji printer, laci atau scanner fisik. | Buka laci setelah tunai tersimpan, terjemahkan layar tersisa dan jalankan uji perangkat pilot. | [Printer.tsx:110](../apps/mobile/src/shell/Printer.tsx#L110), [thermal.ts:37](../apps/mobile/src/thermal.ts#L37), [Kitchen.tsx](../apps/mobile/src/sell/Kitchen.tsx), [Books.tsx](../apps/web/src/books/Books.tsx), [Purchases.tsx](../apps/web/src/purchasing/Purchases.tsx) |
| NFR-07 | Sesuai | Pelaku, perangkat, alasan serta harga lama dan baru tercatat. Kegagalan audit membatalkan perubahan. Edit dan hapus ditolak. | Perluas log terpusat ke void, izin dan pengaturan sesuai domain 11. | [20261222163000-pilot.ts:18](../packages/backend/audit/src/migrations/20261222163000-pilot.ts#L18), [catalog.mjs:77](../apps/api/test/catalog.mjs#L77) |
| NFR-08 | Sesuai | Refund keenam memicu satu peringatan. Filter, tinjauan ganda dan isolasi usaha diuji. | Pertahankan uji ambang. | [20261222163000-pilot.ts:28](../packages/backend/audit/src/migrations/20261222163000-pilot.ts#L28), [sales-b.mjs:191](../apps/api/test/sales-b.mjs#L191) |
| NFR-09 | Perlu bukti | Status, jumlah tertunda, tutup shift offline dan batas 24 jam tersedia. Restart ponsel membuat PIN offline tidak berlaku sampai online kembali, sesuai TDD 06. | Uji 24 jam penuh di perangkat. Pastikan pemilik menerima batas restart ponsel. | [OfflineLock.tsx](../apps/mobile/src/device/OfflineLock.tsx), [TerminalModule.kt:89](../apps/mobile/modules/terminal/android/src/main/java/id/posumkm/terminal/TerminalModule.kt#L89) |
| NFR-10 | Belum lengkap | Sinkron manual, konflik isi, struk periode terkunci dan bukti event tertolak tersedia. Tombol Cadangkan dan Pulihkan masih nonaktif. | Bangun cadangan lokal terenkripsi beserta pemulihannya. | [SyncCenter.tsx:107](../apps/mobile/src/more/SyncCenter.tsx#L107) |
| NFR-11 | Sesuai | Waktu laporan terakhir, status terputus setelah 15 menit dan label data sementara tampil. | Uji dengan perangkat asli yang diputus setelah melapor. | [review.ts:22](../packages/backend/sales/src/infrastructure/review.ts#L22), [Devices.tsx](../apps/web/src/devices/Devices.tsx), [read.ts:46](../packages/backend/reporting/src/infrastructure/read.ts#L46), [review.mjs:21](../apps/api/test/review.mjs#L21) |

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 22 Desember 2026 | Catat hasil audit 88 kebutuhan PRD, reproduksi masalah dan urutan perbaikan. |
| 0.2 | 22 Desember 2026 | Perbarui status ACC-07, NFR-02, NFR-10 dan REP-04 setelah perbaikan shift, sinkronisasi dan kunci bulan. |
| 0.3 | 23 Desember 2026 | Perbarui status POS-01 setelah perbaikan kas seharusnya dan rekap tutup shift. |
| 0.4 | 23 Desember 2026 | Perbarui status POS-06 dan temuan ACC-08 setelah perbaikan retur racikan dan paket. |
| 0.5 | 23 Desember 2026 | Perbarui status INV-05 setelah perbaikan penerimaan mundur dan koreksi HPP. |
| 0.6 | 23 Desember 2026 | Perbarui status POS-03 dan NFR-05 setelah perbaikan pembulatan jual dan retur. |
| 0.7 | 24 Desember 2026 | Samakan acuan dengan PRD v0.19 dan catat bukti jual pecahan pada CAT-02 dan POS-02. |
| 0.8 | 24 Desember 2026 | Perbarui status SaaS-01 setelah jenis usaha dapat diganti dan F&B disembunyikan untuk retail. |
| 0.9 | 24 Desember 2026 | Jelaskan bahwa konsol platform berada di luar audit pilot. |
