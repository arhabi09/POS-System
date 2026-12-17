# PRD — POS UMKM

Draft v0.5 · 17 Desember 2026 · [Konsep produk](konsep-produk.md)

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
| SaaS-01 | Daftar dan siapkan usaha | Owner memilih paket, membuat outlet dan gudang, memilih retail, F&B atau keduanya, lalu mengundang staf. Mengaktifkan segmen kedua mempertahankan data lama. |
| SaaS-02 | Pisahkan data setiap usaha | Pengguna usaha A tidak dapat membuka struk, laporan, berkas ekspor atau data lokal B melalui pencarian, tautan langsung maupun pergantian akun. Uji dengan SKU yang sama di dua usaha. |
| SaaS-03 | Kelola langganan | Owner melihat tagihan, jatuh tempo dan riwayat bayar. Pembayaran terkonfirmasi mengaktifkan paket sekali meski konfirmasi diterima ulang. Tagihan aplikasi tidak masuk omzet toko. |
| SaaS-04 | Tangani keterlambatan | Setelah peringatan dan masa tenggang, blokir penjualan baru saat status diketahui perangkat. Izinkan sinkronisasi struk lama dan ekspor Owner. Setelah perpanjangan, akses kembali tanpa kehilangan data. |
| SaaS-05 | Impor data awal | Pratinjau impor Excel menandai barcode ganda dan satuan tidak valid per baris. Pengguna dapat memperbaiki berkas sebelum konfirmasi. Impor stok awal hanya membukukan persediaan sekali. |

### Kasir dan retail

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| POS-01 | Buka dan tutup shift | Kasir mengisi kas awal dan mencatat kas masuk atau keluar dengan alasan. Saat tutup, tampilkan kas seharusnya, jumlah fisik, selisih, void, refund dan total per metode. Pembayaran nontunai tidak menambah laci. |
| POS-02 | Jual barang per varian dan satuan | Cari nama, kategori atau pindai barcode kamera maupun scanner. Satu dus isi 12 mengurangi 12 unit varian yang tepat. Harga grosir berlaku saat ambang tercapai dan kembali normal jika jumlah dikurangi. |
| POS-03 | Hitung keranjang | Tampilkan subtotal, diskon item lalu diskon transaksi, biaya layanan, pajak terkonfigurasi dan total. Alokasikan diskon transaksi secara proporsional ke baris untuk retur. Tolak total negatif. |
| POS-04 | Terima pembayaran | Dukung tunai, QRIS manual, EDC, transfer, dompet digital dan kombinasi. Tagihan Rp100.000 dengan QRIS terkonfirmasi Rp60.000 dan uang tunai Rp50.000 menghasilkan kembalian Rp10.000. Pembayaran kurang tetap terbuka kecuali dijadikan piutang. |
| POS-05 | Serahkan struk | Setelah transaksi tersimpan, kasir dapat mencetak 58/80 mm atau membagikan struk lewat WhatsApp. Jika printer gagal, cetak ulang dengan nomor sama tanpa mengulang penjualan. |
| POS-06 | Batalkan atau kembalikan transaksi | Void sebelum pembayaran membatalkan pesanan. Setelah pembayaran, refund merujuk struk dan jumlah yang belum diretur. Wajib persetujuan dan alasan. Barang layak jual kembali dengan HPP asli. Makanan yang sudah dikonsumsi tidak menambah stok bahan. |
| POS-07 | Penjualan tempo | Wajib pilih pelanggan dan jatuh tempo. Pembayaran sebagian mengurangi saldo tagihan. Pelunasan memperbarui umur piutang tanpa mengakui omzet kedua kali. |

### F&B

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| FNB-01 | Kelola menu dan resep | Simpan bahan dalam satuan dasar dan konversi pembelian. Resep 18 g dengan extra shot 9 g memakai 27 g. Perubahan resep besok tidak mengubah struk kemarin. |
| FNB-02 | Teruskan pesanan ke dapur | Pilih makan di tempat dengan meja, bungkus atau ojol manual. Simpan tagihan terbuka. Tiket dapur memuat catatan dan modifier. Penambahan pesanan hanya mencetak item baru. |
| FNB-03 | Pisahkan tagihan | Kasir membagi item ke beberapa tagihan. Satu item tidak bisa ditagih dua kali. Jumlah seluruh tagihan sama dengan total awal. Meja bebas setelah semua bagian selesai. |
| FNB-04 | Bedakan racikan dan produksi | Racikan memotong bahan saat penjualan final. Produksi 50 roti mengurangi bahan saat produksi selesai dan menambah 50 roti. Penjualan satu roti hanya mengurangi stok roti. Bahan terpakai untuk pesanan batal dicatat sebagai limbah. |

### Pembelian, gudang dan HPP

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| INV-01 | Terima pembelian | Catat supplier, faktur, barang diterima, bonus, ongkir serta tunai atau tempo. Faktur yang sama dari supplier yang sama tidak bisa dibukukan dua kali. Pembelian tempo membentuk utang dan jadwal pembayaran. |
| INV-02 | Hitung biaya persediaan | Gunakan rata-rata bergerak per SKU per gudang. Bagi ongkir menurut nilai bersih baris, atau kuantitas bila seluruh nilai nol. Bonus menambah jumlah tanpa menambah harga beli. Lihat uji A. |
| INV-03 | Telusuri dan koreksi stok | Kartu stok menampilkan saldo awal, mutasi, dokumen dan saldo akhir. Opname 18 unit terhadap catatan 20 memerlukan alasan dan persetujuan sebelum mencatat kehilangan dua unit beserta jurnalnya. |
| INV-04 | Retur ke supplier | Hubungkan ke penerimaan asal, batasi jumlah tersisa, gunakan harga beli asal dan kurangi utang atau catat pengembalian dana. Selisih nilai persediaan harus dapat ditelusuri. |
| INV-05 | Tangani transaksi terlambat | Blokir penjualan melebihi stok lokal secara bawaan. Konflik antarperangkat setelah sinkron tetap menyimpan penjualan dan menandai HPP sementara. Hitung ulang sejak penerimaan mundur pada periode terbuka. Tahan tutup buku sampai konflik selesai. |

### Pembukuan dan laporan

| ID | Kebutuhan | Kriteria penerimaan |
|---|---|---|
| ACC-01 | Siapkan daftar akun dan saldo awal | Sediakan templat akun yang dapat ditambah. Cocokkan rincian stok, kas, bank, aset, utang dan piutang dengan saldo buku besar. Tolak saldo pembukaan jika debit dan kredit berbeda. |
| ACC-02 | Buat jurnal otomatis | Terapkan [pemetaan transaksi](konsep-produk.md#71-pemetaan-transaksi--jurnal). Setiap jurnal seimbang, memiliki referensi unik ke sumber dan tidak bisa diedit langsung. Koreksi menghasilkan pembalik yang dapat ditelusuri. |
| ACC-03 | Kelola kas dan bank | Catat pengeluaran, pemasukan lain, transfer, modal dan prive. Transfer antar rekening tidak mengubah laba. Cocokkan pencairan QRIS bruto Rp100.000 dengan bank Rp99.300 dan biaya Rp700 hingga saldo perantara nol. |
| ACC-04 | Kelola utang dan piutang | Laporan umur tagihan dapat difilter per pihak dan jatuh tempo. Total sisa setelah cicilan dan retur sama dengan akun kontrol pada tanggal laporan. |
| ACC-05 | Jurnal umum dan aset tetap | Pengguna berizin memasukkan penyesuaian seimbang dan jurnal pembalik. Aset Rp12 juta tanpa nilai sisa selama 12 bulan menghasilkan penyusutan garis lurus Rp1 juta per bulan penuh, sekali per periode. |
| ACC-06 | Sajikan laporan keuangan | Tampilkan buku besar, neraca saldo, laba rugi, neraca, arus kas, perubahan ekuitas dan catatan atas laporan keuangan. Filter periode, telusuri angka ke jurnal dan ekspor. Aset sama dengan liabilitas ditambah ekuitas. Kas akhir sesuai neraca. |
| ACC-07 | Tutup dan buka kembali periode | Cek shift, perangkat belum sinkron, konflik stok, rekonsiliasi dan jurnal penyesuaian. Tampilkan penghambat. Setelah dikunci, tolak perubahan bertanggal periode itu. Hanya Owner bisa membuka dengan alasan tercatat. |
| ACC-08 | Pantau operasi | Owner dapat memfilter penjualan, margin per produk atau menu, stok dan shift menurut tanggal. Penjualan bersih dan HPP sesuai buku besar untuk periode yang sama. Tandai hasil sementara jika ada data belum sinkron. |

## 4. Persyaratan lintas modul

| ID | Kriteria penerimaan |
|---|---|
| NFR-01 | Kasir Android yang sudah login dapat berjualan tunai selama 24 jam tanpa internet. Keranjang tersimpan dan antrean transaksi bertahan setelah aplikasi dimulai ulang. Tampilkan jumlah tertunda, gagal dan waktu sinkron terakhir. Pembayaran yang perlu verifikasi daring tidak otomatis dianggap lunas. |
| NFR-02 | Gunakan ID transaksi unik lintas perangkat. Putuskan jaringan setelah server menyimpan transaksi, lalu kirim ulang tiga kali. Hanya satu penjualan, satu rangkaian mutasi dan satu rangkaian jurnal yang terbentuk. Kegagalan sebagian harus dapat dipulihkan. |
| NFR-03 | Pada Android 8 RAM 2 GB dengan 10.000 SKU, ukur 100 transaksi setelah katalog dimuat. Persentil ke-95 penambahan item di bawah 200 ms dan penyimpanan pembayaran lokal di bawah 2 detik, di luar printer dan layanan eksternal. |
| NFR-04 | Enkripsi data tersimpan dan saat dikirim. Uji pencabutan akses, pembatasan PIN, ekspor dan penghapusan atau anonimisasi profil pelanggan tanpa merusak jurnal. Cadangkan setiap hari dan uji pemulihan ke lingkungan terisolasi sebelum pilot. |
| NFR-05 | Gunakan desimal untuk nominal dan kuantitas. Pertahankan presisi biaya rata-rata sebelum pembukuan. Bulatkan nominal akhir ke rupiah terdekat, setengah ke atas. Alokasikan sisa pembulatan ke baris terakhir agar struk, stok dan jurnal cocok. |
| NFR-06 | Antarmuka berbahasa Indonesia, kasir di Android dan dashboard di web. Pada perangkat pilot, pindai barcode, cetak struk lewat Bluetooth dan USB, buka laci kas dan kirim tiket dapur. Putuskan lalu sambungkan kembali printer. Cetak ulang harus mempertahankan nomor struk tanpa membuat transaksi baru. |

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

**C. Perangkat offline saat akhir bulan**

1. Buka shift dengan Rp200.000. Jual tunai Rp90.000 saat offline dan catat biaya laci Rp10.000. Tutup shift dengan fisik Rp275.000. Kas seharusnya Rp280.000 dan selisih kurang Rp5.000.
2. Pastikan Owner belum bisa mengunci bulan. Sambungkan perangkat, ulangi sinkronisasi dan periksa transaksi tidak ganda.
3. Setelah selisih disetujui dan dijurnal, rekonsiliasi selesai serta semua perangkat sinkron, kunci bulan. Pastikan pembelian mundur ditolak dan laporan tetap sama.

## 6. Batas rilis dan kelulusan pilot

- **Di luar MVP** — multi-outlet, transfer antargudang, FIFO, pelacakan kedaluwarsa per lot, layar dapur digital, PO, loyalitas, QRIS dinamis, integrasi marketplace dan ojol, pelaporan pajak otomatis, payroll, iOS dan desktop khusus.
- **Sebelum pilot** — semua kriteria bagian 3–5 lulus, pemulihan cadangan terbukti, dan akuntan meninjau pemetaan jurnal serta format laporan. Simpan bukti hasil uji per ID di issue terkait.
- **Sebelum rilis umum** — capai target bagian 1. Tunda rilis jika ada akses lintas usaha, transaksi hilang atau ganda, jurnal tidak seimbang, atau selisih stok dan laporan yang belum dijelaskan.

## 7. Keputusan terbuka

| ID | Usulan sementara | Perlu diputuskan |
|---|---|---|
| D-01 | Satu outlet dan satu gudang per usaha, mode campuran aktif | Batas paket dan kebutuhan cabang pengguna pilot |
| D-02 | Langganan per usaha | Harga, masa uji coba, tenggang, cara bayar, retensi data dan akses offline saat paket kedaluwarsa |
| D-03 | Moving Average per gudang, stok minus diblokir secara lokal | Kebutuhan FIFO dan pengecualian stok minus |
| D-04 | QRIS manual dan konfigurasi pajak per usaha | Kebutuhan PKP, dasar pengenaan, pembulatan serta peninjauan standar laporan oleh akuntan |
| D-05 | Uji perangkat pilot sesuai NFR-01, NFR-03 dan NFR-06 | Model perangkat, tim, pengguna pilot dan jadwal rilis |

## 8. Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Draft awal berdasarkan konsep v0.2. Mencakup SaaS, retail, F&B dan pembukuan lengkap. |
| 0.2 | 17 Desember 2026 | Tetapkan React Native untuk kasir dan React untuk dashboard. Perjelas uji perangkat di NFR-06 dan pilihan yang masih terbuka di D-05. |
| 0.3 | 17 Desember 2026 | Tetapkan stack aplikasi dan perjelas peran penyimpanan lokal, database pusat dan cache. |
| 0.4 | 17 Desember 2026 | Selaraskan referensi dengan konsep v0.5 dan format riwayat perubahan. |
| 0.5 | 17 Desember 2026 | Pisahkan stack dan sinkronisasi offline ke dokumen teknis. Pertahankan ID kebutuhan. |
