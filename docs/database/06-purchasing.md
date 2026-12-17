# 06 — Pembelian dan supplier

Draft v0.1 · 17 Desember 2026

MVP mendukung pembelian langsung tanpa PO, penerimaan dan pembayaran bertahap, retur serta saran pemesanan. Purchase Order (PO) masuk fase 2. Acuan pengujian ada di [PRD](../prd.md#pembelian-gudang-dan-hpp).

## Pembelian langsung

Pilih supplier, varian, satuan, jumlah dan harga. Masukkan diskon, bonus dan biaya tambahan. Pilih tujuan Toko atau Gudang, lampirkan faktur serta surat jalan, kemudian konfirmasi pembayaran tunai atau tempo. Jika barang dan faktur datang bersamaan, satu konfirmasi menghasilkan dokumen penerimaan dan faktur yang saling terhubung. Cek [izin pengguna](02-auth.md#pembelian-dan-supplier) sebelum mencatat pembayaran.

| Kejadian | Dampak dan batas pencatatan |
|---|---|
| Barang tiba lebih dahulu | Tambahkan kuantitas yang diterima ke lokasi tujuan dengan biaya sementara. Catat nilai barang diterima belum ditagih. Saat faktur masuk, cocokkan nilai, selesaikan akun penampung dan catat selisih tanpa menambah kuantitas lagi. |
| Faktur tiba lebih dahulu | Simpan faktur beserta jumlah yang belum diterima. Stok fisik bertambah hanya saat penerimaan. Pembayaran sebelum penerimaan tetap dapat ditelusuri. |
| Penerimaan parsial | Catat petugas, waktu aktual, lokasi, jumlah diterima baik, rusak dan ditolak per baris. Pisahkan barang rusak yang diterima dari stok tersedia. Barang ditolak tidak masuk stok. |
| Faktur cocok sebagian | Alokasikan kuantitas per baris faktur dan penerimaan. Satu faktur dapat mencakup beberapa penerimaan dan sebaliknya. Tampilkan sisa belum ditagih atau belum diterima. |
| Konfirmasi dikirim ulang | Gunakan identitas dokumen sumber agar mutasi, utang, pembayaran dan jurnal hanya terbentuk sekali. Nomor faktur supplier unik per tenant dan supplier. |

Untuk 100 dus yang ditagih, penerimaan 60, 30 dan 10 menyisakan 40, 10 lalu 0 dus. Tolak alokasi ganda. Selisih biaya mengikuti aturan [valuasi dan konflik](05-inventory.md#valuasi-dan-konflik). Domain akuntansi akan merinci jurnal faktur sebelum penerimaan, selisih harga dan koreksi lintas periode.

## Supplier dan harga efektif

Simpan kode unik per usaha, nama, jenis (distributor, produsen, grosir, perorangan atau lainnya), email, telepon, WhatsApp, alamat, nomor pajak, termin hari, batas kredit dan status aktif. Satu supplier dapat memiliki beberapa sales, alamat dan rekening bank.

Gunakan kembali `product_suppliers` dari [katalog](04-catalog.md). Catat satuan beli, konversi, minimum pemesanan dan waktu pengiriman. Tampilkan harga terakhir, rata-rata, histori perubahan, ongkir dan biaya efektif per satuan dasar untuk membandingkan supplier.

- Terapkan diskon nominal atau persentase per item dan faktur. Catat bonus SKU sama atau berbeda sebagai baris yang dapat ditelusuri. Sepuluh dus seharga Rp1.200.000 ditambah satu dus gratis menghasilkan biaya efektif sekitar Rp109.090,91 per dus sebelum ongkir.
- Alokasikan ongkir dan bongkar muat menurut nilai bersih (default), kuantitas, berat atau pembagian manual. Jika seluruh nilai nol, gunakan kuantitas. Validasi data berat dan pastikan jumlah alokasi sama persis dengan biaya sumber setelah pembulatan.
- Contoh biaya Rp200.000 atas minyak Rp1.200.000 dan gula Rp750.000 menghasilkan alokasi Rp123.077 dan Rp76.923. Simpan dasar alokasi agar modal bisa ditelusuri.
- Beri peringatan kepada Owner sebelum konfirmasi jika kenaikan harga beli melewati ambang yang dikonfigurasi, misalnya lebih dari 10%. Bandingkan supplier, varian dan satuan dasar yang sama. Tampilkan harga lama dan baru. Jika belum ada harga positif sebelumnya, tampilkan bahwa pembanding belum tersedia.
- Terapkan persetujuan berdasarkan nominal sesuai aturan usaha. Peringatan kenaikan harga dan persetujuan nominal merupakan dua pemeriksaan terpisah.

## Pembayaran dan retur

Dukung kas, transfer bank, giro, dompet digital serta pemakaian deposit. Tempo menentukan jatuh tempo. Tampilkan umur utang dan pengingat. Satu pembayaran dapat dialokasikan ke beberapa faktur supplier yang sama. Satu faktur dapat dicicil. Catat uang muka sebelum faktur serta sisa deposit dan cegah pemakaian ganda. Tagihan Rp10 juta dengan cicilan Rp3 juta dan Rp2 juta menyisakan Rp5 juta.

Retur merujuk penerimaan asli dan faktur bila sudah tersedia. Catat alasan, lokasi, persetujuan dan pengiriman. Batasi kuantitas terhadap barang diterima dikurangi retur sebelumnya. Kurangi stok sekali saat pengiriman. Selesaikan melalui refund, nota kredit, penggantian atau tukar SKU. Barang pengganti masuk melalui penerimaan terkait. Nota kredit yang sudah mengurangi utang tidak boleh dipakai kembali.

## Saran pembelian dan PO

Jika stok mencapai minimum, sarankan jumlah sebesar target dikurangi stok tersedia dan pasokan terkonfirmasi yang belum diterima, minimal nol. Untuk target 150, tersedia 30 dan masuk 40, sarankan 80. Bedakan pengadaan supplier dari pengisian Toko dari Gudang. Hindari menghitung kiriman internal sebagai pasokan baru usaha. Tampilkan supplier dengan harga efektif terakhir terendah dan izinkan pembuatan draft tanpa otomatis mengirim pesanan.

Pada fase 2, draft PO diajukan untuk persetujuan, dapat ditolak dan direvisi atau disetujui lalu dikirim melalui PDF atau WhatsApp. Catat penerimaan parsial hingga lengkap dan tutup pesanan. Draft dapat dibatalkan. PO tidak menghasilkan stok, utang atau jurnal. Dukung satu atau beberapa faktur per PO dan satu faktur untuk beberapa PO dari supplier yang sama. Tinjau selisih harga terhadap PO sebelum konfirmasi.

## Rancangan 20 tabel

Ikuti [konvensi database](conventions.md). Batasi relasi ke usaha yang sama dan pastikan konsistensi supplier dalam setiap alokasi.

| Tabel | Data atau relasi utama |
|---|---|
| `suppliers` | Profil, termin, batas kredit dan status |
| `supplier_contacts`, `supplier_addresses`, `supplier_bank_accounts` | Kontak sales, lokasi dan rekening per supplier |
| `supplier_price_histories` | Supplier, varian, tanggal, satuan, harga dasar dan biaya efektif beserta sumber |
| `purchase_orders`, `purchase_order_items` | Fase 2, status, persetujuan, harga dan kuantitas pesanan |
| `goods_receipts`, `goods_receipt_items` | Surat jalan, lokasi, petugas, jumlah per kondisi, biaya sementara dan baris PO opsional |
| `purchase_invoices`, `purchase_invoice_items` | Nomor, lampiran, tanggal, jatuh tempo, baris barang, diskon dan bonus |
| `purchase_invoice_receipt_allocations` | Pasangan baris faktur dan penerimaan, kuantitas dan nilai yang cocok |
| `purchase_landed_costs`, `purchase_landed_cost_allocations` | Jenis biaya, metode dan nilai per baris |
| `purchase_returns`, `purchase_return_items` | Dokumen asal, alasan, kuantitas, pengiriman dan hasil penyelesaian |
| `purchase_payments`, `purchase_payment_allocations` | Metode, bukti, jumlah dan alokasi ke faktur |
| `supplier_credit_notes`, `supplier_deposits` | Sumber kredit atau uang muka, pemakaian dan saldo tersisa |

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Catat pembelian langsung, alokasi, kontrol harga, pembayaran, retur dan rencana PO. |
