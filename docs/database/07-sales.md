# 07 — Penjualan dan POS

Draft v0.17 · 30 Desember 2026

Acuan produk ada di [PRD](../prd.md#kasir-dan-retail). Ikuti [konvensi database](conventions.md), [izin per membership](02-auth.md) dan [sinkronisasi offline](../sinkronisasi-offline.md).

## Target shift pemilik

Untuk [HP-07](../prd.md#dashboard-usaha-di-android), bedakan shift otomatis per terminal dan tanggal bisnis dari shift staf. Buka tepat sekali bersama penjualan pertama termasuk saat pengiriman ulang. Simpan sumber kas awal dan status hitungan. Penutupan otomatis tanpa hitungan menyimpan kas fisik kosong, tidak membentuk selisih dari angka nol. Izinkan pemilik sendiri mencatat penyelesaian dengan jejak audit sebelum ACC-07. Saat staf pertama masuk, pertahankan identitas dan transaksi shift lama, tutup shift otomatis sebelum membuka shift staf.

## Implementasi awal

Cakupan PR A [penjualan inti](../superpowers/specs/2026-12-18-sales-core-design.md): POS-01 tanpa serah terima, POS-02, POS-03 dan POS-04 tunai.

- Tabel `sales.settings` (kode outlet, pajak, biaya layanan, pajak termasuk harga, diskon maksimal kasir), `sales.register_codes`, `sales.shifts`, `sales.orders` dan `sales.order_items`. Pesanan dan baris tidak dapat diubah aplikasi. Satu shift terbuka per terminal. Tanggal bisnis = tanggal Asia/Jakarta saat shift dibuka.
- Penjualan diterima lewat event `sales.order.completed` di [sinkronisasi](../technical/10-offline-sync.md#implementasi-awal). Server menghitung ulang keranjang dengan `calculateCart` dari `@pos/business-logic`: harga × jumlah, diskon baris, diskon transaksi proporsional, biaya layanan dari dasar tanpa pajak, lalu pajak. Bila harga termasuk pajak, dasar = net × 100 / (100 + tarif). Sisa pembulatan jatuh ke baris terakhir yang bernilai; diskon tidak melebihi nilai barisnya. Bila harga termasuk pajak tanpa layanan, total baris sama dengan harga bersihnya. Perbedaan total struk, harga kotor atau diskon baris ditolak. Pembagian sisa antarbaris boleh berbeda karena versi aplikasi; server menyimpan hasil hitungannya sendiri.
- Penjualan tetap diposting dengan tanda `price_review` bila harga atau faktor satuan berbeda dari harga server pada tanggal bisnis, diskon melebihi batas outlet untuk kasir tanpa `products.update`, atau tarif pajak dan layanan dari perangkat berbeda dari pengaturan outlet. Tanda `stock_short` dipakai bila stok Toko kurang saat event tiba (stok boleh minus). Perangkat memblokir pembayaran saat stok kurang selama server dapat dihubungi.
- Nomor struk `<kode outlet>-<kode terminal>-<YYMMDD>-<urutan>` unik per tenant. Urutan disimpan di perangkat dan tidak pernah lebih kecil dari urutan terakhir server. Kode bawaan memakai huruf O atau K dan enam karakter terakhir ID.
- Tutup shift menyimpan hitungan per pecahan, total fisik dan kas seharusnya dari [laci](09-payments.md#implementasi-awal). Kasir melihat kas seharusnya setelah menyimpan hitungan. Bila kasir menghitung ulang dengan hasil berbeda, hitungan pertama ditulis di awal `close_reason`. `GET /v1/identity/cashier/shifts/:id` memberi mutasi laci, pembayaran nontunai, piutang, void dan refund per ID transaksi untuk shift terminal itu.
- Dashboard **Penjualan** menampilkan shift dan transaksi per outlet dan tanggal serta mengubah pengaturan kasir. Akses: pemilik atau `products.update`.
- **PR B** ([rancangan](../superpowers/specs/2026-12-18-sales-core-pr-b-design.md)). Persetujuan sekali pakai lewat kode dan PIN supervisor di perangkat kasir (`POST /v1/identity/cashier/approve`), berlaku 10 menit, penyetuju bukan pengaju kecuali pemilik. Izin: `sales.void.approve`, `sales.refund.approve`, `sales.price.approve` untuk ubah harga dan selisih serah terima. Tabel `sales.approvals`.
- **Void** keranjang belum dibayar lewat event `sales.cart.voided` dengan alasan dan persetujuan, disimpan di `sales.voids` tanpa stok atau jurnal.
- **Refund** tunai wajib online (`POST /v1/identity/cashier/refund`) dari shift terbuka terminal itu. Kumulatif per baris tidak melebihi yang terjual; nominal, layanan dan pajak dihitung dari selisih kumulatif sehingga refund terakhir menghabiskan sisanya. Bagian tiap refund disimpan di `sales.refund_items`. Tampilan `sales.refund_lines` dipakai laporan dan memakai pembulatan lama untuk refund sebelum kolom ini ada. Kondisi tiap baris menentukan stok ([POS-06](../prd.md#kasir-dan-retail)): `resellable` kembali ke Toko, `damaged` masuk stok rusak dan `consumed` tidak mengubah stok maupun HPP. Retur [racikan dan paket](08-fnb.md#retur-racikan-dan-paket) mengikuti bahan yang dipakai saat penjualan. HPP yang dibalik disimpan di `sales.refund_items.cost` dan dipakai semua laporan; baris sebelum kolom ini ada bernilai null dan dihitung dari mutasi jual. Tabel `sales.refunds` dan `sales.refund_items`. Struk dicari lewat `GET /v1/identity/cashier/receipts/:nomor`.
- **Ubah harga** per baris membawa `override.approval`; harga yang sama dengan persetujuan tidak ditandai `price_review`.
- **Parkir** keranjang di perangkat dengan nomor antrean dan nama, bertahan setelah aplikasi dimulai ulang, tidak menahan stok.
- **Serah terima** lewat event `shift.handover`; selisih kas di atas `tolerance` outlet memerlukan persetujuan minimal sebesar selisih. Shift berlanjut dengan kasir pengganti (`sales.shifts.cashier`). Tutup shift dan serah terima boleh membawa alasan selisih opsional (maks 250 karakter) yang disimpan di `sales.shifts.close_reason` dan `sales.handovers.reason`; alasan tutup shift tampil di daftar shift dashboard, sedangkan alasan serah terima baru tersimpan dan belum ditampilkan. Payload event memakai skema ketat, jadi rilis API yang menerima `reason` harus lebih dulu daripada aplikasi kasir yang mengirimnya; batch push yang memuat kolom tak dikenal ditolak seluruhnya. **Tutup paksa** dari dashboard oleh pemilik atau pemegang `sales.void.approve` dengan alasan; laporan shift dicetak dari browser.
- **Penjualan offline** dicatat atas nama kasir di payload walau dikirim sesi kasir lain, bila kasir itu aktif di outlet dengan `sales.create`. Kasir yang sudah dinonaktifkan saat event tiba tetap dicatat dengan tanda `cashier_review` karena uang sudah diterima; ID yang bukan anggota usaha ditolak.
- **Transaksi terlambat** (NFR-02): `sales.order.completed` dan `cash.moved` dari shift yang sudah ditutup tetap dibukukan pada tanggal shift. Penjualannya ditandai `shift_closed` untuk ditinjau dan `sales.shifts.expected` dihitung ulang. Shift yang ditutup paksa tanpa hitungan menerima satu `shift.closed` dari perangkat; alasan, pelaku dan waktu tutup paksa dipertahankan.
- **Selisih kas** (ACC-07) disetujui lewat `POST /v1/sales/shifts/:id/settle` oleh pemilik atau pemegang `sales.void.approve` yang tidak bertugas di shift itu. Shift yang ditutup paksa tanpa hitungan wajib menyertakan kas fisik. Setiap persetujuan menambah satu baris `sales.shift_settlements` yang tidak dapat diubah, sebesar sisa selisih saat itu, dan satu [jurnal selisih kas](10-accounting.md#implementasi-awal). Transaksi terlambat dapat memunculkan sisa baru yang perlu disetujui lagi.
- **Tinjau.** Penjualan bertanda dan bukti konflik yang belum ditinjau tampil di dashboard (`GET /v1/sales/:outlet/review`). Pemilik atau pemegang `sales.void.approve` menandai selesai dengan catatan di `sales.reviews`; tanda pesanan tidak diubah.
- **Ringkasan dan detail dashboard.** `GET /v1/sales/:outlet?date=` menyertakan `summary`: pendapatan bersih tanpa layanan dan pajak serta HPP (dari `inventory.valued_movements` jual baris itu termasuk bahan racikan dan [koreksi HPP](05-inventory.md#koreksi-hpp), dikurangi `sales.refund_costs`), hanya untuk pemilik atau pemegang `reports.profit`, dan lima produk terlaris. `GET /v1/sales/:outlet/orders/:id` mengembalikan baris, jumlah yang sudah direfund, pembayaran dan refund. Status perangkat menyertakan versi aplikasi terakhir.
- **Struk** teks dibagikan lewat share sheet Android dan dapat dibagikan ulang dengan nomor sama.
- Belum tercakup: cetak thermal Bluetooth/USB (menunggu printer uji), item insidental dan promo (modul 3), diskon transaksi di layar kasir, PIN untuk pemilik di perangkat.

## Terminal dan keranjang

Owner memilih mode retail, F&B atau hybrid per outlet dan terminal. Semua mode mendukung barcode, pencarian, katalog bergambar, checkout cepat, parkir transaksi, tagihan terbuka, pemisahan tagihan serta permintaan barang dari Gudang. F&B dan hybrid juga mendukung meja, modifier dan tiket dapur.

- Simpan beberapa keranjang aktif dan pulihkan setelah aplikasi dimulai ulang. Cari keranjang terparkir lewat nomor antrean atau nama pelanggan. Duplikasi pesanan membuat keranjang baru dengan harga terkini tanpa menyalin pembayaran.
- Pilih pelanggan, varian, satuan, jumlah desimal untuk barang timbang, modifier serta catatan per baris atau pesanan. Item insidental memerlukan izin khusus. Usulan implementasi memakai varian jasa khusus tanpa stok dan menyimpan uraian aktual agar setiap baris tetap memiliki referensi varian.
- Tampilkan saldo Toko dan Gudang secara terpisah. Jika stok Toko kurang, ajukan permintaan dari keranjang sesuai [alur inventori](05-inventory.md). Parkir biasa tidak menahan stok. Pesanan terkonfirmasi dapat membuat reservasi. Tagihan terbuka F&B mereservasi bahan.

## Tiga status independen

| Dimensi | Nilai | Contoh |
|---|---|---|
| Pesanan | draft, held, confirmed, completed, voided | Pesanan terparkir dapat dilanjutkan. Void hanya sebelum pembayaran. |
| Pembayaran | unpaid, partially_paid, paid, partially_refunded, refunded | Pesanan tempo dapat selesai dengan piutang tersisa. |
| Pemenuhan | pending, processing, partially_fulfilled, fulfilled, cancelled | Pembayaran lunas dapat mendahului penyerahan barang. |

Catat pembayaran sebelum penyerahan sebagai uang muka. Setiap penyerahan memuat baris, jumlah dan lokasi sumber. Lepas reservasi dan konsumsi stok untuk jumlah yang diserahkan sekali saja. Untuk racikan, ikuti FNB-04. Jika pesanan dibatalkan, lepaskan reservasi tersisa dan catat bahan yang sudah tidak dapat digunakan sebagai limbah. Pembayaran di muka yang dibatalkan diselesaikan melalui refund.

Contoh pelanggan melunasi 10 unit saat 5 masih di Gudang. Penyerahan pertama 5 unit menyisakan 5 dalam proses. Penerimaan kiriman internal tidak menyelesaikan penjualan. Setelah penyerahan kedua, total barang keluar ke pelanggan 10 unit dan pembayaran tetap satu kali.

## Harga dan tagihan

Gunakan [harga katalog](04-catalog.md) sesuai satuan, daftar harga dan ambang kuantitas. Tambahkan modifier, terapkan diskon item lalu diskon transaksi, hitung biaya layanan, pajak sesuai konfigurasi dan pembulatan akhir. Simpan alokasi per baris untuk retur. Perubahan harga manual memerlukan persetujuan dan alasan.

Dukung diskon nominal atau persen, beli X gratis Y, paket, harga pelanggan, promo terjadwal dan voucher. Owner menentukan promo yang dapat digabung. Simpan aturan dan hasil yang berlaku saat transaksi.

- **Split bill** membagi pesanan ke beberapa tagihan. Total alokasi item dan nominal harus sama dengan pesanan asal.
- **Split payment** menggabungkan beberapa metode pada satu tagihan. MVP mencakup tunai, [QRIS merchant](../qris-merchant.md) terkonfirmasi, transfer, EDC dan dompet digital. QRIS dengan konfirmasi otomatis lewat webhook berada di luar MVP.
- **Kasbon** memerlukan pelanggan, termin dan jatuh tempo. Periksa sisa limit dan minta persetujuan bila terlampaui. Dukung cicilan, pembayaran beberapa tagihan pelanggan yang sama, riwayat, umur piutang dan pengingat. Pelunasan tidak menambah penjualan. Perubahan limit wajib online.

## Barang timbang dan nominal

[POS-02](../prd.md#kasir-dan-retail) mengizinkan jumlah pecahan pada satuan yang ditandai di [Katalog](04-catalog.md#satuan-harga-dan-impor). Jumlah disimpan sampai enam desimal. Isian nominal dibagi harga satuan pada ambang grosir yang berlaku, misalnya Rp10.000 dibagi Rp15.000 menjadi 0,666667 kg, sehingga total barisnya kembali tepat Rp10.000 untuk harga sampai sekitar Rp1.000.000 per satuan. Layar kasir menampilkan tiga desimal, sedangkan struk mencetak jumlah lengkap.

Server tidak menolak penjualan pecahan pada satuan utuh, karena transaksi yang sudah dibayar tidak boleh hilang. Pembatasan ada di aplikasi kasir.

## Insentif pelanggan langsung

Fitur MVP nonaktif secara default. Setelah Owner mengaktifkannya, kasir berizin dapat memilih pemberian langsung saat transaksi. Tidak ada saldo insentif atau pencairan belakangan. Owner boleh menetapkan batas nominal, persentase dan persetujuan supervisor secara terpisah. Jika keduanya kosong, tidak ada plafon internal tersebut.

1. Catat penerima, alasan, nominal, metode, transaksi asal, kasir dan bukti pengeluaran. Jika pembeli mewakili organisasi, verifikasi dan simpan bukti persetujuan organisasi sebelum pemberian. Tanpa persetujuan, tolak insentif dan izinkan penjualan biasa.
2. Pertahankan nilai pembayaran aktual pada struk. Terbitkan bukti insentif tersendiri yang tertaut ke transaksi. Diskon yang langsung mengurangi tagihan tetap masuk perhitungan harga.
3. Catat pemberian yang berhasil satu kali pada kas atau bank yang tepat. Simpan audit persetujuan dan tampilkan laporan per penerima, kasir, periode serta dampak pada margin. Jika dibatalkan sebelum pemberian, jangan buat kas keluar. Setelah pemberian, koreksi hanya melalui dokumen pembalik.
4. Contoh transfer Rp1.000.000 dan insentif tunai resmi Rp50.000 menghasilkan bank masuk Rp1.000.000, laci keluar Rp50.000 dan perubahan dana bersih Rp950.000. Hindari pengurangan ganda pada laporan shift.

## Retur dan penukaran

Void, retur dan refund memerlukan alasan serta PIN Owner atau supervisor berizin. Tautkan ke transaksi asal dan jaga histori. Dukung sebagian atau penuh, batasi kuantitas dan nilai kumulatif, gunakan metode pembayaran asal secara default. Refund wajib online. Barang layak jual kembali dengan HPP asli, barang rusak terpisah dari stok tersedia dan makanan yang dikonsumsi tidak kembali ke stok.

Penukaran menghubungkan retur dengan penjualan baru. Untuk barang lama Rp100.000 dan pengganti Rp125.000, pelanggan membayar selisih Rp25.000.

## Shift, struk dan offline

- Catat kas awal, pergerakan kas beralasan dan serah terima antarpetugas. Kasir memasukkan kas fisik per pecahan sebelum melihat saldo harapan. Selisih di atas toleransi memerlukan persetujuan supervisor. Owner atau Admin berizin dapat menutup paksa dengan alasan. Sediakan laporan PDF.
- Simpan salinan data struk termasuk logo dan footer. Nomor struk memuat outlet, terminal, tanggal bisnis dan urutan lokal yang tidak boleh digunakan ulang. Gunakan UUID v7 untuk identitas internal. Dukung printer 58/80 mm Bluetooth atau USB, struk digital, WhatsApp dan cetak ulang.
- Selama otorisasi offline 24 jam, dukung transaksi tunai, pemindaian, diskon tersinkron, parkir dan cetak. Antrekan permintaan gudang. Transfer manual dan QRIS merchant mengikuti [verifikasi per metode](09-payments.md#metode-akun-dan-verifikasi). Kasbon offline dicatat tanpa pemeriksaan limit dan ditinjau setelah sinkron ([POS-11](../prd.md#kasir-dan-retail)). Verifikasi QR struk dan struk hadiah tanpa harga masih perlu dirinci.

## Rancangan tabel

| Kelompok | Tabel | Relasi atau kontrol |
|---|---|---|
| Shift | `shifts`, `shift_cash_counts`, `shift_handovers` | Terminal, petugas, pecahan dan serah terima |
| Pesanan | `sales_orders`, `sales_order_items` | Pelanggan opsional, shift, varian, satuan, jumlah, nilai saat transaksi |
| Rincian | `sales_order_item_modifiers`, `sales_order_item_discounts` | Modifier dan potongan per baris |
| Tagihan | `sales_bills`, `sales_bill_items` | Alokasi baris pesanan ke tagihan |
| Penyerahan | `sales_fulfillments`, `sales_fulfillment_items` | Jumlah terpenuhi per baris, lokasi dan mutasi |
| Biaya | `sales_discounts`, `sales_taxes`, `sales_service_charges` | Dasar hitung dan hasil aktual |
| Pembayaran | `sales_payment_allocations` | Hubungan pembayaran domain 09 dan tagihan |
| Retur | `sales_returns`, `sales_return_items` | Baris asal, jumlah dan kondisi |
| Refund | `sales_refunds`, `sales_refund_items` | Pembayaran asal, alasan dan nominal |
| Penukaran | `sales_exchanges` | Retur dan pesanan pengganti |
| Promo | `promotions`, `promotion_rules`, `promotion_redemptions` | Aturan penggabungan dan pemakaian |
| Struk | `sales_receipts`, `receipt_templates` | Nomor unik dan salinan saat terbit |
| Persetujuan | `sales_approvals` | Tindakan, referensi, pengaju, penyetuju, waktu dan keputusan |
| Insentif | `sales_incentives` | Transaksi, penerima, alasan, persetujuan, bukti dan referensi kas keluar unik |

[Domain 09](09-payments.md) mengelola pembayaran dan pergerakan kas. Domain 10 merinci jurnal termasuk uang muka, pemenuhan sebagian dan klasifikasi insentif.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Catat alur POS, penyerahan, pembayaran, insentif langsung, koreksi dan shift. |
| 0.2 | 17 Desember 2026 | Hubungkan konfirmasi pembayaran dan alokasi ke domain 09. |
| 0.3 | 18 Desember 2026 | Catat implementasi awal shift, penjualan tunai, nomor struk, tanda tinjau dan pengaturan kasir. |
| 0.4 | 18 Desember 2026 | Catat persetujuan supervisor, void, refund, ubah harga, parkir, serah terima, tutup paksa dan struk bagikan. |
| 0.5 | 18 Desember 2026 | Catat atribusi kasir penjualan offline. |
| 0.6 | 18 Desember 2026 | Catat antrean tinjau dan persetujuan stok. |
| 0.7 | 19 Desember 2026 | Catat ringkasan laba dan produk terlaris, detail transaksi dashboard dan versi aplikasi perangkat. |
| 0.8 | 19 Desember 2026 | Catat alasan selisih tutup shift dan serah terima. |
| 0.9 | 19 Desember 2026 | Selaraskan kasbon offline dengan POS-11 di PRD v0.18. |
| 0.10 | 21 Desember 2026 | Selaraskan pembayaran campuran dan offline dengan PAY-08. |
| 0.11 | 22 Desember 2026 | Catat transaksi yang tiba setelah shift ditutup dan persetujuan selisih kas. |
| 0.12 | 23 Desember 2026 | Catat rekap shift untuk kasir dan jejak hitung ulang. |
| 0.13 | 23 Desember 2026 | Catat kondisi retur, pengembalian bahan racikan dan HPP retur per baris. |
| 0.14 | 23 Desember 2026 | Baca HPP penjualan dan retur termasuk koreksinya. |
| 0.15 | 23 Desember 2026 | Catat pembagian sisa pembulatan pada penjualan dan retur. |
| 0.16 | 24 Desember 2026 | Catat presisi jumlah pecahan dan jual per nominal. |
| 0.17 | 30 Desember 2026 | Rancang shift otomatis dan penyelesaian hitungan pemilik. |
