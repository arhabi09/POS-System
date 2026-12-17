# Katalog laporan POS UMKM

Draft v0.1 · 17 Desember 2026

Lihat [aturan pelaporan](12-reporting.md) untuk formula, cakupan izin dan status data. ID tetap sama saat nama tampilan berubah. Pembagian MVP dan fase 2 di bawah merupakan usulan. Laporan dengan sumber sama memakai sudut pandang berbeda dan tidak dijumlahkan kembali.

## Penjualan

| ID | Laporan | Isi dan satuan analisis | Usulan |
|---|---|---|---|
| RPT-SAL-01 | Ringkasan | Penjualan kotor, diskon, retur dan penjualan bersih | MVP |
| RPT-SAL-02 | Detail transaksi | Struk, baris barang, kuantitas, harga dan status pemenuhan | MVP |
| RPT-SAL-03 | Produk | Unit, penjualan bersih, HPP dan margin per induk | MVP |
| RPT-SAL-04 | Varian | Kuantitas dan laba per SKU | MVP |
| RPT-SAL-05 | Kategori | Kontribusi kategori terhadap penjualan bersih | MVP |
| RPT-SAL-06 | Merek | Omzet dan margin per merek termasuk tanpa merek | Fase 2 |
| RPT-SAL-07 | Outlet | Perbandingan penjualan dan jumlah pesanan antarcabang | Fase 2 |
| RPT-SAL-08 | Kasir | Transaksi dan nilai penjualan per petugas | MVP |
| RPT-SAL-09 | Metode bayar | Bagian tagihan yang dialokasikan per metode tanpa duplikasi | MVP |
| RPT-SAL-10 | Jam | Jumlah pesanan dan omzet per jam lokal | MVP |
| RPT-SAL-11 | Hari dalam minggu | Rata-rata penjualan per nama hari selama periode | Fase 2 |
| RPT-SAL-12 | Pelanggan | Penjualan per pelanggan dan kelompok tanpa identitas | MVP |
| RPT-SAL-13 | Jenis pesanan | Nilai makan di tempat, bungkus dan kanal lain | MVP |
| RPT-SAL-14 | Diskon | Potongan item dan transaksi menurut alasan | MVP |
| RPT-SAL-15 | Retur | Nilai dan jumlah barang kembali menurut struk asal | MVP |
| RPT-SAL-16 | Void dan refund | Pembatalan pesanan dan pengembalian dana secara terpisah | MVP |
| RPT-SAL-17 | Kinerja promo | Pemakaian, potongan dan margin transaksi per promo | Fase 2 |
| RPT-SAL-18 | Insentif | Nominal, penerima, pemberi, bukti dan persetujuan | MVP |
| RPT-SAL-19 | Kasbon | Penjualan tempo, pelunasan dan sisa tagihan | MVP |

## Inventori

| ID | Laporan | Isi dan satuan analisis | Usulan |
|---|---|---|---|
| RPT-INV-01 | Ringkasan stok | Fisik, rusak, reservasi dan tersedia per SKU | MVP |
| RPT-INV-02 | Lokasi | Toko, Gudang dan transit dihitung sekali per unit | MVP |
| RPT-INV-03 | Kartu stok | Saldo awal, mutasi berurutan dan saldo akhir | MVP |
| RPT-INV-04 | Mutasi | Arus masuk dan keluar menurut jenis dan dokumen | MVP |
| RPT-INV-05 | Valuasi | Nilai persediaan dan biaya rata-rata per varian dan gudang | MVP |
| RPT-INV-06 | Stok menipis | Stok tersedia pada atau di bawah minimum | MVP |
| RPT-INV-07 | Stok habis | Varian tanpa ketersediaan per lokasi | MVP |
| RPT-INV-08 | Stok mati | Nilai barang tanpa penjualan selama ambang yang ditetapkan | MVP |
| RPT-INV-09 | Pergerakan lambat | Stok dan modal pada kelompok penjualan rendah | MVP |
| RPT-INV-10 | Pergerakan cepat | Kuantitas terjual dan sisa stok pada kelompok cepat | MVP |
| RPT-INV-11 | Selisih opname | Fisik dikurangi saldo pada waktu hitung | MVP |
| RPT-INV-12 | Penyesuaian | Perubahan jumlah dan nilai per alasan serta pemberi persetujuan | MVP |
| RPT-INV-13 | Transfer | Jumlah diminta, dikirim dan diterima per dokumen internal | MVP |
| RPT-INV-14 | Dalam perjalanan | Jumlah dikirim dikurangi diterima dan umur kiriman | MVP |
| RPT-INV-15 | Rusak dan limbah | Kuantitas rusak tersimpan dan penghapusan secara terpisah | MVP |
| RPT-INV-16 | Saran pembelian | Kekurangan terhadap target setelah pasokan masuk | MVP |
| RPT-INV-17 | Perputaran | HPP terhadap rata-rata persediaan dan hari persediaan | Fase 2 |
| RPT-INV-18 | Umur stok | Kelompok umur saldo menurut riwayat penerimaan yang dapat ditelusuri | Fase 2 |

## Pembelian

| ID | Laporan | Isi dan satuan analisis | Usulan |
|---|---|---|---|
| RPT-PUR-01 | Ringkasan | Nilai faktur, diskon, retur dan pembelian bersih | MVP |
| RPT-PUR-02 | Detail | Baris faktur, penerimaan terkait dan sisa alokasi | MVP |
| RPT-PUR-03 | Supplier | Total pembelian dan volume per pemasok | MVP |
| RPT-PUR-04 | Riwayat harga | Perubahan harga beli per satuan dasar | MVP |
| RPT-PUR-05 | Perbandingan harga | Harga efektif antar pemasok untuk varian setara | MVP |
| RPT-PUR-06 | Retur | Nilai dan penyelesaian retur per pemasok | MVP |
| RPT-PUR-07 | Utang supplier | Tagihan belum lunas dan tanggal jatuh tempo | MVP |
| RPT-PUR-08 | Kinerja supplier | Durasi dari pemesanan ke penerimaan dan rasio barang dikembalikan | Fase 2 |
| RPT-PUR-09 | Biaya perolehan | Biaya tambahan dan alokasi tiap baris | MVP |
| RPT-PUR-10 | Diskon dan bonus | Potongan pembelian dan kuantitas bonus per SKU | MVP |

## Pembayaran dan kas

| ID | Laporan | Isi dan satuan analisis | Usulan |
|---|---|---|---|
| RPT-PAY-01 | Ringkasan | Penerimaan terkonfirmasi, pengembalian dan penerimaan bersih | MVP |
| RPT-PAY-02 | Metode pembayaran | Nominal aktual per metode, provider dan akun | MVP |
| RPT-PAY-03 | Mutasi kas | Saldo awal, kas masuk, keluar dan saldo akhir | MVP |
| RPT-PAY-04 | Arus operasional | Penerimaan dan pengeluaran operasional tanpa transfer internal | MVP |
| RPT-PAY-05 | Shift | Kas awal, harapan, fisik dan status penutupan | MVP |
| RPT-PAY-06 | Selisih kas | Kas fisik dikurangi kas harapan beserta persetujuan | MVP |
| RPT-PAY-07 | Setoran brankas | Nilai dikirim, dikonfirmasi dan masih dalam perjalanan | MVP |
| RPT-PAY-08 | Ringkasan pengeluaran | Total biaya menurut akun sumber | MVP |
| RPT-PAY-09 | Kategori biaya | Pengeluaran per kategori dan proporsinya | MVP |
| RPT-PAY-10 | Rekonsiliasi bank | Mutasi cocok, sebagian, sengketa dan belum cocok | MVP |
| RPT-PAY-11 | Pencairan QRIS dan EDC | Bruto, biaya dan neto per provider | MVP |
| RPT-PAY-12 | Pencairan tertunda | Sisa bruto dan keterlambatan terhadap jadwal | MVP |
| RPT-PAY-13 | Deposit pelanggan | Setoran, penggunaan, refund dan saldo kewajiban | MVP |
| RPT-PAY-14 | Refund | Dana dikembalikan per metode dan pembayaran asal | MVP |

## Akuntansi

| ID | Laporan | Isi dan satuan analisis | Usulan |
|---|---|---|---|
| RPT-ACC-01 | Laba rugi | Pendapatan, HPP, beban dan laba periode | MVP |
| RPT-ACC-02 | Neraca | Aset, liabilitas dan ekuitas pada tanggal laporan | MVP |
| RPT-ACC-03 | Arus kas | Arus operasi, investasi dan pendanaan | MVP |
| RPT-ACC-04 | Perubahan ekuitas | Saldo awal, setoran, prive, hasil periode dan saldo akhir | MVP |
| RPT-ACC-05 | Neraca saldo | Debit dan kredit per akun serta selisih | MVP |
| RPT-ACC-06 | Buku besar | Saldo berjalan akun dari baris jurnal posted | MVP |
| RPT-ACC-07 | Jurnal | Nomor, sumber, tanggal, akun, nilai dan pembalik | MVP |
| RPT-ACC-08 | Umur piutang | Sisa faktur pelanggan menurut hari lewat jatuh tempo | MVP |
| RPT-ACC-09 | Umur utang | Sisa faktur supplier menurut hari lewat jatuh tempo | MVP |
| RPT-ACC-10 | Register aset | Perolehan, lokasi, akumulasi penyusutan dan nilai buku | MVP |
| RPT-ACC-11 | Penyusutan | Beban per aset per periode dan jurnal terkait | MVP |
| RPT-ACC-12 | Catatan laporan keuangan | Kebijakan dan rincian pos yang menjelaskan laporan | MVP |
| RPT-ACC-13 | Rekonsiliasi buku pembantu | Selisih saldo rincian terhadap akun kontrol | MVP |
| RPT-ACC-14 | Modal dan prive | Setoran dan pengambilan pemilik menurut periode | MVP |

## F&B dan produksi

| ID | Laporan | Isi dan satuan analisis | Usulan |
|---|---|---|---|
| RPT-FNB-01 | Kinerja menu | Porsi terjual dan omzet tiap varian | MVP |
| RPT-FNB-02 | Profitabilitas menu | HPP, laba kotor dan margin per menu | MVP |
| RPT-FNB-03 | Biaya bahan | Nilai bahan terhadap penjualan bersih F&B | MVP |
| RPT-FNB-04 | Konsumsi bahan | Kuantitas dan nilai bahan yang dipakai | MVP |
| RPT-FNB-05 | Aktual vs standar | Selisih konsumsi terhadap versi resep yang digunakan | MVP |
| RPT-FNB-06 | Ringkasan produksi | Perintah, target dan jumlah hasil tiap batch | MVP |
| RPT-FNB-07 | Yield | Hasil baik terhadap target per varian keluaran | MVP |
| RPT-FNB-08 | Limbah produksi | Susut normal dan kerugian abnormal per alasan | MVP |
| RPT-FNB-09 | Rincian biaya produksi | Bahan, overhead dan alokasi per hasil | MVP |
| RPT-FNB-10 | Kinerja modifier | Frekuensi, harga tambahan dan dampak biaya bahan | Fase 2 |
| RPT-FNB-11 | Waktu persiapan | Durasi mulai diproses sampai siap per station | Fase 2 |
| RPT-FNB-12 | Perputaran meja | Sesi selesai per meja aktif selama periode | Fase 2 |

## Pelanggan

| ID | Laporan | Isi dan satuan analisis | Usulan |
|---|---|---|---|
| RPT-CUS-01 | Ringkasan | Pelanggan teridentifikasi, transaksi dan omzet | MVP |
| RPT-CUS-02 | Riwayat pembelian | Struk, retur dan nilai bersih per pelanggan | MVP |
| RPT-CUS-03 | Pelanggan teratas | Peringkat berdasarkan nilai bersih dan frekuensi | MVP |
| RPT-CUS-04 | Pembelian berulang | Pelanggan dengan minimal dua pesanan dibagi pelanggan aktif teridentifikasi | Fase 2 |
| RPT-CUS-05 | Piutang | Faktur terbuka, limit dan sisa kredit pelanggan | MVP |
| RPT-CUS-06 | Deposit | Saldo dan penggunaan per pelanggan dari buku pembantu pembayaran | MVP |
| RPT-CUS-07 | Insentif | Riwayat insentif dan bukti per penerima berizin | MVP |
| RPT-CUS-08 | Retensi | Pelanggan periode sebelumnya yang kembali dibagi pelanggan periode sebelumnya | Fase 2 |
| RPT-CUS-09 | Rata-rata belanja | Penjualan teridentifikasi dibagi jumlah pelanggan pembeli unik | Fase 2 |

## Karyawan dan audit

| ID | Laporan | Isi dan satuan analisis | Usulan |
|---|---|---|---|
| RPT-EMP-01 | Penjualan karyawan | Jumlah transaksi dan omzet per membership | MVP |
| RPT-EMP-02 | Kehadiran shift | Waktu buka, tutup dan serah terima shift operasional | MVP |
| RPT-EMP-03 | Selisih shift | Frekuensi dan nominal selisih per kasir | MVP |
| RPT-EMP-04 | Diskon karyawan | Diskon yang diberikan petugas dan penyetuju | MVP |
| RPT-EMP-05 | Void dan refund | Frekuensi, nominal dan alasan per pelaku | MVP |
| RPT-EMP-06 | Penyesuaian stok | Nilai dan kuantitas koreksi per petugas | MVP |
| RPT-EMP-07 | Kas keluar | Nominal, alasan dan bukti per petugas | MVP |
| RPT-EMP-08 | Riwayat aktivitas | Perubahan, pelaku, waktu dan perangkat | MVP |
| RPT-EMP-09 | Aktivitas perlu ditinjau | Peringatan per aturan serta hasil pemeriksaan | MVP |
| RPT-EMP-10 | Sinkronisasi perangkat | Laporan terakhir, antrean, error dan konflik per terminal | MVP |

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Definisikan 106 laporan dalam delapan kelompok beserta usulan fase. |
