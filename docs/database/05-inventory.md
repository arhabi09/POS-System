# 05 — Inventori dan gudang

Draft v0.6 · 23 Desember 2026

Keputusan MVP berlaku untuk semua paket termasuk Starter. Satu outlet memiliki satu gudang untuk perhitungan nilai persediaan dengan dua lokasi fisik otomatis, **Toko** dan **Gudang**. Gudang fisik dapat berada di kios atau lantai berbeda. Karyawan melihat nama lokasi, alamat atau petunjuk akses dan, bila diisi, rak dan bin. Saldo kedua lokasi selalu terpisah.

## Implementasi awal

Bagian ini mencatat cakupan yang sudah dibangun untuk INV-03 dan INV-06 sampai INV-09 di [PRD](../prd.md). Rancangan di bawahnya tetap menjadi acuan pengembangan lanjutan.

- **Tabel.** `inventory.inventory_balances` menyimpan fisik, reservasi, rusak, minimum, target, rak dan bin per gudang, lokasi (`store` atau `warehouse`) dan varian. `inventory.stock_assets` menyimpan nilai persediaan dan jumlah dalam perjalanan per varian per gudang. `inventory.stock_documents` menyimpan permintaan pindah, reservasi dan observasi opname yang masih `pending` atau `sent`. `inventory.stock_movements` adalah ledger yang hanya bisa ditambah, memuat saldo sebelum, perubahan fisik, reservasi, rusak, transit dan nilai.
- **Aksi.** `POST /v1/inventory` menerima maksimal 500 aksi untuk satu outlet dalam satu transaksi: `opening`, `in`, `out`, `damage`, `restore`, `reserve`, `request`, `cancel`, `send`, `receive`, `count`, `approve`, `reject` dan `rules`. `requestId` dari klien menjadi ID mutasi atau dokumen. Pengiriman ulang dengan isi sama tidak menggandakan dampak, sedangkan ID sama dengan isi berbeda ditolak 409. Saldo dan nilai dikunci per varian dengan `FOR UPDATE` sesuai [TDD 08](../technical/08-transactions.md).
- **Perpindahan.** `request` dicatat pada lokasi sumber dan menahan stok sumber. `send` melepas reservasi, mengurangi sumber dan menambah transit. `receive` boleh sebagian dan tidak melebihi sisa. `cancel` hanya untuk dokumen yang belum dikirim. Pengaju boleh membatalkan miliknya sendiri, dokumen orang lain memerlukan `inventory.adjust`. Contoh tabel di atas dari 53 unit menghasilkan transit 2 dan nilai tetap.
- **Saran isi ulang.** Lokasi ditandai rendah bila target lebih dari nol dan stok tersedia tidak melebihi minimum. Saran sama dengan target dikurangi stok tersedia dan kiriman masuk yang belum diterima, dibatasi stok tersedia di lokasi lawan.
- **Valuasi.** Moving Average per varian per gudang. Penambahan dengan biaya memakai biaya tersebut. Pengurangan dan penambahan tanpa biaya memakai rata-rata saat itu, sehingga penambahan pertama wajib berbiaya. Nilai dibulatkan ke rupiah. Perpindahan internal tidak mengubah nilai.
- **Opname.** `count` menyimpan fisik dan saldo acuan saat dihitung dalam satu `batch`. Hanya satu observasi tertunda per varian dan lokasi. `approve` menerapkan selisih terhadap saldo terkini sehingga contoh 20 → 16 di atas terpenuhi. Penghitung tidak boleh menyetujui observasinya sendiri kecuali pemilik.
- **Jurnal.** Setiap mutasi bernilai tidak nol langsung diposting lewat `postStockJournal`. Lihat [domain 10](10-accounting.md#implementasi-awal). Mutasi pada periode tertutup ditolak.
- **Bacaan.** `GET /v1/inventory/:outlet` mengembalikan saldo kedua lokasi, total, transit dan dokumen aktif. `GET /v1/inventory/:outlet/:variant` mengembalikan kartu stok. Nilai, biaya rata-rata dan referensi jurnal hanya tampil dengan `products.view_cost`.
- **Penjualan.** Modul penjualan memakai aksi internal `sale` yang tidak tersedia di API stok. Aksi ini memerlukan `sales.create`, melewati varian tanpa pelacakan stok, memakai tanggal bisnis shift dan boleh membuat stok Toko minus. Baris yang kurang ditandai `stock_short` pada pesanan. Nilai keluar dibatasi nilai persediaan tersisa sehingga kuantitas minus bernilai nol sampai barang berikutnya diterima dan [HPP dihitung ulang](#koreksi-hpp).
- **Kebijakan stok minus (INV-05).** `sales.settings.stock_policy`: `block` (bawaan) menolak pembayaran saat stok Toko kurang, `allow` melanjutkan, `allow_with_approval` meminta persetujuan supervisor (aksi `stock`) yang dicatat di `sales.orders.stock_approval`. Perangkat menerapkan kebijakan terakhir yang tersimpan; server tetap memposting dan menandai `stock_short`. Persetujuan memerlukan koneksi, jadi outlet dengan sinyal buruk sebaiknya memakai `allow`.
- **Retur penjualan.** Aksi internal `return` menambah stok Toko dengan HPP asli per unit dari mutasi jual. Barang rusak menambah fisik sekaligus jumlah rusak sehingga tidak tersedia untuk dijual.
- **Kasir Android.** `POST /v1/identity/cashier/inventory` membaca stok satu varian di outlet perangkat dan hanya menerima `request`, `receive` dan `cancel`. Lihat [TDD 12](../technical/12-mobile.md#stok-di-kasir).
- **Belum tercakup.** Penawaran permintaan dari keranjang, kebijakan stok minus, sinkronisasi offline, rak sebagai sublokasi, blind count yang menyembunyikan saldo dari penghitung di API dan tabel penyesuaian terpisah.

## Alur kasir dan pengisian ulang

1. Kasir melihat stok tersedia per lokasi dan total fisik tanpa melihat harga modal. Untuk pesanan 10 unit dengan 5 di Toko dan 48 di Gudang, tawarkan permintaan 5 unit dari keranjang. Stok Gudang belum boleh langsung dijual dari Toko.
2. Petugas melihat lokasi dan rak sumber. Reservasi mengurangi ketersediaan tanpa mengubah stok fisik. Jika permintaan dibatalkan sebelum dikirim, lepaskan reservasi.
3. Saat dikirim, lepaskan reservasi sumber, kurangi saldo lokasi asal dan tambahkan jumlah yang sama ke dalam perjalanan. Saat diterima, pindahkan hanya jumlah yang dikonfirmasi ke lokasi tujuan. Sisa kiriman tetap terlacak.
4. Kasir melanjutkan transaksi setelah barang diterima. Catat pengaju, pengirim, penerima, waktu, jumlah, lokasi dan referensi keranjang. Dukung juga perpindahan balik dari Toko ke Gudang dengan izin lokasi tujuan.
5. Tampilkan peringatan saat stok tersedia mencapai minimum. Contoh minimum 10, target 30 dan tersedia 5 menghasilkan saran 25 unit. Usulan rumus mengurangi kiriman dan permintaan aktif yang belum diterima satu kali lalu membatasi saran sesuai stok sumber yang tersedia.

| Tahap | Toko | Gudang | Dalam perjalanan | Total milik usaha |
|---|---:|---:|---:|---:|
| Sebelum permintaan | 5 | 48 | 0 | 53 |
| Kirim 5 | 5 | 43 | 5 | 53 |
| Terima 3 | 8 | 43 | 2 | 53 |
| Terima sisa 2 | 10 | 43 | 0 | 53 |
| Jual 10 | 0 | 43 | 0 | 43 |

Perpindahan internal tidak mengubah HPP, nilai total persediaan atau laba. Permintaan belum dikirim tidak menambah stok tujuan. Saat offline, tunjukkan waktu sinkron terakhir. Usulan awal adalah menyimpan permintaan sebagai tertunda sampai ada konfirmasi perangkat tujuan.

## Saldo dan kartu stok

Ikuti [konvensi database](conventions.md) dan satuan dasar [varian](04-catalog.md). Saldo fisik dihitung per tenant, gudang valuasi, lokasi dan varian. Jika rak menjadi sublokasi stok, jumlahkan hanya lokasi terbawah agar stok induk tidak terhitung ganda.

- `on_hand` mencakup stok rusak yang masih disimpan. `available = on_hand - reserved - damaged` untuk lokasi jual. Stok rusak dan reservasi tidak tumpang tindih. Barang di area penerimaan atau karantina belum tersedia untuk dijual.
- Stok dalam perjalanan disimpan terpisah dan masuk total usaha tepat sekali. Kasir memakai sumber Toko secara default. Bahan resep dapat bersumber dari dapur yang dikonfigurasi.
- Reservasi open bill dilepas saat pembatalan atau dikonversi menjadi konsumsi saat transaksi selesai. Bahan yang sudah terpakai dan tidak bisa dikembalikan dicatat sebagai limbah.
- Ledger mutasi bersifat immutable. Catat perubahan fisik, status rusak dan transit. Tautkan mutasi pembalik ke mutasi asal. Saldo cepat dapat dibangun ulang dari ledger dan reservasi aktif. Simpan perubahan saldo dan mutasi secara atomik. Pengiriman ulang dokumen tidak boleh menggandakan dampaknya.

## Valuasi dan konflik

Moving Average berlaku per varian per gudang valuasi sejak MVP. Sepuluh unit @Rp10.000 ditambah 20 unit @Rp13.000 menghasilkan Rp360.000 untuk 30 unit. Setelah menjual lima unit, HPP Rp60.000 dan nilai tersisa Rp300.000. Perubahan metode setelah transaksi memerlukan migrasi khusus dan rekonsiliasi dengan jurnal.

Owner memilih `block` (default), `allow` atau `allow_with_approval` dengan persetujuan supervisor untuk stok minus. Jika dua perangkat offline menjual unit terakhir, simpan kedua struk, tandai konflik dan HPP sementara, lalu blokir tutup buku. Jangan menganggap modal nol jika harga terakhir belum tersedia. Setelah rekonsiliasi, hitung ulang otomatis sejak transaksi terdampak dalam periode terbuka. Catat selisih biaya dan jurnal koreksi tanpa mengubah mutasi lama. Tolak input mundur ke periode terkunci.

### Koreksi HPP

[Migrasi koreksi HPP](../../packages/backend/inventory/src/migrations/20261223150000-cost-adjustments.ts) memenuhi [INV-05](../prd.md#pembelian-gudang-dan-hpp) tanpa mengubah mutasi lama.

- **Pemicu.** Penerimaan bertanggal mundur menghitung ulang sejak tanggal terima. Barang masuk yang menutup stok minus menghitung ulang sejak stok mulai minus. Penjualan terlambat tidak memicu hitung ulang sendiri.
- **Penyimpanan.** `inventory.cost_adjustments` menyimpan selisih per mutasi pada tanggal bisnis mutasi asal dan hanya bisa ditambah. Tampilan `inventory.valued_movements` menjumlahkan nilai asli dan koreksinya. Laporan membaca nilai dari tampilan ini.
- **Urutan.** Mutasi diurutkan menurut tanggal bisnis, lalu waktu catat. Penerimaan mundur berlaku sejak awal harinya. Barang keluar memakai rata-rata saat itu. Unit yang keluar saat stok habis menerima biaya penerimaan berikutnya, mulai dari yang terlama.
- **Penerusan.** `stock_movements.source` menghubungkan retur ke mutasi jual, serta bahan dan hasil ke batch produksi. Koreksi bahan mengalokasikan ulang biaya batch, lalu mengoreksi penjualan dan retur hasilnya.
- **Batas.** Perhitungan dimulai paling awal sehari setelah periode tertutup terakhir. Batch dan retur sebelum migrasi tidak memiliki `source`, sehingga nilainya tetap. Penambahan stok tanpa biaya mempertahankan nilai saat dicatat.

## Opname dan penyesuaian

Opname penuh atau parsial per lokasi, kategori, rak atau varian mendukung blind count. Sembunyikan jumlah sistem dari penghitung. Simpan saldo acuan, waktu hitung aktual tiap baris, hasil fisik, alasan dan persetujuan. Kasir tetap berjualan. Bandingkan fisik dengan saldo sistem pada waktu hitung, lalu terapkan selisih ke saldo terkini. Tinjau ulang bila mutasi terlambat memengaruhi acuan.

Contoh saldo awal Toko 20, dua unit terjual sebelum hitung, fisik 17 dan satu unit terjual sesudahnya. Selisih terhadap 18 adalah −1. Setelah persetujuan, saldo terkini turun dari 17 menjadi 16. Saldo Gudang tidak berubah. Penyesuaian atas kehilangan, kerusakan, kedaluwarsa atau pemakaian internal memerlukan alasan dan referensi jurnal yang sesuai.

## Rancangan data

Tabel berikut menggunakan batas tenant dan izin [domain 02](02-auth.md). Gunakan kembali gudang dari [domain 01](01-core.md).

| Tabel | Fungsi dan data utama |
|---|---|
| `warehouses`, `warehouse_settings` | Gudang valuasi dan pengaturan operasional |
| `warehouse_locations` | Gudang, lokasi induk, kode, jenis, petunjuk fisik, rak dan bin opsional |
| `register_stock_sources` | Terminal dan lokasi sumber yang diizinkan |
| `inventory_balances` | Saldo fisik, reservasi, rusak dan versi per lokasi serta varian |
| `stock_movements` | Varian, lokasi, jenis, kuantitas bertanda, biaya satuan, nilai, waktu kejadian, tanggal bisnis, aktor, dokumen dan baris sumber, referensi pembalik |
| `stock_reservations`, `stock_reservation_items` | Pesanan atau permintaan, lokasi, jumlah ditahan, dipakai dan dilepas |
| `stock_replenishments`, `stock_replenishment_items` | Perpindahan internal, asal, tujuan, status, jumlah diminta, dikirim dan diterima |
| `stock_adjustments`, `stock_adjustment_items` | Alasan, persetujuan, varian, selisih dan mutasi hasil |
| `stock_counts`, `stock_count_items` | Sesi opname dan observasi per lokasi pada waktu hitung |
| `inventory_cost_balances`, `inventory_cost_adjustments` | Kuantitas, nilai, biaya rata-rata dan koreksi per varian per gudang |
| `location_stock_rules`, `inventory_reorder_rules` | Minimum dan target isi ulang per lokasi serta ambang pengadaan gudang |
| `stock_transfers`, `stock_transfer_items`, `stock_transfer_receipts`, `stock_transfer_receipt_items` | Fase 2, pengiriman antargudang dan penerimaan bertahap |
| `inventory_cost_layers` | Fase 2, lapisan biaya FIFO |
| `inventory_batches`, `inventory_batch_movements` | Fase 2, asal supplier, penerimaan, tanggal produksi, kedaluwarsa dan mutasi lot |

## Fase 2

Gudang pusat dapat berdiri sendiri dan menyuplai beberapa outlet. Transfer antargudang melalui persetujuan, pengiriman, transit, penerimaan parsial atau penuh dan penutupan. Bawa biaya asal dan masukkan nilai yang diterima ke valuasi tujuan. Barang dalam perjalanan tetap milik usaha.

FIFO menentukan urutan konsumsi lapisan biaya. FEFO memprioritaskan pengambilan fisik lot terdekat kedaluwarsa. Jadwalkan peringatan H-30, H-14 dan H-7.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan pemisahan stok Toko dan Gudang, perpindahan internal, opname, valuasi serta cakupan fase 2. |
| 0.2 | 18 Desember 2026 | Catat skema awal, aksi stok, valuasi, opname, jurnal dan akses kasir Android. |
| 0.3 | 18 Desember 2026 | Catat aksi internal penjualan dan stok Toko minus yang ditandai. |
| 0.4 | 18 Desember 2026 | Catat aksi internal retur penjualan. |
| 0.5 | 18 Desember 2026 | Catat kebijakan stok minus per outlet. |
| 0.6 | 23 Desember 2026 | Catat koreksi HPP untuk penerimaan mundur dan stok minus. |
