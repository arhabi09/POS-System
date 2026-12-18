# Rancangan penjualan kasir inti

Draft v0.2 · 18 Desember 2026

Rancangan ini mencakup modul 1 di [roadmap](../../roadmap.md): POS-01 sampai POS-06, POS-08, POS-10, POS-14 dan sisa INV-06 di [PRD](../../prd.md). Kebutuhan dan kriteria penerimaan tetap di PRD. Aturan domain mengacu ke [domain 07](../../database/07-sales.md), [domain 09](../../database/09-payments.md) dan [domain 10](../../database/10-accounting.md). Protokol mengacu ke [TDD 10](../../technical/10-offline-sync.md) dan data lokal ke [TDD 12](../../technical/12-mobile.md#data-lokal).

## Tujuan

Kasir Android dapat berjualan nyata: membuka shift, mengisi keranjang, menerima uang tunai, menerbitkan nomor struk dan menutup shift. Setiap penjualan memotong stok Toko, mencatat kas dan membentuk jurnal penjualan serta HPP secara otomatis. Pemilik melihat hasilnya di dashboard.

**Bukan tujuan modul ini:** QRIS, transfer, EDC, dompet digital, tempo dan kasbon (modul 3), penjualan tanpa koneksi lebih dari sekejap (modul 2), F&B, promo beli X gratis Y dan voucher.

**Anti-tujuan:** penjualan yang tercatat dua kali, stok atau jurnal yang tidak cocok dengan struk, dan alur jual yang harus dirombak saat modul offline masuk.

## Pendekatan

| Pendekatan | Untung | Rugi |
|---|---|---|
| Online dulu: Android memanggil API penjualan langsung | Paling cepat dibangun | Modul 2 harus merombak alur jual, nomor struk dan idempotensi |
| **Simpan lokal dulu (dipilih)** | Sesuai TDD 10 dan TDD 12. Modul 2 tinggal menambah katalog lokal, antrean ulang dan pemantauan | PR pertama lebih besar karena butuh SQLite lokal dan endpoint push |
| Hybrid: online untuk penjualan, lokal hanya untuk antrean gagal | Lebih kecil dari lokal penuh | Dua jalur penyimpanan yang harus dijaga sama |

Pengguna memilih **simpan lokal dulu**.

## Alur

1. Kasir masuk dengan PIN. Bila belum ada shift terbuka untuk terminal itu, layar meminta kas awal.
2. Kasir mencari atau memindai barang, memilih satuan dan jumlah. Harga diambil dari server lewat cek harga yang sudah ada, termasuk harga grosir yang berubah mengikuti jumlah. Panel stok Toko dan Gudang tetap tersedia per baris.
3. Kasir dapat memberi diskon per baris lalu diskon transaksi, nominal atau persen. Keranjang menampilkan subtotal, diskon, biaya layanan, pajak dan total.
4. Kasir menerima uang tunai, sistem menghitung kembalian. Penjualan, baris, pembayaran, struk dan event outbox disimpan dalam satu transaksi SQLite, lalu langsung dikirim ke server.
5. Struk tampil di layar dengan nomor final. Cetak dan bagikan ada di PR B.
6. Kas masuk dan keluar dicatat dengan alasan. Saat tutup shift, kasir mengisi jumlah fisik per pecahan sebelum melihat kas seharusnya. Ringkasan menampilkan kas awal, penjualan tunai, kas masuk dan keluar, kas seharusnya, fisik, selisih, void dan refund.

## Pembagian PR

- **PR A:** shift buka dan tutup, kas masuk dan keluar, keranjang dengan diskon, biaya layanan dan pajak, pembayaran tunai, nomor struk, penyimpanan lokal, push ke server, potong stok, jurnal penjualan dan HPP, ringkasan di dashboard.
- **PR B:** parkir dan pulihkan keranjang (POS-08), void dan refund dengan persetujuan (POS-06), item insidental dan ubah harga berizin (POS-10), serah terima shift dan tutup paksa (POS-14), cetak 58/80 mm dan bagikan struk (POS-05), permintaan Gudang dari keranjang (sisa INV-06).

## Keputusan rinci

### Perangkat

- Basis data lokal memakai `expo-sqlite` dengan SQLCipher sesuai TDD 12. Kunci dibuat acak dan disimpan oleh modul native `Terminal` yang sudah menyimpan kunci perangkat. Satu berkas per tenant. Migrasi lokal berjalan sebelum kasir bisa bertransaksi.
- Tabel lokal minimal: `shifts`, `cash_movements`, `sales`, `sale_items`, `sale_payments`, `receipt_sequence` dan `local_outbox`.
- ID memakai UUID v7 dibuat di perangkat. Nomor struk `<kode outlet>-<kode terminal>-<YYMMDD>-<urutan 4 digit>`. Urutan per terminal per tanggal bisnis, disimpan lokal dan tidak pernah dipakai ulang, termasuk setelah transaksi gagal dikirim.
- Perhitungan keranjang memakai `@pos/business-logic` agar perangkat dan server memberi hasil yang sama. Aturan: harga satuan × jumlah, diskon baris, lalu diskon transaksi dialokasikan proporsional ke baris dengan sisa pembulatan di baris terakhir, lalu biaya layanan dari subtotal setelah diskon, lalu pajak dari subtotal setelah diskon ditambah biaya layanan. Nominal akhir dibulatkan ke rupiah, setengah ke atas (NFR-05). Total negatif ditolak. Bila harga sudah termasuk pajak, pajak = bersih × tarif / (100 + tarif), biaya layanan dihitung dari bersih tanpa pajak, dan pajak dihitung pada total lalu dialokasikan ke baris dengan sisa pada baris terakhir.
- Indikator di layar kasir menampilkan jumlah event tertunda dan gagal. Pengiriman otomatis setelah setiap transaksi dan saat kasir menekan tombol kirim. Antrean otomatis berkala dan pemulihan setelah restart dirampungkan di modul 2, tetapi data sudah tahan restart sejak PR A.

### Server

- `POST /v1/sync/push` di modul `sync` sesuai format TDD 10, dengan token kasir dan `X-Device-Id`. Idempotensi `(tenant_id, eventId)` dengan `payloadHash`. Hash berbeda menjadi `conflict`. Setiap event diproses dalam transaksi sendiri.
- Event PR A: `shift.opened`, `cash.moved`, `sales.order.completed`, `shift.closed`. `sales.order.completed` bergantung pada `shift.opened`.
- Modul `sales` menyimpan shift, pesanan, baris, diskon, pajak, biaya layanan, struk dan alokasi pembayaran sesuai rancangan tabel domain 07. Modul `payment` dan `cash-management` menyimpan pembayaran tunai dan pergerakan kas laci sesuai domain 09.
- Server menghitung ulang total dengan `@pos/business-logic`. Selisih aritmetika menjadi `rejected`. Harga satuan disimpan sesuai perangkat. Bila berbeda dari harga server pada `occurredAt`, transaksi tetap diterima dan ditandai untuk ditinjau, karena perangkat offline di modul 2 boleh memakai harga tersinkron terakhir.
- Stok Toko dipotong lewat `applyStock` dengan aksi jual baru (`sale`) per baris dalam satuan dasar. Perangkat memeriksa stok sebelum pembayaran dan memblokir bila kurang. Bila stok ternyata kurang saat event tiba di server, penjualan, kas dan jurnal tetap diposting, stok Toko boleh minus dan penjualan ditandai `stock_short` untuk ditinjau (keputusan pengguna, opsi A). Kebijakan `allow` dan persetujuan dari INV-05 masuk modul 2.
- Jurnal: Dr 1101 Kas, Cr 4101 Penjualan, Cr 2102 PPN keluaran, Cr 4102 Pendapatan layanan. HPP Dr 5101, Cr 1104 untuk aksi `sale`. Kode 5101 mengikuti templat di kode. Akun 2102 dan 4102 ditambahkan ke templat dan ke tenant yang sudah ada. Kas laci langsung ke 1101. Kas masuk dan keluar shift: Dr/Cr 1101 dengan lawan 6101 sementara. Kunci unik per sumber mencegah jurnal ganda.
- Tanggal bisnis = tanggal Asia/Jakarta saat shift dibuka. Semua event shift memakai tanggal itu, termasuk yang lewat tengah malam.
- Nomor struk unik di server. Saat basis data lokal baru dibuat, perangkat mengambil urutan terakhir terminal dari server.
- Shift milik terminal. Setiap penjualan mencatat kasir yang login. Kasir mana pun dengan `cash.record` boleh menutup shift. Serah terima formal di PR B.
- Harga satuan yang berbeda dari harga server pada `occurredAt` (termasuk grosir dan konversi satuan) dan diskon di atas batas outlet ditandai `price_review` tanpa ditolak. Layar tinjau belum ada di PR A.

### Pengaturan

- Pajak dan biaya layanan per outlet, persen, default nol, dengan pilihan harga sudah termasuk pajak atau belum. Diatur pemilik di dashboard.
- Pecahan kas memakai rupiah kertas dan logam yang beredar. Toleransi selisih shift diatur di PR B bersama persetujuan.

### Izin

`sales.create` untuk berjualan, `cash.record` untuk kas masuk dan keluar serta buka dan tutup shift. Diskon baris dan transaksi di PR A dibatasi persentase maksimum per outlet, default 0 yang berarti hanya pemilik atau Admin. Persetujuan dengan PIN untuk melampaui batas masuk PR B.

## Verifikasi

- Contoh PRD: satu dus isi 12 memotong 12 unit varian yang tepat. Harga grosir berlaku di ambang dan kembali normal saat jumlah dikurangi. Diskon transaksi teralokasi proporsional dan jumlahnya sama dengan total.
- NFR-02: push yang sama dikirim ulang tiga kali setelah server commit, hanya satu penjualan, pembayaran, mutasi dan jurnal terbentuk.
- Isi berbeda dengan `eventId` sama menjadi `conflict`. Penjualan di periode tertutup tidak membentuk jurnal.
- Tutup shift: kas seharusnya = kas awal + tunai diterima − kembalian + kas masuk − kas keluar. Nontunai tidak menambah laci.
- Uji unit `@pos/business-logic` dipakai bersama oleh perangkat dan server.

## Keputusan pembuat

Keputusan berikut dibuat perancang tanpa ditanyakan dan dapat dikoreksi: rumus pajak termasuk harga, kode akun 2102 dan 4102, tanggal bisnis shift, sumber urutan struk, kepemilikan shift, penandaan harga dan diskon.

## Diserahkan ke pembuat

Struktur file, nama tabel lokal selain yang disebut, tata letak layar mengikuti pola layar kasir yang ada, dan detail format respons di luar TDD 10.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Usulkan cakupan, pendekatan simpan lokal, pembagian PR dan keputusan rinci penjualan inti. |
| 0.2 | 18 Desember 2026 | Catat jawaban pemeriksaan pembuat, opsi A untuk stok kurang dan keputusan perancang. |
