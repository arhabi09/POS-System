# Desain teknis QRIS milik merchant

Draft v0.4 · 21 Desember 2026

Rancangan modul 3 untuk [PAY-01, PAY-02, PAY-04, PAY-05, PAY-07 dan PAY-08](prd.md#pembayaran-dan-kas). Acuan layar ada di [Prompt 4](design-prompts.md#prompt-4--pembayaran-qris-merchant-transfer-tempo-kasbon-dan-pelanggan). Struktur data dan batas pencatatan ada di [domain 09](database/09-payments.md#qris-merchant). Implementasi awal memakai gambar atau hasil pindai QRIS statis Owner. GoPay Merchant menjadi prioritas uji. Tidak ada pendaftaran ulang atau kredensial API bank.

### Status implementasi

Server memeriksa data QR, menyimpan payload terenkripsi per versi dan mengirim konfigurasi aktif ke terminal. Atur `QRIS_STORAGE_KEY` di API dengan 32 byte acak dalam hex. Simpan kunci di luar repo dan pertahankan antar-restart. `QRIS_ENABLED_PROFILES` berisi identitas penyedia dari QR yang sudah diuji, dipisahkan koma. Daftar kosong menyembunyikan QRIS dari daftar kasir untuk penerbitan baru.

Kasir memakai batas lokal lima menit untuk uji dan mewajibkan referensi. Versi konfigurasi, waktu terbit dan kedaluwarsa disertakan dalam laporan penjualan. Laporan dengan waktu atau referensi bermasalah ditandai untuk tinjauan. Untuk pembayaran campuran, kasir menentukan bagian QRIS sebelum penerbitan dan mengisi tunai diterima saat konfirmasi. Hanya tunai bersih menambah saldo laci.

Untuk laporan yang terhubung dengan tagihan, verifikator memeriksa dana masuk. Pembayaran kedua dan pembayaran lewat waktu masuk tinjauan. Owner menyelesaikan kewajiban satu kali dengan PIN dan bukti lewat perintah `resolve`. Refund memerlukan pencairan penuh dan rekening tujuan. Pemindahan ke deposit memerlukan pelanggan dan persetujuannya. Jika keranjang batal sebelum ada pesanan server, Owner memilih versi QRIS yang dipindai dan mengirim perintah `cancelled` dengan bukti, nominal dan referensi dari halaman Verifikasi pembayaran. Setelah verifikasi, seluruh nilai masuk kewajiban pelanggan tanpa faktur atau omzet. Rekap harian memakai outlet pada laporan.

[Panduan GoPay Merchant](https://gopay.co.id/bantuan-merchant/pembayaran-qris/cara-menampilkan-kode-qris-di-aplikasi) menjelaskan QR statis dan QR sekali pakai dari aplikasi GoPay. Data simulasi hanya menguji struktur, nominal dan tujuan. Penerimaan hasil konversi oleh aplikasi pembayaran nyata masih harus diuji.

## Batas operasional

Kasir membuat QR berisi nominal tanpa biaya platform, termasuk saat offline. POS tidak mendapat webhook dan tidak bisa mengetahui hasil pemindaian. Kasir atau verifikator harus memeriksa penerimaan sesuai aturan metode. Pencairan ke bank terjadi terpisah.

[Bank Indonesia](https://www.bi.go.id/id/fungsi-utama/sistem-pembayaran/ritel/kanal-layanan/QRIS/default.aspx) membedakan MPM statis dan dinamis berdasarkan pengisian nominal. Penjelasan itu belum menjawab apakah acquirer menerima perubahan payload oleh POS. **D-06 masih terbuka.** Sebelum mengaktifkan penerbitan untuk suatu acquirer, dokumentasikan persetujuan, profil format, contoh uji resmi dan hasil uji pembayaran hingga pencairan. Jika belum tersedia, nonaktifkan penerbitan untuk profil itu dan tawarkan metode lain.

Masa berlaku QR dan penggunaan kode unik juga menunggu D-06. Gunakan durasi yang dikonfigurasi untuk pengujian. Jangan menambahkan kode unik atau membulatkan nominal diam-diam. Dua tagihan bernilai sama dapat menghasilkan QR identik. ID permintaan lokal tidak membuktikan transaksi mana yang dibayar.

## Konfigurasi oleh Owner

1. Owner memilih metode, cakupan outlet dan terminal, akun penerima serta [aturan verifikasi](database/09-payments.md#metode-akun-dan-verifikasi). Setiap metode memiliki konfigurasi sendiri.
2. Web membaca satu QR dari kamera atau gambar. Server memvalidasi ulang payload, menampilkan nama merchant, NMID, kota dan acquirer. Owner mencocokkan identitas dengan data merchant miliknya. Informasi yang terbaca dari QR saja belum membuktikan kepemilikan rekening.
3. Saat mengganti QR, tampilkan identitas lama dan baru, rekening tersamar, jumlah dan total tagihan pending serta perangkat yang belum sinkron. Saat menonaktifkan, tampilkan dampak yang sama. Jangan hapus riwayat.
4. Usulan untuk ketiga tindakan adalah wajib online dan PIN Owner. Server memeriksa izin dan versi yang dilihat Owner. Dalam satu transaksi, simpan perubahan, audit pelaku, waktu, versi lama dan baru serta perubahan untuk sinkronisasi. Jika PIN salah atau versi sudah berubah, pertahankan konfigurasi terakhir dan minta Owner memeriksa ulang.
5. Kirim hanya konfigurasi yang dibutuhkan terminal terdaftar. Lindungi penyimpanan lokal dan berkas bukti sesuai [TDD 14](technical/14-file-storage.md) dan [TDD 16](technical/16-security.md). Jangan catat PIN, payload lengkap, gambar QR atau bukti di log.

## Membuat QR di perangkat

Gunakan kumpulan contoh uji yang sama untuk validator server dan aplikasi Android. Profil acquirer menentukan field wajib, representasi nominal, urutan, panjang, checksum dan perubahan yang diizinkan.

1. Baca payload sebagai rangkaian tag, panjang dan nilai, termasuk struktur bersarang. Periksa batas panjang, field wajib, duplikasi field tunggal, checksum, identitas merchant, negara dan mata uang rupiah. Tolak data rusak atau profil asing dengan pesan “Bukan QRIS valid”. Tolak QR dinamis dengan “QR ini sudah dinamis”. Jangan menimpa nominal yang sudah ada.
2. Ambil nominal bagian QRIS yang positif dan tidak melebihi sisa tagihan. Gunakan desimal eksak. Salin payload statis dari versi metode yang tersinkron. Ubah indikator penerbitan ke dinamis dan masukkan nominal sesuai profil. Pertahankan identitas, data jalur pembayaran dan field lain. Tolak profil yang memerlukan data penerbit yang tidak dapat dibuat offline.
3. Hitung ulang panjang dan checksum sesuai profil. Baca kembali hasilnya dan cocokkan tujuan, nominal dan mata uang. Jika berbeda, hentikan penerbitan. Simpan permintaan dan outbox sebelum menampilkan QR, nama merchant, NMID, nominal serta hitung mundur.
4. Saat aplikasi dibuka ulang, pulihkan permintaan yang sama beserta batas waktu aslinya. Perubahan nominal atau metode mengharuskan penutupan QR lama lebih dulu. Selama ada laporan menunggu verifikasi, tahan penerbitan ulang agar pelanggan tidak diminta membayar dua kali.

## Status QR dan dana

| Peristiwa | Status QR | Dampak pada tagihan |
|---|---|---|
| QR ditampilkan | `active` | Pembayaran pending, struk BELUM LUNAS. |
| Pelanggan melaporkan pembayaran | `reported` | Hentikan tampilan QR. Simpan bukti untuk verifikasi. Berakhirnya hitung mundur tidak membatalkan laporan. |
| Waktu habis tanpa laporan atau pesanan dibatalkan | `expired` atau `cancelled` | Tutup QR di POS. Hanya tagihan terbuka tanpa laporan pending yang dapat meminta QR pengganti. |
| Verifikasi ditolak | `closed` | Simpan alasan. Tagihan tetap terbuka untuk sisa yang belum dibayar. |
| Verifikasi diterima | `closed` | Alokasikan dana satu kali. Cetak LUNAS hanya jika seluruh tagihan tertutup. |

Batas waktu hanya mengatur tampilan dan penerimaan normal di POS. Salinan QR lama mungkin masih bisa dibayar. Gunakan waktu pembayaran yang dapat diverifikasi untuk menilai keterlambatan. Jika waktu atau tujuan meragukan, kirim ke tinjauan. Keterlambatan sinkronisasi saja tidak membuat pembayaran terlambat.

### Pergantian saat ada tagihan aktif

Mengikuti usulan Prompt 4, QR aktif mempertahankan versi lama sampai dibayar, kedaluwarsa atau dibatalkan. Tampilkan “QR ini masih memakai rekening lama”. Laporan tetap diperiksa terhadap tujuan dan aturan asal. Setelah sinkron, gunakan versi baru untuk penerbitan berikut atau tawarkan metode lain bila nonaktif. Metode lain tidak berubah.

Perangkat offline mungkin menerbitkan QR setelah metode diubah di server. Jika saat sinkron versi sudah tidak berlaku pada waktu penerbitan atau urutan waktunya tidak pasti, simpan laporan di antrean tinjau dengan tujuan asli. Jangan memindahkan dana ke akun baru secara otomatis.

## Sinkronisasi dan konfirmasi

- Ikuti [protokol offline](sinkronisasi-offline.md) dan [TDD 10](technical/10-offline-sync.md). Hanya terminal pemilik tagihan yang boleh menerbitkan QR offline selama otorisasi masih berlaku. Usulan transfer kepemilikan memerlukan sinkronisasi terminal lama dan penutupan QR aktif. Indeks server saja tidak dapat mencegah dua perangkat terputus menampilkan QR.
- Simpan perubahan lokal, audit dan outbox dalam satu transaksi SQLite. Kirim pesanan sebelum permintaan QR, lalu laporan dan keputusan. Pertahankan ID setiap peristiwa. Jika dua penerbitan berbenturan, pertahankan permintaan kedua sebagai konflik nonaktif beserta bukti dan kirim ke tinjauan.
- Pada mode kasir, simpan konfirmasi lokal berizin dengan penanda belum sinkron. Pada mode Owner/Admin, kasir hanya mengajukan laporan. Jika verifikasi wajib belum tersedia, pertahankan pending. Server memeriksa kembali tenant, terminal, izin, shift saat transaksi dan aturan versi asal.
- Dalam satu [transaksi server](technical/08-transactions.md), periksa idempotensi, kunci tagihan melalui kontrak penjualan dan kunci permintaan dalam urutan konsisten. Periksa laporan, referensi, sisa tagihan dan keputusan terdahulu. Untuk penerimaan sah, simpan keputusan, pembayaran, alokasi, mutasi perantara, jurnal, audit dan hasil sinkronisasi bersama. Gagal satu langkah membatalkan seluruh transaksi.
- Kirim ulang ID dan isi identik setelah respons hilang untuk memperoleh hasil semula. ID sama dengan isi berbeda menghasilkan konflik. Tolak konfirmasi kedua atas permintaan yang sama. Bedakan pengulangan pesan dari dua transfer nyata.

## Tinjauan dan pembukuan

Tanpa webhook, kasus baru terlihat saat ada laporan, pemeriksaan aplikasi merchant atau rekonsiliasi. Tampilkan tagihan, versi tujuan, waktu, referensi, nominal, bukti dan alasan. Jangan memasangkan transaksi hanya berdasarkan nominal.

| Temuan | Penyelesaian |
|---|---|
| Bukti atau referensi yang sama dikirim lagi | Tautkan ke penerimaan semula tanpa mutasi baru. |
| Pembayaran nyata kedua, setelah batal atau setelah kedaluwarsa | Buat kasus “Kelebihan bayar QRIS”. Setelah dana diverifikasi, catat penerimaan terpisah sebagai kewajiban kepada pelanggan tanpa alokasi ke penjualan. |
| Nominal melebihi sisa tagihan | Alokasikan maksimal sebesar sisa yang sah. Tinjau selisih sebagai kelebihan bayar. |
| Nominal kurang, tujuan berbeda atau referensi tidak meyakinkan | Pertahankan status pending. Verifikator mencocokkan sumber dana dan mencatat keputusan. Sisa tagihan tetap terbuka. |

Selesaikan kewajiban satu kali melalui [refund atau deposit](database/09-payments.md#pembayaran-alokasi-dan-deposit). Deposit memerlukan pelanggan teridentifikasi dan persetujuannya. Simpan bukti penyelesaian dan pelaku. Tidak ada kembalian otomatis dari laci.

Contoh setelah penyerahan barang, tagihan Rp150.000 dibayar Rp50.000 tunai dan Rp100.000 QRIS. Laci bertambah Rp50.000. Setelah konfirmasi, Rp100.000 masuk perantara QRIS dan menutup sisa piutang. Saat cair, pindahkan saldo perantara ke bank dan catat biaya aktual sesuai [PAY-04 dan PAY-05](database/09-payments.md#pencairan-dan-rekonsiliasi) serta [jurnal domain 10](database/10-accounting.md). Pencairan dan impor ulang tidak menambah omzet.

## Uji penerimaan teknis

| Skenario | Hasil yang diperiksa |
|---|---|
| PAY-08 · QR rusak, sudah dinamis, profil belum disetujui, PIN salah | Tidak ada perubahan versi aktif atau QR baru yang dapat dipakai. |
| PAY-08 · QR valid dan pembayaran campuran | Pemindai uji membaca tujuan yang sama dan hanya nominal bagian QRIS. Buka ulang aplikasi tanpa memperpanjang waktu. |
| PAY-01 · Kasir mencoba memverifikasi metode Owner | Ditolak meski bukti diunggah. Konfirmasi berizin yang dikirim tiga kali menghasilkan satu penerimaan. |
| PAY-08 · Ganti dan nonaktifkan saat satu terminal offline | QR lama tetap terlacak. Penerbitan baru sesudah sinkron mengikuti konfigurasi terakhir. Konflik masuk tinjauan. |
| PAY-02 · Dua pembayaran nyata dan satu pengiriman ulang | Satu pelunasan, satu kewajiban dan satu penyelesaian yang dapat diaudit. |
| PAY-04, PAY-05 · Pencairan parsial dan impor berulang | Saldo perantara, biaya dan bank cocok dengan laporan tanpa jurnal ganda. |
| PAY-07 · Refund melebihi sisa atau tanpa persetujuan | Ditolak tanpa perubahan saldo. |

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 21 Desember 2026 | Susun desain QRIS merchant, penerbitan offline, verifikasi, tinjauan dan pengujian. |
| 0.2 | 21 Desember 2026 | Catat sumber QR statis milik Owner, profil uji dan batas implementasi. |
| 0.3 | 21 Desember 2026 | Catat pembayaran campuran dan penyelesaian laporan terverifikasi. |
| 0.4 | 21 Desember 2026 | Tambahkan laporan QRIS setelah keranjang batal tanpa membuat faktur. |
