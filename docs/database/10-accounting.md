# 10 — Akuntansi dan buku besar

Draft v0.8 · 23 Desember 2026

Gunakan pembukuan berpasangan, basis akrual dan persediaan perpetual. Buku besar berasal dari baris jurnal yang telah diposting. Saldo dan snapshot dapat dibangun ulang. Mode sederhana dan mode akuntansi memakai sumber data yang sama. Lihat [PRD](../prd.md#pembukuan-dan-laporan) dan [izin pembukuan](02-auth.md#pembukuan).

Mode sederhana menampilkan omzet, modal barang, laba rugi, kas, utang, piutang, neraca dan ringkasan penutupan. Mode akuntansi menambahkan daftar akun, jurnal, penyesuaian, buku besar, neraca saldo dan rincian penutupan sesuai izin.

## Implementasi awal

- `accounting.stock_journals` menyimpan satu jurnal per mutasi stok bernilai tidak nol dengan akun debit, akun kredit dan jumlah positif. Tabel ini tidak bisa diubah atau dihapus oleh aplikasi.
- Saldo awal mendebit 1104 Persediaan dan mengkredit 3101 Modal pemilik. Penambahan lain mendebit 1104 dan mengkredit 6101 Beban operasional. Pengurangan mendebit 6101 dan mengkredit 1104. Pembelian, penjualan dan HPP memakai akun khusus sesuai sumber.
- `accounting.closed_periods` menyimpan rentang tanggal tertutup. Mutasi stok dengan tanggal bisnis di dalamnya ditolak. Kunci lama tetap berlaku bersama aturan bulanan di layar Periode.
- `accounting.event_journals` menyimpan jurnal peristiwa penjualan dan kas per `(source, line)`. Penjualan tunai: Dr 1101 Kas, Cr 4101 Penjualan, Cr 4102 Pendapatan layanan, Cr 2102 PPN keluaran. Kas masuk Dr 1101 Cr 6101, kas keluar sebaliknya (sementara). Akun 2102 dan 4102 ada di templat dan ditambahkan otomatis pada posting pertama untuk tenant lama karena RLS mencegah pengisian lewat migrasi.
- Mutasi stok `sale` memakai Dr 5101 HPP, Cr 1104 Persediaan di `stock_journals`. Retur penjualan (`return`) membalik: Dr 1104, Cr 5101 dengan HPP asli. Makanan yang sudah dikonsumsi tidak membalik HPP.
- [Koreksi HPP](05-inventory.md#koreksi-hpp) masuk `event_journals` pada tanggal mutasi asal dengan ID koreksi sebagai sumber dan jenis mutasi asal. Akun lawan 1104 adalah 5101 untuk penjualan dan retur, 5102 untuk retur pembelian dan 6101 untuk lainnya. Buku besar menampilkan rujukan `Koreksi HPP` beserta nomor struk. Stok minus menahan kunci bulan sampai barangnya dicatat.
- Refund tunai: Dr 4101, Dr 4102, Dr 2102, Cr 1101 sesuai porsi baris yang dikembalikan.
- Selisih kas yang [disetujui](07-sales.md) memakai akun 6230: kurang Dr 6230 Cr 1101, lebih Dr 1101 Cr 6230, pada tanggal bisnis shift. Jurnal diterima di periode `soft_closed` dan ditolak di periode `locked`.
- Kunci bulan (ACC-07) ditahan bila ada selisih kas shift bulan itu yang belum disetujui, shift tanpa hitungan, atau perangkat aktif yang belum sinkron. Perangkat dianggap belum sinkron bila belum pernah sinkron, masih punya event tertunda, atau sinkron terakhirnya sebelum akhir periode. Untuk periode berjalan batasnya 15 menit terakhir. Perangkat yang didaftarkan setelah periode berakhir tidak dihitung.
- Rancangan tabel berikut dipetakan ke [migrasi buku besar](../../packages/backend/accounting/src/migrations/20261222090000-ledger.ts) dan dua tabel jurnal di atas. Lihat [API pembukuan](../technical/05-rest-api.md#pembukuan).

## Pembukuan Modul 5

- Catat saldo awal per outlet dengan rincian per pihak dan tanggal jatuh tempo. Masukkan stok lewat Persediaan agar mutasi dan jurnal terbentuk sekali. Catat perolehan aset lewat register untuk membuat jadwal penyusutan.
- Simpan tindakan dan pelaku di `accounting.actions`. Draf dapat diajukan. Hanya posting langsung Owner atau keputusan setuju yang menghasilkan jurnal manual. Pembalik membuat sumber baru dan mempertahankan jurnal lama. Setiap pasangan debit dan kredit memiliki jumlah yang sama dengan presisi empat desimal.
- Versi pemetaan di `accounting.rules` berlaku per outlet dan jenis peristiwa. Simpan versi pada jurnal. Penelusuran data lama memakai outlet sumber bila tersedia dan outlet pertama menurut ID sebagai cadangan.
- Periode kalender bulanan berlaku untuk semua outlet usaha. Periksa penghambat di setiap outlet sebelum mengunci. Saat tutup sementara hanya penyesuaian berizin yang boleh masuk. Owner membuka kembali dengan alasan. Simpan struk terlambat di `accounting.late_receipts` tanpa posting.
- Owner menjalankan jadwal dan penyusutan garis lurus sampai tanggal pilihan dari layar Periode. Saat tutup sementara, penyusutan dan jadwal bertanda penyesuaian dapat diposting. Kunci unik rencana dan tanggal di `accounting.occurrences` mencegah duplikasi. Tahun memakai Januari–Desember.
- Laporan menggabungkan jurnal stok dan peristiwa per outlet. Mode sederhana dan akuntansi memakai angka yang sama. Pembanding memakai rentang sebelumnya dengan jumlah hari sama. Kontrol piutang, utang dan persediaan dibandingkan dengan rincian pada akhir periode.

## Templat daftar akun

Sediakan templat retail, F&B dan hybrid yang dapat disesuaikan. Kode unik per tenant. Pisahkan akun induk dari akun yang menerima posting. Nonaktifkan akun yang sudah dipakai tanpa menghapus riwayat.

| Kelompok | Contoh kode dan akun |
|---|---|
| Aset lancar | 1101 Laci, 1102 Kas kecil, 1103 Brankas, 1110 Bank, 1120 Dompet digital, 1130 Perantara QRIS, 1140 Perantara EDC, 1150 Kas dalam perjalanan |
| Piutang dan uang muka | 1200 Piutang usaha, 1210 Uang muka supplier, 1220 Klaim retur supplier, 1400 Biaya dibayar di muka |
| Persediaan | 1300 Barang dagang, 1310 Bahan baku, 1320 Setengah jadi, 1330 Barang jadi, 1340 Dalam perjalanan |
| Aset tetap | 1500 Aset tetap, 1510 Akumulasi penyusutan |
| Liabilitas | 2100 Utang usaha, 2110 Barang diterima belum ditagih, 2200 Deposit pelanggan, 2210 Uang muka pelanggan, 2300 Utang pajak, 2400 Utang gaji, 2500 Utang bank, 2600 Beban akrual |
| Ekuitas | 3100 Modal, 3200 Prive, 3300 Saldo laba, 3400 Laba tahun berjalan |
| Pendapatan | 4100 Barang, 4110 F&B, 4120 Jasa, 4200 Retur, 4300 Diskon, 4400 Pendapatan operasional lain |
| HPP | 5100 Barang dagang, 5110 F&B, 5120 Produksi, 5200 Selisih produksi, 5300 Koreksi HPP |
| Beban | 6100 Gaji, 6110 Sewa, 6120 Listrik, 6130 Air, 6140 Internet, 6150 Transportasi, 6160 Perlengkapan, 6170 Administrasi bank, 6180 MDR, 6190 Promosi, 6200 Penyusutan, 6210 Kerusakan, 6220 Selisih stok, 6230 Selisih kas, 6240 Limbah abnormal |
| Lainnya | 7000–8999 Pendapatan dan beban nonoperasional, bunga dan pelepasan aset |

## Posting dan koreksi

- Aturan berversi menentukan akun per tenant, outlet, kategori, tipe produk, metode bayar dan jenis peristiwa. Simpan versi yang digunakan. Perubahan hanya berlaku ke depan. Tolak aturan ambigu atau akun yang hilang.
- Posting otomatis transaksi rutin dilakukan bersama dampak operasionalnya dalam satu transaksi database. Kunci unik mencakup tenant, sumber dan identitas peristiwa, termasuk setiap penyerahan atau pencairan parsial. Pengiriman ulang tidak menghasilkan jurnal kedua.
- Jurnal manual dapat melalui draft, menunggu persetujuan dan diposting. Penolakan mengembalikan draft untuk direvisi dengan alasan. Persetujuan dapat diatur untuk jurnal manual, penyesuaian, koreksi periode sebelumnya dan batas nominal. Terapkan persetujuan transaksi operasional sebelum finalisasi bila diwajibkan.
- Wajib minimal dua baris pada akun detail aktif milik tenant yang sama. Setiap baris memiliki satu sisi positif dan sisi lain nol. Total debit sama dengan kredit. Validasi periode saat posting, termasuk setelah approval.
- Jurnal posted tidak dapat diubah atau dihapus. Koreksi memakai pembalik atau penyesuaian tertaut dengan alasan, aktor dan waktu. Buku besar tetap memuat jurnal asli dan pembalik. Hitung status pembalikan dari relasinya.

## Pemetaan peristiwa

Contoh berikut menggunakan penjualan tanpa pajak. Pilih satu jalur sesuai urutan pembayaran dan penyerahan. Kaitkan [pembayaran](09-payments.md) dan dokumen operasional pada peristiwa yang sama.

| Peristiwa | Debit | Kredit |
|---|---|---|
| Penjualan saat penyerahan | Kas, perantara digital atau piutang sesuai alokasi | Penjualan |
| Penerimaan sebelum penyerahan | Kas, bank atau perantara | Uang muka pelanggan |
| Penyerahan yang sudah dibayar | Uang muka sebesar bagian yang diserahkan | Penjualan |
| Barang diserahkan | HPP | Persediaan |
| Pelunasan kasbon | Kas atau bank | Piutang |
| QRIS bruto Rp100.000 cair | Bank Rp99.300 dan biaya Rp700 | Perantara QRIS Rp100.000 |
| Penerimaan sebelum faktur | Persediaan | Barang diterima belum ditagih |
| Faktur sesuai penerimaan | Barang diterima belum ditagih | Utang usaha |
| Pembelian langsung | Persediaan | Kas, bank atau utang usaha |
| Pelunasan supplier | Utang usaha | Kas atau bank |
| Produksi selesai | Persediaan tiap hasil dan kerugian abnormal bila ada | Bahan dikonsumsi dan biaya produksi teralokasi |
| Setoran modal / prive | Kas atau bank / Prive | Modal / Kas atau bank |

Untuk [produksi beberapa hasil](08-fnb.md), cocokkan total debit hasil dan kerugian dengan biaya aktual. Hindari pembebanan overhead ganda. Faktur mendahului barang tidak menambah stok fisik. Rincian akun penampung, alokasi selisih harga dan klasifikasi insentif pelanggan perlu validasi akuntan sebelum rilis.

## Migrasi, rekonsiliasi dan aset

1. Pilih tanggal awal dan tahun fiskal. Impor kas per akun, stok per varian dan lokasi beserta modal, piutang dan utang per pihak dan faktur, aset tetap dan akumulasi penyusutan, pokok pinjaman serta modal.
2. Cocokkan neraca saldo dan rincian buku pembantu sebelum posting. Cegah pengakuan stok atau kas dua kali saat mengulang impor.
3. Rekonsiliasi persediaan, kas, bank, piutang, utang, deposit pelanggan, uang muka supplier, aset tetap dan akun perantara dengan akun kontrol pada tanggal yang sama. Tampilkan selisih sampai dokumen sumber. Kelompokkan umur tagihan berdasarkan jatuh tempo menjadi belum jatuh tempo, 1–30, 31–60, 61–90 dan lebih dari 90 hari.
4. Catat harga dan tanggal beli aset, tanggal mulai digunakan, lokasi, umur manfaat, nilai residu, metode, akumulasi penyusutan, nilai buku dan pemeliharaan. MVP menggunakan garis lurus. Aset Rp24 juta dengan residu nol selama 48 bulan penuh menghasilkan Rp500.000 per bulan. Cegah posting ganda per aset dan periode. Saldo menurun dan unit produksi masuk fase 2.
5. Jadwalkan jurnal atau beban harian, mingguan, bulanan atau tahunan. Pilih draft atau posting otomatis sesuai izin. Gunakan kunci jadwal dan tanggal kejadian agar eksekusi ulang aman.

## Periode dan laporan

Dukung beberapa tahun fiskal dengan periode yang tidak tumpang tindih per usaha. Periode open menerima posting biasa. Periode soft_closed hanya menerima penyesuaian berizin. Periode locked menolak seluruh posting, termasuk tugas berulang dan transaksi offline terlambat. Pertahankan dokumen terlambat untuk ditinjau tanpa mengubah tanggal asal. Hanya Owner dapat membuka kembali periode terkunci dengan alasan tercatat. Ulangi rekonsiliasi sebelum mengunci kembali.

Sebelum penguncian, periksa shift tertutup, perangkat tersinkron, kas dan bank cocok, pencairan tertunda ditinjau, konflik stok serta HPP sementara selesai, buku pembantu cocok, penyusutan dan penyesuaian diposting, neraca saldo seimbang dan laporan direview. Tampilkan penghambat beserta sumbernya.

Gunakan [SAK EMKM bagian 3.9 dari IAI](https://www.iaiglobal.or.id/v03/files/file_sak/emkm/files/basic-html/page20.html) sebagai acuan laporan posisi keuangan, laba rugi dan catatan atas laporan keuangan. Validasi format dan kebijakan bersama akuntan sebelum rilis. MVP juga menyediakan arus kas, perubahan ekuitas, neraca saldo, buku besar, laporan jurnal, umur piutang dan utang serta register aset. Dukung filter tanggal dan outlet, pembanding periode dan bulanan, ekspor PDF/Excel serta penelusuran dari laporan ke jurnal dan dokumen sumber.

## Rancangan 24 tabel

Ikuti [konvensi database](conventions.md). Buku besar tidak memerlukan salinan transaksi tersendiri.

| Tabel | Fungsi |
|---|---|
| `accounts`, `account_types`, `account_categories` | Hierarki, tipe, kategori dan status akun |
| `account_mappings`, `posting_rules`, `posting_rule_lines` | Pemetaan, versi dan baris aturan |
| `journal_entries`, `journal_entry_lines` | Dokumen sumber, periode, persetujuan, pembalik dan rincian debit/kredit |
| `account_balances`, `account_balance_snapshots` | Saldo turunan dan potret saldo per periode |
| `fiscal_years`, `accounting_periods`, `period_closings` | Kalender, status dan riwayat penutupan |
| `reconciliations`, `reconciliation_items` | Kontrol GL dan referensi selisih buku pembantu |
| `fixed_assets`, `asset_categories`, `asset_depreciations`, `asset_maintenance_logs` | Register, penyusutan dan pemeliharaan |
| `recurring_journals`, `recurring_journal_lines` | Jadwal dan templat jurnal |
| `opening_balances`, `opening_balance_items` | Migrasi saldo awal dan rincian |
| `accounting_audit_logs` | Jejak perubahan konfigurasi, persetujuan dan pembukaan periode |

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Catat keputusan akuntansi, pemetaan posting, migrasi, rekonsiliasi dan laporan. |
| 0.2 | 18 Desember 2026 | Catat jurnal mutasi stok awal dan periode tertutup. |
| 0.3 | 18 Desember 2026 | Catat jurnal penjualan, HPP, kas laci dan akun 2102 serta 4102. |
| 0.4 | 18 Desember 2026 | Catat jurnal refund dan HPP retur. |
| 0.5 | 22 Desember 2026 | Catat implementasi jurnal, kontrol dan laporan Modul 5. |
| 0.6 | 22 Desember 2026 | Catat jurnal selisih kas dan penghalang kunci bulan. |
| 0.7 | 23 Desember 2026 | Catat jurnal retur makanan yang sudah dikonsumsi. |
| 0.8 | 23 Desember 2026 | Catat jurnal koreksi HPP. |
