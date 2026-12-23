# 08 — F&B, resep dan produksi

Draft v0.4 · 23 Desember 2026

Acuan pengujian ada di [PRD](../prd.md#fb). Domain ini mengatur komposisi, produksi, dapur dan meja. [Katalog](04-catalog.md) menyediakan varian dan satuan, [inventori](05-inventory.md) mencatat mutasi dan biaya, sedangkan [POS](07-sales.md) mengelola pesanan dan tagihan.

## Resep dan ketersediaan

Setiap varian menu dapat memiliki resep sendiri. Simpan versi, masa berlaku, hasil standar, satuan dan takaran. Jadwalkan versi berikutnya tanpa masa aktif tumpang tindih. Kunci versi yang sudah dipakai. Simpan referensi versi dan perubahan bahan aktual pada pesanan atau produksi agar pergantian resep tidak mengubah histori. Tolak siklus resep, termasuk hubungan tidak langsung.

| Alur | Saat stok berubah |
|---|---|
| Racikan per pesanan | Reservasi saat pesanan dikonfirmasi, lalu konsumsi bahan sesuai porsi yang diselesaikan. Lepas reservasi pembatalan dan catat bahan terpakai yang terbuang sekali. |
| Produksi satu batch | Saat selesai, kurangi bahan aktual dan terima hasil layak jual. Penjualan berikutnya hanya mengurangi barang jadi. |
| Produk setengah jadi | Produksi sirup mengurangi gula dan air serta menambah stok sirup. Pembuatan minuman mengonsumsi sirup tanpa memotong gula dan air lagi. |

Kelompok modifier memiliki batas minimum, maksimum, pilihan default dan batas jumlah. Dukung penambahan, penghapusan, substitusi dan preferensi. Simpan perubahan harga dan bahan secara terpisah. Misalnya, ganti 150 ml susu sapi dengan 150 ml susu oat lalu hilangkan 25 ml sirup. Hitung HPP dan ketersediaan dari komposisi akhir.

Jumlah porsi adalah kapasitas terkecil dari semua bahan wajib setelah konversi satuan, penggabungan kebutuhan bahan sejenis dan pengurangan reservasi lain. Bulatkan ke bawah per bahan. Bila stok 1.800 g kopi dan 3.000 ml susu, resep 18 g dan 150 ml menghasilkan maksimal 20 porsi bila bahan lain cukup. Tampilkan susu sebagai pembatas. Hitung ulang setelah perubahan modifier. Tandai habis pada nol porsi. Override Owner memerlukan izin, alasan dan audit serta tetap mengikuti aturan stok minus.

## Perintah produksi

Alur normal berjalan dari draft, direncanakan, disetujui, diproses hingga selesai. Simpan nomor, petugas, waktu, lokasi sumber dan tujuan, resep, target, realisasi, jumlah gagal dan catatan. Pembatalan saat proses wajib mempertanggungjawabkan bahan yang telah dipakai. Koreksi setelah selesai menggunakan dokumen pembalik.

Bandingkan konsumsi rencana dan aktual. Catat mutasi bahan, seluruh hasil, pemborosan dan biaya dalam satu transaksi. Pengiriman ulang perintah selesai tidak boleh menggandakan stok. Simpan biaya dengan presisi [konvensi database](conventions.md).

- Yield per hasil = jumlah layak jual dibagi target hasil tersebut. Untuk target 100 roti dan hasil 95, yield 95%.
- Overhead opsional meliputi tenaga kerja, gas, listrik, mesin dan kemasan. Hitung per batch, per unit, durasi, persentase bahan atau input manual. Jangan hitung biaya yang sudah masuk resep dua kali.
- Susut normal dibebankan ke hasil baik. Catat nilai kerugian abnormal terpisah dan keluarkan dari biaya yang dialokasikan. Bila seluruh produksi gagal, hentikan pembagian biaya dan minta peninjauan kerugian.
- Contoh bahan Rp365.000 dan overhead Rp85.000 dengan 95 roti layak jual serta susut normal menghasilkan biaya rata-rata Rp4.736,84 per roti untuk tampilan. Pertahankan nilai batch Rp450.000.

## Satu proses dengan beberapa hasil

Satu perintah dapat menghasilkan beberapa varian. Tiap hasil mencatat jumlah aktual, satuan, lokasi penerimaan, dasar pembagian, biaya teralokasi dan biaya per unit. Tambahkan biaya khusus produk hanya pada hasil terkait. Stok dan biaya rata-rata diperbarui per varian dan gudang.

**Simulasi alokasi berdasarkan berat** — Satu ayam senilai Rp60.000 menghasilkan 1.500 g potongan layak jual. Angka ini untuk menguji rekonsiliasi. Metode alokasi default masih terbuka.

| Hasil | Berat | Porsi biaya | Nilai stok masuk |
|---|---:|---:|---:|
| Dada | 600 g | 40% | Rp24.000 |
| Paha | 450 g | 30% | Rp18.000 |
| Sayap | 150 g | 10% | Rp6.000 |
| Bagian lain | 300 g | 20% | Rp12.000 |
| Total | 1.500 g | 100% | Rp60.000 |

Konsumsi ayam utuh sekali. Tolak penyelesaian jika dasar pembagian nol atau jumlah nilai seluruh hasil dan kerugian abnormal tidak cocok dengan biaya aktual. Alokasikan sisa pembulatan sesuai NFR-05. Simpan dasar pembagian saat produksi selesai agar perubahan konfigurasi berikutnya tidak mengubah hasil lama.

## Dapur, meja dan laporan

- Arahkan tiap item ke station terkait seperti bar atau dapur. Satu pesanan dapat memiliki beberapa tiket. Lacak disiapkan, siap dan disajikan. Cetak hanya tambahan item. Tandai cetak ulang agar dapur tidak memproduksi ulang. Printer masuk MVP, Kitchen Display System masuk fase 2.
- Kelola area, nomor, kapasitas, reservasi, catatan dan status meja (tersedia, ditempati, dipesan, dibersihkan, nonaktif). Dukung pindah dan gabung meja tanpa menyalin item. Gabung tagihan atau pecah per item, nominal atau rata. Jaga total tagihan dan jangan kirim tiket ulang.
- Laporkan jumlah terjual, omzet bersih, HPP, laba kotor, margin, rasio biaya bahan, pemakaian aktual terhadap standar, yield, susut, limbah dan perubahan harga bahan. Pisahkan peringkat terlaris dari laba tertinggi. Untuk penjualan bersih nol, tampilkan rasio sebagai tidak tersedia.

## Rancangan 20 tabel

| Tabel | Fungsi |
|---|---|
| `recipes`, `recipe_versions`, `recipe_items` | Identitas resep, masa berlaku, bahan dan takaran per versi |
| `modifier_groups`, `modifiers`, `modifier_ingredients`, `product_modifier_groups` | Kelompok pilihan per menu atau varian, harga dan perubahan bahan |
| `production_orders`, `production_order_items` | Perintah, status dan target per hasil |
| `production_materials`, `production_outputs` | Konsumsi rencana dan aktual, hasil per varian, alokasi biaya dan referensi mutasi |
| `production_overheads`, `production_wastes` | Biaya tambahan, jenis kerugian, kuantitas dan nilai |
| `kitchen_stations`, `kitchen_tickets`, `kitchen_ticket_items` | Perutean ke station, tiket dan baris pesanan |
| `dining_areas`, `dining_tables`, `table_sessions`, `table_reservations` | Area, meja, sesi layanan dan reservasi |

## Modul 6 · F&B

[Migrasi dapur](../../packages/backend/fnb/src/migrations/20261222100000-kitchen.ts) mengelompokkan rancangan di atas dalam empat tabel dengan isolasi tenant. Lihat [API Modul 6](../technical/05-rest-api.md#modul-6--fb).

- `fnb.actions` mencatat tindakan, pelaku dan waktu. ID identik hanya boleh diulang oleh pelaku yang sama dengan isi dan outlet yang sama. Versi resep aktif terakhir dipilih berdasarkan tanggal bisnis. Paket mengurai komponen hingga bahan atau barang hasil produksi.
- `fnb.bills` menyimpan nomor versi tagihan, meja, tiket, modifier, bahan dan referensi versi. Pengiriman menahan stok Toko. Pembatalan melepas reservasi dan membukukan bahan terbuang untuk item yang dipilih. Tagihan terbuka mencegah penutupan shift.
- `fnb.consumption` menghubungkan mutasi bahan dengan item untuk penelusuran HPP. Saat kasir menerima uang per bagian, laci bertambah dan jurnal mencatat uang muka di 2202. Pelunasan terakhir mengonsumsi bahan dan menyelesaikan satu penjualan dalam transaksi yang sama.
- `production.results` menyimpan konsumsi aktual, biaya, keluaran dan alokasi saat konfirmasi. Bahan keluar dari lokasi pilihan dan hasil masuk ke Toko. Biaya bahan dan hasil melewati 6101, overhead dikreditkan ke 2105, dan selisih kerugian tetap menjadi beban. Bila tidak ada hasil baik, transaksi ditolak untuk ditinjau. Bila biaya bahan [terkoreksi](05-inventory.md#koreksi-hpp), nilai hasil dialokasikan ulang dan layar menampilkan biaya terbaru. Isi yang tersimpan tidak berubah.

Alur saat ini memakai konfirmasi produksi langsung. Penyimpanan draf, persetujuan produksi bertingkat dan pembalik batch masih berupa rancangan. Kasir memerlukan koneksi untuk meja dan tiket. Pembayaran bagian tagihan menggunakan tunai. Cetak memakai dialog cetak Android.

## Retur racikan dan paket

Retur memakai mutasi di `fnb.consumption`, sehingga jumlah, modifier dan HPP sama dengan saat penjualan meskipun resep sudah berganti. Aturannya memenuhi [POS-06](../prd.md#kasir-dan-retail).

| Pilihan kasir | Racikan | Paket |
|---|---|---|
| Sudah dibuat atau dikonsumsi (`consumed`) | Stok dan HPP tetap | Stok dan HPP tetap |
| Belum dibuat atau layak jual (`resellable`) | Semua bahan kembali ke Toko | Semua barang dan bahan kembali ke Toko |
| Rusak (`damaged`) | Tidak ditawarkan; diperlakukan sebagai sudah dibuat | Barang jadi masuk stok rusak, bahan racikan tidak kembali |

Aplikasi memilih "Sudah dibuat" sebagai nilai awal racikan. Satu paket hanya memiliki satu kondisi per retur.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Dokumentasikan resep berversi, produksi satu atau beberapa hasil, biaya, dapur, meja dan laporan. |
| 0.2 | 22 Desember 2026 | Petakan alur F&B ke penyimpanan, stok dan pembukuan. |
| 0.3 | 23 Desember 2026 | Catat retur racikan dan paket. |
| 0.4 | 23 Desember 2026 | Catat koreksi biaya batch dan hasil produksi. |
