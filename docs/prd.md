# PRD — POS UMKM

Draft v0.28 · 30 Desember 2026 · [Konsep produk](konsep-produk.md)

**Keputusan produk** — SaaS berlangganan, retail dan F&B sejak rilis pertama, dengan pembukuan lengkap. Target uji masih berupa usulan. Bagian 7 merangkum keputusan yang masih terbuka.

Referensi teknis tersedia di [stack teknologi](tech-stack.md) dan [sinkronisasi offline](sinkronisasi-offline.md).

## 1. Tujuan dan ukuran keberhasilan

Kasir mencatat transaksi sekali. Gudang dapat menjelaskan perubahan stok, sementara pemilik dan akuntan dapat menelusuri laba sampai ke bahan, faktur dan struk asalnya.

| Hasil yang diukur | Target pilot | Cara mengukur |
|---|---|---|
| Usaha baru dapat mulai berjualan | Minimal 90% dalam 30 menit | Dari pendaftaran sampai struk pertama untuk katalog maksimal 20 produk tanpa migrasi, dihitung terpisah per segmen |
| Penjualan tetap aman saat koneksi putus | Nol transaksi hilang atau ganda | Cocokkan ID struk lokal, penjualan, mutasi dan jurnal setelah uji offline 24 jam |
| Pemilik bisa menutup bulan | Setiap usaha pilot menyelesaikan satu periode tanpa perbaikan langsung di database | Cocokkan saldo laporan dengan buku pembantu, stok dan hasil hitung independen |

Pilot mencakup minimal satu toko retail dan satu usaha F&B. Uji juga keranjang campuran untuk memastikan kedua alur dapat berjalan dalam satu outlet.

## 2. Pengguna dan batas akses

| Peran | Tugas dan batas bawaan |
|---|---|
| Owner | Mengelola langganan, staf, izin, saldo awal, laporan serta penguncian dan pembukaan periode |
| Admin | Mengelola katalog, pembelian dan operasi. Persetujuan koreksi kasir memerlukan izin supervisor |
| Kasir | Mengelola shift dan pesanan sendiri, menerima pembayaran dan mengajukan retur. Harga modal dan laba disembunyikan |
| Gudang | Menerima barang, mencatat produksi dan opname. Tidak dapat mencairkan dana |
| Akuntan | Membaca serta mengekspor laporan. Penyesuaian dan rekonsiliasi memerlukan izin Owner |

Periksa izin pada setiap tindakan, termasuk ekspor dan sinkronisasi. Catat usaha, pengguna, waktu, alasan dan nilai sebelum serta sesudah perubahan sensitif. Hanya Owner atau supervisor berizin yang dapat menyetujui void dan refund dengan PIN sendiri.

## 3. Kebutuhan MVP dan kriteria penerimaan

Setiap baris merupakan satu kebutuhan rilis. Gunakan ID yang sama pada issue, pengujian dan pull request. Pertahankan ID saat mengubah redaksi.

### SaaS dan aktivasi

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| SaaS-01 | Daftar dan siapkan usaha | Di web dan HP, setelah verifikasi email dan pengisian nama usaha, wajib pilih Toko / retail, Makanan & minuman atau Keduanya sebelum memilih paket. Buat outlet dengan Toko dan Gudang otomatis. Undangan staf opsional. Mengaktifkan segmen kedua mempertahankan data lama. Usaha retail tidak menampilkan menu, resep, meja dan pesanan F&B di dashboard maupun kasir. Pemilik dapat mengganti jenis usaha di Pengaturan. Perpindahan ke retail ditolak selama masih ada tagihan meja terbuka. |
| SaaS-02 | Pisahkan data setiap usaha | Pengguna usaha A tidak dapat membuka struk, laporan, berkas ekspor atau data lokal B melalui pencarian, tautan langsung maupun pergantian akun. Uji dengan SKU yang sama di dua usaha. |
| SaaS-03 | Kelola langganan | Owner melihat tagihan, jatuh tempo dan riwayat bayar. Pembayaran terkonfirmasi mengaktifkan paket sekali meski konfirmasi diterima ulang. Tagihan aplikasi tidak masuk omzet toko. |
| SaaS-04 | Tangani keterlambatan | Setelah pengingat H-7, H-3 dan H-1 serta masa tenggang 7 hari, blokir penjualan baru saat status diketahui perangkat. Izinkan sinkronisasi struk lama dan ekspor Owner. Setelah perpanjangan, akses kembali tanpa kehilangan data. |
| SaaS-05 | Impor data awal | Pratinjau impor Excel menandai barcode ganda dan satuan tidak valid per baris. Pengguna dapat memperbaiki berkas sebelum konfirmasi. Impor stok awal hanya membukukan persediaan sekali. |
| SaaS-06 | Pilih paket | Uji empat [paket publik dan harganya](database/03-subscription.md#paket-dan-harga) dengan siklus 1, 3, 6 atau 12 bulan. Tolak Free saat daftar maupun pesan. Akses dashboard HP tersedia di semua paket. Trial mengikuti hak offline paket pilihan, Free privat mengikuti Lite. Trial 14 hari tanpa pembayaran berakhir dengan akses terbatas. Owner dapat mengaktifkan perpanjangan otomatis atau membatalkannya tanpa kehilangan sisa periode berbayar. |
| SaaS-07 | Ubah paket dan kuota | Upgrade aktif setelah pembayaran prorata. HP khusus pemantauan tidak memakai kuota perangkat. Hitung HP toko saat didaftarkan dan HP pribadi pemilik saat transaksi pertamanya berhasil. Jangan hitung dua kali perangkat yang sama. Membuka katalog, menyusun keranjang atau membatalkan pembayaran pertama tidak memakai kuota. Bila kuota penuh, cegah penerimaan pembayaran sebelum uang ditagih, pertahankan keranjang dan tawarkan Kelola perangkat. Downgrade berlaku periode berikutnya. Sebelum konfirmasi turun ke Lite, jelaskan hilangnya kasir offline dan minta sinkronisasi semua antrean. Struk lama tetap diterima setelah perubahan. Simpan data yang melebihi batas, cegah penambahan terkait dan pulihkan kapasitas saat add-on aktif. Hitung lampiran yang sudah tersimpan dan reservasi unggah aktif. Tolak tambahan yang melampaui batas termasuk dua permintaan bersamaan. |
| SaaS-08 | Kelola promo dan invoice | Terapkan voucher sesuai syarat dan tolak penggunaan melebihi batas. Owner dapat mengunduh PDF dengan rincian biaya dan diskon yang tetap sama setelah konfigurasi harga berubah. |

### Produk dan katalog

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| CAT-01 | Kelola produk dan varian | Produk sederhana mendapat varian default. Dua warna dan tiga ukuran menghasilkan enam SKU unik dan memakai satu kuota produk. Tolak SKU manual duplikat dalam usaha yang sama. |
| CAT-02 | Kelola barcode dan satuan | Untuk usaha retail, pindai kemasan dengan kamera, pemindai USB atau ketik kode saat menambah produk. Cari kode persis di katalog usaha sendiri. Jika sudah ada, tampilkan produk, varian dan satuan serta tawarkan stok masuk sesuai izin, tanpa membuat duplikat. Jika baru, isi barcode pemasok pada satuan terpilih dan pertahankan data yang sudah diketik. Pengguna melengkapi nama, kategori bila perlu, satuan dan harga. Pemilik dapat mencatat jumlah dan biaya awal untuk produk satu varian yang dilacak stoknya. Tidak ada pencarian data produk lintas usaha. Buat dan cetak label internal. Pindai kode supplier dan kode internal untuk satuan yang sama. Ekspor dan impor Excel mempertahankan nol di depan barcode. Setiap satuan menandai apakah boleh dijual pecahan. Satuan berat, volume dan panjang seperti KG, L dan M boleh secara bawaan, sedangkan PCS dan DUS tidak. |
| CAT-03 | Pertahankan histori | Setelah transaksi pertama, tolak perubahan tipe produk dan satuan dasar varian terkait. Produk pengganti dapat dijual dan struk lama tetap dapat ditelusuri setelah produk asal dinonaktifkan. |
| CAT-04 | Jual paket | Penjualan paket mengurangi komponen dan bahan resep tepat sekali. HPP paket sama dengan total HPP komponen. Lihat [contoh uji katalog](database/04-catalog.md#batas-domain-dan-uji-integrasi). |

### Kasir dan retail

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| POS-01 | Buka dan tutup shift | Di luar mode HP-07, kasir mengisi kas awal dan mencatat kas masuk atau keluar dengan alasan. Saat tutup, minta hitungan fisik per pecahan terlebih dahulu, lalu tampilkan kas seharusnya, jumlah fisik, selisih, void, refund dan total per metode. Pembayaran nontunai tidak menambah laci. |
| POS-02 | Jual barang per varian dan satuan | Cari nama, kategori atau pindai barcode kamera maupun scanner. Pada usaha retail, jika kode tidak ditemukan, tawarkan pindai ulang atau batal. Kasir online dengan izin baca dan tambah produk juga dapat menyimpan produk baru dengan nama dan harga positif per PCS bila satuan itu tersedia. Stok mulai dari nol. Pertahankan keranjang dan tunggu pemindaian berikutnya. Saat offline, gunakan katalog lokal dan jangan antrekan pembuatan produk. Satu dus isi 12 mengurangi 12 unit varian yang tepat. Harga grosir berlaku saat ambang tercapai dan kembali normal jika jumlah dikurangi. Untuk satuan pecahan, kasir mengetik jumlah seperti 0,5 atau nominal. Beras Rp15.000 per kg sebanyak 0,5 kg berharga Rp7.500, dan pembelian Rp10.000 tetap berjumlah tepat Rp10.000. Aplikasi kasir menolak pecahan pada satuan yang tidak mengizinkannya. |
| POS-03 | Hitung keranjang | Tampilkan subtotal, diskon item lalu diskon transaksi, biaya layanan, pajak terkonfigurasi dan total. Alokasikan diskon transaksi secara proporsional ke baris untuk retur. Tolak total negatif. |
| POS-04 | Terima pembayaran | Dukung tunai, QRIS dinamis dari QRIS milik merchant ([PAY-08](#pembayaran-dan-kas)), EDC, transfer, dompet digital dan kombinasi. Tagihan Rp100.000 dengan QRIS terkonfirmasi Rp60.000 dan uang tunai Rp50.000 menghasilkan kembalian Rp10.000. Pembayaran kurang tetap terbuka kecuali dijadikan piutang. |
| POS-05 | Serahkan struk | Setelah transaksi tersimpan, kasir dapat mencetak 58/80 mm atau membagikan struk lewat WhatsApp. Jika printer gagal, cetak ulang dengan nomor sama tanpa mengulang penjualan. |
| POS-06 | Batalkan atau kembalikan transaksi | Void sebelum pembayaran membatalkan pesanan. Setelah pembayaran, refund merujuk struk dan jumlah yang belum diretur. Wajib alasan. Persetujuan kedua dikecualikan untuk refund pemilik dalam mode HP-07. Barang layak jual kembali dengan HPP asli. Makanan yang sudah dikonsumsi tidak menambah stok bahan. |
| POS-07 | Penjualan tempo | Wajib pilih pelanggan dan jatuh tempo. Pembayaran sebagian mengurangi saldo tagihan. Pelunasan memperbarui umur piutang tanpa mengakui omzet kedua kali. |
| POS-08 | Parkir transaksi | Parkir keranjang saat menunggu Gudang, layani pelanggan lain dan pulihkan keranjang melalui nomor antrean atau nama setelah aplikasi dimulai ulang. |
| POS-09 | Bayar sebelum penyerahan | Catat pelunasan 10 unit sebagai uang muka. Serahkan 5 lalu 5 tanpa menggandakan pembayaran atau mutasi. |
| POS-10 | Kendalikan harga | Uji item insidental dengan dan tanpa izin, perubahan harga dengan persetujuan kecuali saat jualan sendiri sesuai HP-07, promo beli dua gratis satu serta kombinasi promo yang diizinkan dan ditolak. |
| POS-11 | Kendalikan kasbon | Saat online, minta persetujuan bila melampaui limit. Saat offline, kasbon tetap dapat dicatat tanpa pemeriksaan limit. Setelah sinkron, kasbon yang ternyata melampaui limit ditandai di antrean tinjau tanpa membatalkan transaksi. Tolak perubahan limit offline. Satu pembayaran dapat melunasi beberapa tagihan pelanggan yang sama. |
| POS-12 | Tukar barang | Tautkan retur Rp100.000 dengan penjualan pengganti Rp125.000. Tagih selisih Rp25.000. Tolak refund offline atau melebihi pembayaran tersisa. |
| POS-13 | Beri insentif langsung | Default nonaktif. Uji pemberian saat transaksi dengan dan tanpa batas internal. Tolak pencairan belakangan atau tanpa penerima, alasan, bukti dan persetujuan yang diperlukan. Verifikasi [contoh transfer dan kas keluar](database/07-sales.md#insentif-pelanggan-langsung). |
| POS-14 | Serah terima shift | Catat kasir asal dan pengganti, minta persetujuan untuk selisih di atas toleransi dan uji penutupan paksa berizin beserta alasan pada laporan PDF. |
| POS-15 | Kelola pelanggan | Simpan nama, nomor HP opsional, limit kasbon dan saldo piutang per pelanggan. Kasir dapat mencari dan menambah pelanggan saat bayar, juga saat offline. Pelanggan dengan nomor HP sama ditandai sebagai kemungkinan duplikat setelah sinkron. Hanya Owner atau peran berizin yang mengubah limit. Pelanggan yang masih punya piutang tidak dapat dihapus. Tempo (POS-07) dan kasbon (POS-11) wajib memilih pelanggan. |

### F&B

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| FNB-01 | Kelola menu dan resep | Simpan bahan dalam satuan dasar dan konversi pembelian. Resep 18 g dengan extra shot 9 g memakai 27 g. Perubahan resep besok tidak mengubah struk kemarin. |
| FNB-02 | Teruskan pesanan ke dapur | Pilih makan di tempat dengan meja, bungkus atau ojol manual. Simpan tagihan terbuka. Tiket dapur memuat catatan dan modifier. Penambahan pesanan hanya mencetak item baru. |
| FNB-03 | Pisahkan tagihan | Kasir membagi item ke beberapa tagihan. Satu item tidak bisa ditagih dua kali. Jumlah seluruh tagihan sama dengan total awal. Meja bebas setelah semua bagian selesai. |
| FNB-04 | Bedakan racikan dan produksi | Racikan memotong bahan saat penjualan final. Produksi 50 roti mengurangi bahan saat produksi selesai dan menambah 50 roti. Penjualan satu roti hanya mengurangi stok roti. Bahan terpakai untuk pesanan batal dicatat sebagai limbah. |
| FNB-05 | Kelola versi dan bahan setengah jadi | Jadwalkan resep baru per varian. Pesanan sebelumnya tetap memakai versi asal. Produksi sirup memotong bahan mentah sekali dan penjualan minuman hanya memakai stok sirup sesuai takaran. Tolak siklus resep. |
| FNB-06 | Hitung kapasitas menu | Susu 3.000 ml dengan takaran 150 ml membatasi penjualan menjadi 20 porsi bila bahan lain cukup. Reservasi dua porsi menyisakan 18. Hitung ulang saat susu diganti dan tandai habis bila bahan wajib kurang. |
| FNB-07 | Rekonsiliasi produksi | Bandingkan target dan konsumsi aktual. Uji 95 roti baik dari target 100, overhead opsional dan pemisahan kerugian abnormal. Cegah pembagian dengan nol saat seluruh hasil gagal. |
| FNB-08 | Produksi beberapa hasil | Kurangi satu ayam sekali dan terima empat jenis potongan dengan [total nilai Rp60.000](database/08-fnb.md#satu-proses-dengan-beberapa-hasil). Ulangi konfirmasi dan pastikan saldo setiap varian tidak berubah lagi. |
| FNB-09 | Kelola meja dan dapur | Pisahkan tiket bar dan dapur. Pindah atau gabung meja tanpa duplikasi tiket. Setelah penggabungan, uji pecah tagihan per item, nominal dan rata dengan total tetap. |
| FNB-10 | Analisis menu | Tampilkan pemakaian aktual dan standar, yield, limbah dan profitabilitas. Untuk penjualan bersih Rp25.000 dan HPP Rp8.700, laba kotor Rp16.300 dan margin 65,2%. |

### Pembelian, gudang dan HPP

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| INV-01 | Terima pembelian | Catat supplier, faktur, barang diterima, bonus, ongkir serta tunai atau tempo. Faktur yang sama dari supplier yang sama tidak bisa dibukukan dua kali. Pembelian tempo membentuk utang dan jadwal pembayaran. Petugas dengan izin khusus dapat mencatatnya dari dashboard atau aplikasi kasir dengan hasil pembukuan yang sama. Tanpa izin itu menu di kasir tidak tampil dan server menolak. Izin ini tidak membuka harga modal di layar stok atau pembayaran pemasok. Pembayaran tunai dari kasir mengurangi isi laci shift. Jika koneksi putus saat menyimpan, kirim ulang tidak menggandakan stok, utang atau kas. |
| INV-02 | Hitung biaya persediaan | Gunakan rata-rata bergerak per SKU per gudang. Alokasikan biaya menurut nilai bersih secara default, dengan kuantitas bila seluruh nilai nol. Dukung juga kuantitas, berat dan alokasi manual. Bonus menambah jumlah tanpa menambah harga beli. Lihat uji A. |
| INV-03 | Telusuri dan koreksi stok | Kartu stok menampilkan saldo awal, mutasi, dokumen dan saldo akhir. Opname 18 unit terhadap catatan 20 memerlukan alasan dan persetujuan sebelum mencatat kehilangan dua unit beserta jurnalnya. |
| INV-04 | Retur ke supplier | Hubungkan ke penerimaan asal, batasi jumlah tersisa, gunakan harga beli asal dan catat pengembalian dana, nota kredit, penggantian atau tukar barang. Selisih nilai persediaan harus dapat ditelusuri. |
| INV-05 | Tangani transaksi terlambat | Blokir penjualan melebihi stok lokal secara bawaan. Konflik antarperangkat setelah sinkron tetap menyimpan penjualan dan menandai HPP sementara. Hitung ulang sejak penerimaan mundur pada periode terbuka. Tahan tutup buku sampai konflik selesai. |
| INV-06 | Tampilkan lokasi | Pada Starter sekalipun, kasir melihat 5 tersedia di Toko dan 48 di Gudang tanpa harga modal. Pesanan 10 menawarkan permintaan 5 dari keranjang dengan informasi rak dan bin bagi petugas. |
| INV-07 | Pindahkan stok internal | Catat pengaju, pengirim dan penerima untuk kedua arah. Dari kiriman 5, terima 3 dan sisakan 2 dalam perjalanan. Total tetap 53, nilai dan HPP tetap, konfirmasi ulang tidak menggandakan penerimaan. |
| INV-08 | Reservasi dan pengisian | Dari 100 fisik, 20 dipesan dan 5 rusak, tersedia 75. Pembatalan melepas 20. Uji peringatan saat minimum tercapai dan saran isi ulang sesuai target serta ketersediaan sumber. |
| INV-09 | Opname per lokasi | Uji hitung buta penuh dan parsial sambil berjualan. Cocokkan mutasi pada waktu hitung sesuai [contoh opname](database/05-inventory.md#opname-dan-penyesuaian). Penyesuaian Toko tidak mengubah Gudang. |
| PUR-01 | Pembelian langsung | Tanpa PO, pilih Toko atau Gudang, unggah faktur dan surat jalan. Terima 60 lalu 40 dari 100 unit. Uji faktur sebelum dan setelah penerimaan. Stok bertambah 100 sekali dan utang tidak ganda. |
| PUR-02 | Bandingkan supplier | Bandingkan harga per satuan dasar setelah diskon, bonus dan biaya. Dengan ambang kenaikan lebih dari 10%, beri peringatan Owner pada 11% sebelum konfirmasi. Uji aturan persetujuan nominal secara terpisah. |
| PUR-03 | Kelola pembayaran | Terapkan uang muka, cicilan dan alokasi lintas faktur satu supplier. Tolak penggunaan ulang deposit atau nota kredit. Cocokkan sisa tagihan dengan umur utang dan pengingat. |
| PUR-04 | Sarankan pengadaan | Dari target 150, tersedia 30 dan pasokan masuk 40, buat draft 80 unit. Tampilkan perbandingan supplier tanpa mengirim pesanan otomatis. |
| PUR-05 | Cocokkan dokumen | Uji satu faktur untuk beberapa penerimaan dan sebaliknya. Rekonsiliasi biaya sementara dengan harga final. Tolak alokasi di atas jumlah tersisa. |

### Pembayaran dan kas

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| PAY-01 | Verifikasi per metode | Aktifkan konfirmasi kasir untuk QRIS A dan verifikasi Owner atau Admin berizin untuk QRIS B serta transfer. Pada B, unggahan bukti saja tetap pending. Tolak konfirmasi kasir dan uji pengiriman ulang tanpa menggandakan penerimaan. |
| PAY-02 | Alokasi dan deposit | Setor Rp1 juta, gunakan Rp750.000 lalu Rp150.000. Saldo Rp100.000 tanpa penerimaan ganda. Kelebihan nontunai tidak otomatis menjadi kembalian laci. |
| PAY-03 | Kas kecil dan brankas | Uji limit harian, bukti biaya dan persetujuan nominal. Setoran laci ke brankas menjaga total dana dan tidak memengaruhi laba. |
| PAY-04 | Pencairan parsial | Uji [dua pencairan](database/09-payments.md#pencairan-dan-rekonsiliasi) untuk ACC-03. Tampilkan sisa dana per provider dan ingatkan keterlambatan. |
| PAY-05 | Rekonsiliasi bank | Impor CSV dan Excel, cocokkan beberapa transaksi ke satu mutasi, tandai selisih dan pastikan impor ulang tidak menggandakan saldo. |
| PAY-06 | Tutup hari | Rekap seluruh shift per outlet dan tandai perangkat belum sinkron. Ekspor PDF dan Excel menghasilkan total sama. Periode bulanan tetap terbuka. |
| PAY-07 | Koreksi dan refund | Simpan bukti pencairan refund. Wajibkan persetujuan khusus jika metode berubah. Bangun ulang saldo setelah pembalikan dan cocokkan dengan buku besar. |
| PAY-08 | QRIS dinamis dari QRIS merchant | Owner mendaftarkan QRIS statis miliknya per metode. Tolak QR yang bukan QRIS valid atau sudah dinamis, lalu tampilkan nama merchant dan NMID untuk dikonfirmasi. Saat bayar, kasir menampilkan QR berisi nominal tagihan tanpa biaya platform, juga saat offline. Pembayaran tetap pending sampai dikonfirmasi sesuai PAY-01. Satu tagihan hanya punya satu QR aktif dengan masa berlaku. Pembayaran setelah kedaluwarsa, setelah batal atau pembayaran kedua masuk antrean tinjau sebagai kelebihan bayar untuk refund atau deposit (PAY-02). Konfirmasi kedua untuk tagihan yang sama ditolak. Ganti QRIS merchant memerlukan PIN Owner dan tercatat di audit. |

### Pembukuan dan laporan

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| ACC-01 | Siapkan daftar akun dan saldo awal | Sediakan templat akun yang dapat ditambah. Cocokkan rincian stok, kas, bank, aset, utang dan piutang dengan saldo buku besar. Tolak saldo pembukaan jika debit dan kredit berbeda. |
| ACC-02 | Buat jurnal otomatis | Terapkan [pemetaan transaksi](database/10-accounting.md#pemetaan-peristiwa). Setiap jurnal seimbang, memiliki referensi unik ke sumber dan tidak bisa diedit langsung. Koreksi menghasilkan pembalik yang dapat ditelusuri. |
| ACC-03 | Kelola kas dan bank | Catat pengeluaran, pemasukan lain, transfer, modal dan prive. Transfer antar rekening tidak mengubah laba. Cocokkan pencairan QRIS bruto Rp100.000 dengan bank Rp99.300 dan biaya Rp700 hingga saldo perantara nol. |
| ACC-04 | Kelola utang dan piutang | Laporan umur tagihan dapat difilter per pihak dan jatuh tempo. Total sisa setelah cicilan dan retur sama dengan akun kontrol pada tanggal laporan. |
| ACC-05 | Jurnal umum dan aset tetap | Pengguna berizin memasukkan penyesuaian seimbang dan jurnal pembalik. Aset Rp12 juta tanpa nilai sisa selama 12 bulan menghasilkan penyusutan garis lurus Rp1 juta per bulan penuh, sekali per periode. |
| ACC-06 | Sajikan laporan keuangan | Tampilkan buku besar, neraca saldo, laba rugi, neraca, arus kas, perubahan ekuitas dan catatan atas laporan keuangan. Filter periode, telusuri angka ke jurnal dan ekspor. Aset sama dengan liabilitas ditambah ekuitas. Kas akhir sesuai neraca. |
| ACC-07 | Tutup dan buka kembali periode | Blokir sampai shift belum dihitung diselesaikan sesuai HP-07. Cek shift, perangkat belum sinkron, konflik stok, rekonsiliasi dan jurnal penyesuaian. Tampilkan penghambat. Setelah dikunci, tolak perubahan bertanggal periode itu. Hanya Owner bisa membuka dengan alasan tercatat. |
| ACC-08 | Pantau operasi | Owner dapat memfilter penjualan, margin per produk atau menu, stok dan shift menurut tanggal. Penjualan bersih dan HPP sesuai buku besar untuk periode yang sama. Tandai hasil sementara jika ada data belum sinkron. |
| ACC-09 | Ganti tampilan | Mode sederhana dan akuntansi menghasilkan laba, saldo kas dan piutang yang sama. Pergantian mode tidak menaikkan hak akses. |
| ACC-10 | Atur posting | Ubah pemetaan lalu ulangi pengiriman transaksi lama. Jurnal asal dan versi pemetaan tetap sama. Transaksi baru memakai aturan baru. Tolak akun induk dan akun nonaktif. |
| ACC-11 | Setujui dan koreksi | Posting otomatis transaksi rutin. Uji jurnal manual yang perlu persetujuan. Draft dan jurnal ditolak tidak memengaruhi buku besar. Pembalikan mempertahankan kedua jurnal. |
| ACC-12 | Jadwalkan dan tutup periode | Ulangi jadwal bulanan tanpa jurnal ganda. Uji dua tahun fiskal. Setelah penutupan sementara hanya penyesuaian berizin diterima. Setelah penguncian, struk terlambat tetap tersimpan tanpa posting. |
| ACC-13 | Telusuri laporan | Bandingkan dua periode per outlet. Telusuri HPP sampai mutasi dan struk. Pastikan ekspor PDF dan Excel cocok dengan tampilan, termasuk register aset dan laporan jurnal. |

### Pelaporan dan analitik

Gunakan [kamus KPI](database/12-reporting.md) dan [katalog laporan](database/report-catalog.md). Pembagian fase per ID masih berupa usulan.

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| REP-01 | Pantau usaha dari HP | Samakan nilai HP-03 dan HP-04 dengan web untuk outlet, periode dan waktu data yang sama. Bandingkan periode dan telusuri margin ke struk serta mutasi. Satu pesanan dengan dua tagihan dan tiga pembayaran tetap dihitung satu kali. |
| REP-02 | Jaga konsistensi KPI | Margin gabungan dari laba Rp1.105.000 dan penjualan Rp3.025.000 tampil 36,53%. Perubahan definisi KPI mempertahankan versi hasil sebelumnya. |
| REP-03 | Simpan filter dan ekspor | Cocokkan periode, cakupan outlet, nilai dan status data antara layar, PDF, XLSX dan CSV. Setelah izin dicabut, filter tersimpan tidak membuka data terbatas. |
| REP-04 | Tampilkan kelengkapan | Uji perangkat offline bersamaan dengan konflik HPP. Tampilkan kedua peringatan dan waktu data. Struk tertahan tidak mengubah nilai periode terkunci. |
| REP-05 | Tindak lanjuti stok | Atur ambang stok mati. Telusuri nilai modal tertahan ke varian dan lokasi. Pisahkan produk baru dengan histori yang belum cukup. |

### Dashboard usaha di Android

Satu aplikasi untuk kasir dan pemantauan. Tahap 1 mencakup HP-01–05, tahap 2 HP-06–07 serta perubahan hak offline, tahap 3 HP-08–09. [Rancangan dan urutan](aplikasi-hp-pemilik.md) menjabarkan alurnya. Cakupan lanjutan ditinjau setelah tahap 3.

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| HP-01 | Masuk dan ganti pengguna | Pada HP baru tampilkan **Kelola usaha**, **Siapkan kasir** dan **Daftar**. Kelola usaha membuka login akun. Siapkan kasir meminta pemilik atau Admin berizin mendaftarkan HP toko dan memilih outlet sebelum staf masuk dengan kode dan PIN. Daftar membuka SaaS-01. Pilihan awal tidak memberi izin. Lewati pilihan ini saat sesi masih sah atau HP toko sudah terdaftar. Pemilik masuk dengan email dan kata sandi, lalu dapat membuka kembali esok hari dengan PIN atau sidik jari selama sesi sah. Pada HP bersama, pilih identitas setiap membuka kunci. Pergantian pengguna atau usaha tidak memperlihatkan angka sebelumnya. Masuk untuk memantau tidak mewajibkan pendaftaran terminal. |
| HP-02 | Batasi akses | Hanya pemilik dapat memberi **Lihat usaha di HP** di Staf. Bawaan mati termasuk Admin. Pilih Penjualan, Untung dan modal, Stok, Utang atau Kelola toko secara terpisah. Batasi lagi menurut izin tindakan dan outlet. Uji akun email dan PIN staf, tautan langsung, permintaan langsung, notifikasi, rincian dan ekspor. Tanpa akses, staf hanya melihat kasir. Saat dicabut, tolak permintaan berikutnya dan hapus salinan lokal saat pencabutan diketahui. |
| HP-03 | Beranda | Navigasi pemilik berurutan Beranda, Produk atau Menu, Jual, Laporan, Lainnya. Tampilkan outlet, periode, waktu data, penjualan dibanding kemarin pada jam sama, jumlah transaksi, produk terlaris, stok menipis dan jatuh tempo. Untung kotor adalah penjualan bersih dikurangi modal barang sebelum biaya usaha. Tandai modal yang belum lengkap dan perangkat belum sinkron bersamaan. Ketuk angka untuk menelusuri sumbernya hingga struk. Untuk pemilik dengan atau tanpa staf, **Jual** langsung membuka katalog outlet aktif. Tanpa aktivasi kasir, pemilihan terminal, pembuatan akun kasir atau PIN tambahan. Uji sampai struk pertama dan kembali ke Beranda dengan sesi yang sama. Ikuti SaaS-07 dan aturan shift POS-01 atau HP-07. |
| HP-04 | Laporan dan rincian | Pilih outlet dan periode. Lihat penjualan per hari, jam, produk, kasir dan metode bayar, daftar transaksi, untung rugi hingga untung bersih, arus kas, posisi stok, stok menipis dan stok mati, utang pelanggan dan utang ke pemasok beserta jatuh tempo. Bagikan PDF atau Excel sesuai REP-03. Uji staf dengan izin stok saja tidak melihat nilai modal. |
| HP-05 | Pantau saat koneksi putus | Tampilkan hasil terakhir untuk pengguna, usaha, outlet dan periode yang sama beserta waktunya. Jika belum tersedia, jelaskan dan tawarkan coba lagi, jangan tampilkan nol. Bedakan memuat, gagal dan hasil kosong. Perubahan produk, stok, uang atau pengaturan perlu internet. Pertahankan isian saat koneksi terputus. |
| HP-06 | Mulai dari HP | Selesaikan SaaS-01 sampai struk pertama tercetak atau dibagikan tanpa web. Retail mendapat Produk, barcode, dus dan pcs, harga grosir serta barang masuk. F&B mendapat Menu, resep, meja, tagihan terbuka dan tiket dapur. Keduanya mendapat kedua kelompok. Mengganti jenis usaha mempertahankan data. |
| HP-07 | Jualan sendiri | Pemilik tanpa staf berjualan memakai sesi pemilik dengan kuota staf nol. PIN pribadi dapat dipakai untuk membuka kunci. Tampilkan Toko saja sampai Gudang diaktifkan. Penjualan pertama membuka shift dengan kas fisik terakhir atau nol. Tutup hari menawarkan hitung laci dan selisih. Bila dilewati, tutup otomatis saat berganti hari dengan status **Belum dihitung**. Uji tiga hari dengan tiga shift dan total terpisah. Pemilik menyelesaikan hitungan sebelum tutup bulan. Refund dan ubah harga cukup dengan alasan yang diaudit tanpa penyetuju kedua. Saat staf pertama ditambah, jelaskan dan aktifkan shift biasa serta persetujuan untuk transaksi berikutnya tanpa mengubah riwayat. |
| HP-08 | Kelola kegiatan harian | Uji satu minggu dari HP termasuk mengubah produk, harga, promo, menu dan resep sesuai jenis usaha, menerima barang, opname, penyesuaian dan transfer stok, pemasok, retur, pembayaran utang, pelanggan dan limit, pengeluaran, pemasukan, setoran serta verifikasi pembayaran. Cocokkan saldo dengan web. |
| HP-09 | Kelola usaha | Dari Lainnya, kelola staf dan PIN, izin HP-02, perangkat dan konflik, profil, pajak, QRIS, struk dan keamanan akun. Langganan hanya menampilkan paket, masa aktif dan status tagihan tanpa tombol bayar atau tautan pembayaran. |

### Konsol pengelola platform

Konsol ini alat kerja pribadi pemilik platform, bukan bagian dari dashboard toko dan bukan syarat kelulusan pilot. Konsol hanya memakai bahasa Indonesia. Rancangannya ada di [TDD 23](technical/23-platform-console.md).

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| OPS-01 | Batasi akses konsol | Hanya satu akun pemilik platform dapat masuk dengan kata sandi dan autentikator. Tolak pembuatan akun kedua. Jika identitas pemilik belum ditetapkan, tutup seluruh API konsol. Setelah identitas berganti, tolak tiket verifikasi dan sesi dari identitas sebelumnya. Akun toko ditolak di konsol dan akun pengelola ditolak di dashboard toko. Sesi berakhir setelah 30 menit diam atau 8 jam. |
| OPS-02 | Lihat kondisi sekaligus | Ringkasan menampilkan jumlah toko, status langganan, kondisi perangkat dan daftar hal yang perlu ditindak, dari yang paling mendesak. Setiap baris membuka halaman terkait. |
| OPS-03 | Pantau toko dan langganan | Cari toko dan saring menurut status langganan. Detail menampilkan paket, jatuh tempo, pemakaian kuota, tagihan terbuka, waktu aktif terakhir dan kontak pemilik. |
| OPS-04 | Pantau perangkat kasir | Tampilkan kondisi, waktu lapor, transaksi tertunda atau gagal kirim, konflik dan versi aplikasi. Perangkat yang tidak melapor lebih dari 24 jam ditandai. |
| OPS-05 | Pantau server | Tampilkan status API, database, Redis dan worker, pemakaian memori, disk dan prosesor, ukuran database, error server serta pekerjaan latar yang gagal. |
| OPS-06 | Jaga rahasia toko | Konsol tidak menampilkan omzet, struk, barang, stok, harga jual, HPP, pembukuan, laba atau pelanggan toko. Setiap login dan pembukaan detail toko tercatat. |
| OPS-07 | Beri dan cabut Free | Hanya satu akun pemilik platform dapat mengonfirmasi perubahan di detail toko. Catat pelaku, waktu, tindakan dan usaha. Tolak pengelola lain dan akun toko. Free aktif dengan batas Lite sampai dicabut, tanpa invoice, pengingat atau perpanjangan. Tolak jika ada tagihan terbuka, masa berbayar, tenggang atau periode lunas berikutnya. Setelah dicabut, lanjutkan sisa trial asli atau batasi usaha yang sudah berakhir. |
| OPS-08 | Pantau pertumbuhan | Tampilkan seluruh akun, toko baru per hari selama 30 hari, akses aktif, trial, Free, berbayar dan berhenti. Pisahkan estimasi pendapatan berulang bulanan dari tagihan aplikasi yang lunas bulan ini. |
| OPS-09 | Kelola pengguna | Temukan juga akun tanpa toko dan staf lokal. Tampilkan keanggotaan, peran, izin, sesi dan login terakhir bila ada. Konfirmasi penangguhan, pemulihan dan pencabutan sesi akun lintas toko. Jelaskan batas untuk PIN dan perangkat offline. |
| OPS-10 | Kelola langganan | Periksa tagihan aplikasi dan referensi pembayaran. Konfirmasi dana setelah verifikasi manual. Tolak nominal atau usaha yang salah dan cegah pembayaran ganda. Atur harga kontrak Enterprise. Buat dan hentikan voucher dengan batas paket, periode dan kuota. |
| OPS-11 | Telusuri aktivitas | Cari riwayat aktivitas, keamanan dan tindakan pemilik menurut waktu dan identitas yang tersedia. Catat perubahan konsol bersama pelaku dan waktunya. Sembunyikan isi transaksi, kredensial dan data pelanggan. |
| OPS-12 | Telusuri gangguan | Sediakan daftar permintaan API dengan ID, pola rute, status dan durasi. Tampilkan ringkasan error server, laporan web dan kasir, pekerjaan gagal serta konflik sinkronisasi. Sediakan pencarian dan rentang tanggal. Jangan tampilkan isi permintaan, pesan mentah atau isi pekerjaan. |
| OPS-13 | Pantau kapasitas | Bandingkan penggunaan penyimpanan tiap toko dengan kuota tanpa membuka berkas. Tampilkan riwayat memori, disk, beban dan ukuran database. |
| OPS-14 | Atur log | Pemilik dapat mengatur retensi permintaan, laporan klien dan metrik selama 1–90 hari serta menghentikan penerimaan laporan klien. Perubahan retensi ini tidak menghapus audit dan log keamanan. |

## 4. Persyaratan lintas modul

| ID | Kriteria penerimaan |
|---|---|
| NFR-01 | Semua operasi kasir offline dalam PRD mensyaratkan Starter ke atas dan validasi daring dalam 24 jam terakhir. Uji penjualan tunai selama jendela itu. Lite dan Free menolak penjualan baru tanpa koneksi dengan pesan “Tidak ada internet. Sambungkan untuk berjualan.” Gangguan singkat tidak mengeluarkan kasir. Di semua paket, pembayaran yang sudah tercatat tepat sebelum putus dikirim otomatis tepat sekali sesuai NFR-02. Keranjang tersimpan dan antrean transaksi bertahan setelah aplikasi dimulai ulang. Tampilkan jumlah tertunda, gagal dan waktu sinkron terakhir. Pembayaran yang perlu verifikasi daring tidak otomatis dianggap lunas. |
| NFR-02 | Gunakan ID transaksi unik lintas perangkat. Putuskan jaringan setelah server menyimpan transaksi, lalu kirim ulang tiga kali. Hanya satu penjualan, satu rangkaian pembayaran, mutasi, jurnal dan audit bisnis yang terbentuk. Kegagalan sebagian harus dapat dipulihkan. |
| NFR-03 | Pada Android 8 RAM 2 GB dengan 10.000 SKU, ukur 100 transaksi setelah katalog dimuat. Persentil ke-95 penambahan item di bawah 200 ms dan penyimpanan pembayaran lokal di bawah 2 detik, di luar printer dan layanan eksternal. |
| NFR-04 | Enkripsi data tersimpan dan saat dikirim. Uji pencabutan akses, pembatasan PIN, ekspor dan penghapusan atau anonimisasi profil pelanggan tanpa merusak jurnal. Cadangkan setiap hari dan uji pemulihan ke lingkungan terisolasi sebelum pilot. |
| NFR-05 | Gunakan desimal untuk nominal dan kuantitas. Pertahankan presisi biaya rata-rata sebelum pembukuan. Bulatkan nominal akhir ke rupiah terdekat, setengah ke atas. Alokasikan sisa pembulatan ke baris terakhir agar struk, stok dan jurnal cocok. |
| NFR-06 | Antarmuka tersedia dalam bahasa Indonesia sebagai default dan bahasa Inggris, dengan tema terang dan gelap. Kasir dan dashboard usaha di Android, dashboard lengkap di web. Pada perangkat pilot, pindai barcode, cetak struk lewat Bluetooth dan USB, buka laci kas dan kirim tiket dapur. Putuskan lalu sambungkan kembali printer. Cetak ulang harus mempertahankan nomor struk tanpa membuat transaksi baru. |
| NFR-07 | Ubah harga dan telusuri pelaku, perangkat, waktu, alasan serta nilai lama dan baru. Simulasikan kegagalan audit wajib dan pastikan perubahan dibatalkan. Tolak edit dan hapus audit. Pastikan PIN dan token tidak terekam. |
| NFR-08 | Atur ambang refund lebih dari lima per shift. Refund keenam memicu peringatan yang dapat ditelusuri. Pengiriman ulang tidak menambah hitungan. Uji filter Owner dan isolasi antarusaha. |
| NFR-09 | Tampilkan status offline dan jumlah tertunda di kasir. Pada Starter ke atas, tutup shift offline, mulai ulang aplikasi dan pulihkan antrean. Setelah 24 jam tanpa validasi, tolak penjualan baru dan pertahankan data lama. |
| NFR-10 | Uji sinkron otomatis dan manual, pemulihan cadangan lokal terenkripsi serta unduhan yang terputus. Ulangi ID dengan isi berbeda dan kirim struk periode terkunci. Pertahankan bukti untuk review tanpa menimpa transaksi atau memposting jurnal baru. |
| NFR-11 | Putuskan koneksi perangkat setelah laporan terakhir lalu buat penjualan lokal. Dashboard Owner menampilkan waktu laporan terakhir, angka sementara dan status perangkat. Setelah sinkron, cocokkan laporan dengan struk tanpa penggandaan. |

## 5. Skenario penerimaan menyeluruh

Jalankan setiap skenario dengan data terpisah, tanpa pajak atau diskon kecuali disebutkan.

**A. Toko retail membeli dan menjual barang**

1. Mulai dengan 10 unit seharga Rp10.000 per unit. Terima 10 unit lagi seharga Rp12.000 per unit secara tempo dengan ongkir Rp20.000 dalam faktur yang sama.
2. Pastikan utang Rp140.000, nilai stok Rp240.000 dan biaya rata-rata Rp12.000.
3. Jual 5 unit tunai seharga Rp18.000 per unit. Harapkan omzet Rp90.000, HPP Rp60.000, laba kotor Rp30.000 dan stok akhir 15 unit senilai Rp180.000.
4. Retur satu unit layak jual dan kembalikan Rp18.000. Pastikan stok 16 unit senilai Rp192.000, penjualan bersih Rp72.000 dan HPP bersih Rp48.000.

**B. Kedai menjual menu dan barang kemasan**

1. Buka meja untuk kopi Rp25.000 dengan biaya bahan Rp9.000. Tambahkan biji kopi kemasan Rp80.000 dengan modal Rp55.000.
2. Kirim hanya kopi ke dapur. Pisahkan tagihan kopi tunai dan kemasan QRIS. Setelah keduanya lunas, pastikan meja bebas.
3. Cocokkan debit kas Rp25.000 dan saldo perantara QRIS Rp80.000 dengan kredit penjualan Rp105.000. Debit HPP dan kredit persediaan masing-masing Rp64.000. Laba kotor Rp41.000.

**C. Perangkat Starter offline saat akhir bulan**

1. Buka shift dengan Rp200.000. Jual tunai Rp90.000 saat offline dan catat biaya laci Rp10.000. Tutup shift dengan fisik Rp275.000. Kas seharusnya Rp280.000 dan selisih kurang Rp5.000.
2. Pastikan Owner belum bisa mengunci bulan. Sambungkan perangkat, ulangi sinkronisasi dan periksa transaksi tidak ganda.
3. Setelah selisih disetujui dan dijurnal, rekonsiliasi selesai serta semua perangkat sinkron, kunci bulan. Pastikan pembelian mundur ditolak dan laporan tetap sama.

## 6. Batas rilis dan kelulusan pilot

- **Di luar MVP** — multi-outlet, gudang pusat, transfer antargudang valuasi, FIFO, FEFO, pelacakan kedaluwarsa per lot, layar dapur digital, PO, loyalitas, API bank, QRIS yang diterbitkan bank atau aggregator dengan konfirmasi otomatis lewat webhook, integrasi marketplace dan ojol, pelaporan pajak otomatis, payroll, iOS dan desktop khusus.
- **Sebelum pilot** — semua kriteria bagian 3–5 lulus, pemulihan cadangan terbukti, dan akuntan meninjau pemetaan jurnal serta format laporan. Simpan bukti hasil uji per ID di issue terkait.
- **Sebelum rilis umum** — capai target bagian 1. Tunda rilis jika ada akses lintas usaha, transaksi hilang atau ganda, jurnal tidak seimbang, atau selisih stok dan laporan yang belum dijelaskan.

## 7. Keputusan terbuka

| ID | Usulan sementara | Perlu diputuskan |
|---|---|---|
| D-01 | Satu outlet dengan dua lokasi sejak MVP | Validasi mode campuran pada pilot |
| D-02 | [Paket per usaha dan add-on](database/03-subscription.md) | Harga add-on, gateway, cakupan trial dan tinjauan retensi 180 hari |
| D-04 | QRIS dinamis dari QRIS merchant dengan konfirmasi manual (PAY-08) dan konfigurasi pajak per usaha | Kebutuhan PKP, dasar pengenaan, pembulatan serta peninjauan standar laporan oleh akuntan |
| D-05 | Uji perangkat pilot sesuai NFR-01, NFR-03 dan NFR-06 | Model perangkat, tim, pengguna pilot dan jadwal rilis |
| D-06 | QRIS statis merchant diubah menjadi dinamis di perangkat | Konfirmasi ke acquirer bahwa konversi ini diterima, masa berlaku QR, serta perlu tidaknya kode unik nominal untuk memudahkan pencocokan dan perlakuan akuntansinya |
| D-07 | Jatuh tempo penjualan tempo dan kasbon tercatat dan tampil di dashboard | Saluran pengingat ke pelanggan (WhatsApp, SMS atau hanya notifikasi Owner), jadwal dan persetujuannya |
| D-08 | Satu akun dapat membuat beberapa usaha, masing-masing dengan uji coba 14 hari | Perlu tidaknya membatasi uji coba menjadi satu usaha per akun agar tidak dipakai berulang tanpa membayar |

D-03 selesai. Terapkan Moving Average per varian per gudang. Owner dapat mengizinkan stok minus dengan atau tanpa persetujuan supervisor. Default tetap diblokir. FIFO masuk fase 2.

## 8. Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Draft awal berdasarkan konsep v0.2. Mencakup SaaS, retail, F&B dan pembukuan lengkap. |
| 0.2 | 17 Desember 2026 | Tetapkan React Native untuk kasir dan React untuk dashboard. Perjelas uji perangkat di NFR-06 dan pilihan yang masih terbuka di D-05. |
| 0.3 | 17 Desember 2026 | Tetapkan stack aplikasi dan perjelas peran penyimpanan lokal, database pusat dan cache. |
| 0.4 | 17 Desember 2026 | Selaraskan referensi dengan konsep v0.5 dan format riwayat perubahan. |
| 0.5 | 17 Desember 2026 | Pisahkan stack dan sinkronisasi offline ke dokumen teknis. Pertahankan ID kebutuhan. |
| 0.6 | 17 Desember 2026 | Perinci uji langganan, perubahan paket, kuota dan promo. |
| 0.7 | 17 Desember 2026 | Tambahkan kriteria penerimaan katalog dan penguncian histori. |
| 0.8 | 17 Desember 2026 | Tambahkan INV-06 hingga INV-09 dan catat keputusan D-01 dan D-03. |
| 0.9 | 17 Desember 2026 | Tambahkan PUR-01 hingga PUR-05 dan perluas alokasi biaya serta retur. |
| 0.10 | 17 Desember 2026 | Tambahkan POS-08 hingga POS-14 dan perjelas tutup shift. |
| 0.11 | 17 Desember 2026 | Tambahkan FNB-05 hingga FNB-10 untuk resep, produksi, layanan dan pelaporan. |
| 0.12 | 17 Desember 2026 | Tambahkan PAY-01 hingga PAY-07 dan batas integrasi bank. |
| 0.13 | 17 Desember 2026 | Tambahkan ACC-09 hingga ACC-13 dan acuan pemetaan jurnal. |
| 0.14 | 17 Desember 2026 | Tambah NFR-07 sampai NFR-11 untuk audit, konflik dan pemulihan. |
| 0.15 | 17 Desember 2026 | Tambahkan REP-01 sampai REP-05 untuk pelaporan MVP. |
| 0.16 | 17 Desember 2026 | Sediakan bahasa Inggris dan tema gelap di samping bahasa Indonesia. |
| 0.17 | 19 Desember 2026 | Tambahkan PAY-08 QRIS dinamis dari QRIS milik merchant dengan konfirmasi manual. Persempit batas di luar MVP ke QRIS bank atau aggregator dengan webhook. Tambahkan D-06. |
| 0.18 | 19 Desember 2026 | Izinkan kasbon offline tanpa pemeriksaan limit dengan tinjauan setelah sinkron. Tambahkan POS-15 kelola pelanggan dan D-07 pengingat jatuh tempo. |
| 0.19 | 24 Desember 2026 | Tambahkan izin jual pecahan per satuan pada CAT-02 serta isian jumlah desimal dan nominal pada POS-02. |
| 0.20 | 24 Desember 2026 | Tegaskan pada SaaS-01 bahwa F&B hanya tampil untuk usaha F&B atau campuran dan jenis usaha dapat diganti. |
| 0.21 | 24 Desember 2026 | Tambahkan konsol pengelola platform OPS-01 sampai OPS-06 serta keputusan terbuka D-08. |
| 0.22 | 29 Desember 2026 | Tetapkan empat paket publik, kuota ruang dan akses Free khusus pemilik platform (OPS-07). |
| 0.23 | 29 Desember 2026 | Batasi seluruh konsol ke satu pemilik platform dalam OPS-01. |
| 0.24 | 29 Desember 2026 | Tambahkan pengelolaan akun, pendapatan SaaS, operasi dan privasi log dalam OPS-08 sampai OPS-14. |
| 0.25 | 29 Desember 2026 | Rinci pemindaian kemasan retail di katalog (CAT-02) dan kasir (POS-02). |
| 0.26 | 29 Desember 2026 | Tambahkan barang masuk dari aplikasi kasir dengan izin khusus (INV-01). |
| 0.27 | 30 Desember 2026 | Tetapkan HP-01–09, kuota pemantauan, jualan sendiri dan batas offline per paket. |
| 0.28 | 30 Desember 2026 | Pisahkan pilihan masuk dan izinkan pemilik langsung menjual dari dashboard. |
