# 12 — Pelaporan dan analitik

Draft v0.4 · 23 Desember 2026

[Katalog 106 laporan](report-catalog.md) memuat ID, definisi dan usulan fase tiap laporan. Dashboard eksekutif, laporan operasional, laporan keuangan dan analisis bisnis menggunakan definisi metrik yang sama.

## Dashboard Owner

Prioritaskan tampilan HP. Tampilkan waktu data dan peringatan sinkronisasi di atas penjualan bersih, laba kotor, laba bersih sementara, jumlah transaksi, rata-rata pesanan dan margin. Bandingkan dengan periode sebelumnya. Lanjutkan dengan tren, metode pembayaran, produk terlaris dan paling menguntungkan, stok per lokasi, kas tersedia, pencairan tertunda serta jatuh tempo utang dan piutang.

Setiap angka dapat dibuka sampai dokumen sumber sesuai izin. Contoh alur dari margin produk ke penjualan bersih, HPP, baris struk, mutasi stok dan jurnal. Tampilkan selisih rekonsiliasi bila sumber belum cocok.

## Kamus KPI

Gunakan tanggal bisnis dan zona waktu outlet. Usulan batas periode adalah awal inklusif dan akhir eksklusif. Hitung penjualan saat penyerahan, termasuk bagian yang sudah diserahkan. Pisahkan pajak titipan, uang muka, pembatalan sebelum penjualan dan penerimaan kasbon. Retur mengurangi penjualan sesuai nilai setelah diskon yang dialokasikan pada barang kembali. Refund pembayaran tidak mengurangi omzet kedua kali.

| Metrik | Definisi |
|---|---|
| Penjualan kotor | Nilai barang atau jasa yang diserahkan sebelum diskon dan retur |
| Penjualan bersih | Penjualan kotor dikurangi diskon dan retur |
| Laba kotor | Penjualan bersih dikurangi HPP bersih setelah pembalikan retur |
| Margin kotor | Laba kotor dibagi penjualan bersih × 100% |
| Laba operasional | Laba kotor dikurangi beban operasional |
| Laba bersih | Seluruh pendapatan dikurangi seluruh beban dari jurnal posted |
| Rata-rata pesanan | Penjualan bersih dibagi jumlah ID pesanan unik dengan penyerahan pada periode itu. Split bill dan split payment tidak menambah jumlah pesanan. |
| Rata-rata item | Jumlah item yang diserahkan dibagi jumlah pesanan. Pisahkan satuan yang tidak sebanding. |
| Perputaran persediaan | HPP dibagi rata-rata nilai persediaan. Usulan awal memakai rerata saldo awal dan akhir. |
| Hari persediaan | Jumlah hari periode dibagi perputaran persediaan |
| Rasio retur | Nilai retur dibagi penjualan setelah diskon sebelum retur × 100% |
| Rasio biaya bahan | Biaya bahan makanan dan minuman dibagi penjualan bersih F&B × 100% |

Tampilkan tanda pisah untuk pembagi nol. Hitung rasio gabungan dari total pembilang dan penyebut. Contoh Rp1.105.000 laba atas Rp3.025.000 penjualan menghasilkan 36,53%. Simpan versi, sumber, formula, pembulatan, tanggal efektif dan pengubah KPI. Perubahan konfigurasi tidak menulis ulang hasil lama. Tampilkan versi saat membandingkan dua periode.

## Filter dan akses

Sediakan preset hari ini, kemarin, minggu, bulan dan tahun berjalan, rentang tanggal dan jam khusus, serta pembanding periode sebelumnya. Filter relevan meliputi outlet, gudang, lokasi, kasir, shift, produk, varian, kategori, merek, supplier, pelanggan, metode bayar, status, jenis dan kanal pesanan. Simpan filter per pengguna dan usaha. Periksa ulang izin saat dibuka.

| Cakupan | Akses bawaan dan delegasi |
|---|---|
| Owner | Semua laporan usaha sendiri |
| Admin | Penjualan, inventori dan pembelian. Izin tambahan untuk margin, pembayaran, keuangan, audit dan analitik |
| Kasir | Penjualan dan pembayaran shift sendiri, stok operasional tanpa modal |
| Gudang | Inventori dan rincian penerimaan terkait. Laporan margin memerlukan izin tambahan |
| Akuntan | Penjualan, margin, stok, pembelian, pembayaran dan keuangan. Audit terbatas dan analitik sesuai izin |

Laporan pelanggan, karyawan dan F&B mengikuti hak atas data sumber. Terapkan [izin](02-auth.md) pada agregat, kolom sensitif, rincian, unduhan dan pengiriman. Izin membaca harga modal untuk penerimaan barang tidak otomatis memberi akses ke laba usaha.

## Kelengkapan data

- **Updated** — sumber terkait sudah tersinkron hingga waktu yang ditampilkan.
- **Partial** — ada perangkat yang belum sinkron atau statusnya belum diketahui. Tampilkan perangkat dan waktu laporan terakhir.
- **Pending reconciliation** — ada konflik stok, HPP sementara atau pembayaran belum cocok. Tautkan ke daftar masalah.
- **Closed** — penanda terpisah untuk periode terkunci. Tampilkan bersama status kelengkapan, waktu pembuatan dan batas data. Struk terlambat yang tertahan untuk review tidak mengubah laporan terkunci.

Status parsial dan konflik bisa muncul bersamaan. Jangan menyimpulkan antrean kosong dari perangkat yang tidak melapor. Sertakan status dalam ekspor dan laporan terjadwal.

## Analitik dan distribusi

Owner mengatur ambang per kategori. Contoh klasifikasi untuk barang yang masih tersedia adalah cepat jika terjual minimal 30 unit dalam 30 hari, normal 10–29, lambat 1–9 dan mati jika tidak ada penjualan 90 hari. Tampilkan barang baru dan barang tanpa penjualan 30 hari yang belum memenuhi batas 90 hari secara terpisah. Hitung modal tertahan dari valuasi stok, bukan harga jual.

Berikan tautan tindakan dari peringatan penurunan margin, selisih pencairan dan estimasi hari sampai stok habis. Contoh 60 unit tersedia dengan rata-rata 15 unit per hari memberi estimasi empat hari. Tampilkan periode acuan dan jangan proyeksikan jika konsumsi nol.

Dukung PDF, XLSX, CSV dan cetak. Owner memilih laporan, filter, zona waktu, penerima, kanal email atau WhatsApp dan jadwal harian, mingguan atau bulanan. Periksa izin terbaru sebelum membuat dan mengirim hasil. Catat penerima, status, kegagalan dan ekspor di [audit](11-audit-sync.md). Hindari pengiriman ganda saat retry. Usulan fase 2 untuk jadwal dan distribusi otomatis.

## Arsitektur baca dan data

Pisahkan query laporan dari perintah operasional dalam modular monolith. Gunakan read model PostgreSQL dan materialized view bila diperlukan. Agregasi turunan dapat dibangun ulang. Redis hanya menyimpan cache dengan kunci yang membedakan usaha, cakupan izin, outlet, filter, versi KPI dan versi data. Invalidasi saat sinkronisasi, koreksi, perubahan izin atau pembukaan periode. MVP tidak memerlukan data warehouse terpisah.

Gunakan transaksi domain untuk aktivitas operasional dan [jurnal posted](10-accounting.md) untuk laporan keuangan. Cocokkan total per periode tanpa menjumlahkan nilai dari kedua sumber. Hindari perkalian baris saat menggabungkan item, pembayaran dan retur. Untuk laporan pelanggan, gunakan referensi pelanggan pada transaksi. Definisi master pelanggan lintas domain perlu dirinci di TDD.

| Tabel | Fungsi |
|---|---|
| `report_definitions`, `report_templates` | ID stabil, sumber, izin dan tata letak |
| `report_metric_definitions` | Versi dan masa berlaku rumus KPI |
| `saved_reports` | Filter dan pemilik |
| `report_schedules`, `report_recipients` | Frekuensi, zona waktu, kanal dan penerima |
| `report_runs`, `report_exports` | Waktu, parameter, hasil, berkas dan status distribusi |
| `report_snapshots`, `report_aggregates` | Hasil historis berversi dan ringkasan yang dapat dihitung ulang |

## Implementasi modul 7

[Migrasi pelaporan](../../packages/backend/reporting/src/migrations/20261222120000-reports.ts) menyimpan hasil, filter pribadi, penghapusan filter, ambang dan jejak ekspor di `reporting.records` dengan isolasi usaha. [API laporan](../technical/05-rest-api.md#laporan-modul-7) memeriksa kembali akses saat membuka dan mengunduh hasil. Setiap hasil menyimpan waktu, versi definisi, cakupan, peringatan dan nilai. Ekspor memakai hasil tersebut sehingga transaksi baru tidak mengubah berkas yang diunduh dari layar yang sama.

- KPI-1 menghitung pesanan unik dari baris penjualan. Mutasi digabung per baris sebelum penghitungan agar pemecahan tagihan, pembayaran dan konsumsi beberapa bahan tidak menggandakan omzet. Retur mengurangi penjualan. HPP berkurang sebesar nilai yang dibalik di jurnal, bukan porsi HPP penjualan. Margin gabungan membagi total laba kotor dengan total penjualan neto. Periode pembanding berakhir sehari sebelum periode pilihan dan memiliki jumlah hari yang sama.
- Status periode terkunci berlaku jika seluruh bulan dalam rentang terkunci. Status sinkronisasi dan HPP sementara bisa muncul bersamaan. HPP juga sementara selama ada stok minus. Nilai mutasi mencakup [koreksi HPP](05-inventory.md#koreksi-hpp); hasil laporan yang sudah tersimpan tidak berubah. Perangkat aktif yang belum sinkron, masih punya antrean atau gagal kirim, atau terakhir melapor lebih dari 15 menit lalu memicu peringatan. Struk tertahan ditampilkan untuk ditinjau tanpa menambah penjualan periode terkunci.
- Posisi stok memakai mutasi sampai tanggal akhir per varian dan lokasi. Modal tertahan memakai kuantitas tersedia dan biaya rata-rata. Estimasi hari tersisa memakai penjualan 30 hari terakhir. Ambang stok mati bawaan 90 hari dapat diubah per outlet dan ditimpa per kategori. Stok tanpa penjualan yang riwayatnya lebih pendek dari ambang ditandai baru.
- Katalog menyediakan laporan interaktif dan unduhan langsung. Pengiriman terjadwal tetap di fase 2.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan KPI, akses, kelengkapan data, distribusi dan rancangan penyimpanan laporan. |
| 0.2 | 22 Desember 2026 | Catat perhitungan KPI-1, cakupan, status data dan hasil ekspor modul 7. |
| 0.3 | 23 Desember 2026 | Samakan HPP retur di laporan dengan jurnal. |
| 0.4 | 23 Desember 2026 | Baca nilai mutasi termasuk koreksi HPP dan tandai stok minus. |
