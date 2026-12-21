# 09 — Pembayaran dan pengelolaan kas

Draft v0.4 · 21 Desember 2026

Domain ini mengelola dana usaha. Tagihan langganan platform tetap di [domain 03](03-subscription.md). Lihat [PRD](../prd.md#pembayaran-dan-kas) dan [izin keuangan](02-auth.md#pembayaran-dan-kas).

## Implementasi awal

- `payment.payments` menyimpan pembayaran tunai per pesanan: jumlah, uang diterima dan kembalian dengan `tendered = amount + change`. Metode lain menunggu modul 3 di [roadmap](../roadmap.md).
- `cash_management.drawer_movements` mencatat kas awal, penjualan tunai bersih, kas masuk dan kas keluar per shift beserta alasan dan pelaku. Kas seharusnya = kas awal + penjualan + masuk − keluar − refund. Refund tunai dicatat sebagai jenis laci `refund` dan tidak masuk `payment.payments`. Kas keluar melebihi saldo laci ditolak. Kedua tabel hanya bisa ditambah oleh aplikasi.

## Metode, akun dan verifikasi

Owner mengatur metode yang tersedia per outlet dan terminal. Setiap metode mengarah ke akun penerima, misalnya laci kasir, bank, dompet digital atau akun perantara per provider QRIS dan EDC. Pisahkan dana tersedia dari dana yang menunggu pencairan. Dua QRIS dapat memakai akun dan aturan konfirmasi berbeda.

Untuk transfer manual dan QRIS merchant, Owner memilih aturan **per metode**.

| Mode | Siapa yang mengonfirmasi | Bukti dan dampak |
|---|---|---|
| Konfirmasi kasir | Kasir berizin pada shift aktif | Kasir memeriksa bukti pelanggan, nominal dan tujuan, lalu mencatat referensi serta bukti. Konfirmasi ini tetap perlu direkonsiliasi. |
| Verifikasi Owner/Admin | Owner atau Admin berizin | Kasir mengunggah bukti. Pembayaran tetap pending sampai verifikator mencocokkan transaksi di mutasi bank atau aplikasi merchant. |

Unggahan saja tidak melunasi tagihan. Simpan metode, akun, aturan saat transaksi, bukti, pengaju, verifikator, waktu dan alasan penolakan. Jika verifikasi yang diwajibkan belum tersedia, pertahankan status pending. Jangan membukukan penerimaan atau mencetak struk lunas. Cegah referensi provider yang sama dipakai untuk pembayaran ganda.

## QRIS merchant

Rancangan modul 3 untuk PAY-08. Lihat [desain teknis QRIS](../qris-merchant.md) untuk validasi, pergantian rekening, konflik offline dan kasus uji. QR statis menjadi sumber konfigurasi. QR yang ditampilkan kasir memuat nominal bagian QRIS pada tagihan.

| Tabel di schema `payment` | Isi dan batas integritas |
|---|---|
| `qris_method_versions` | Versi permanen per `payment_method_id`. Simpan nomor versi unik per metode, profil acquirer, payload statis terlindungi, nama, NMID, kota, acquirer, akun perantara, rekening pencairan dan aturan verifikasi. Metode menunjuk versi aktif atau dinonaktifkan. |
| `qris_requests` | Satu penerbitan per ID. Simpan `order_id`, `method_version_id`, terminal, shift, nominal positif, waktu terbit, batas waktu dan status QR. Indeks unik parsial pada `(tenant_id, order_id)` untuk status `active`. Ubah status lama sebelum membuat pengganti dalam transaksi yang sama. |
| `qris_payment_reports` | Laporan dana per permintaan, termasuk laporan susulan. Simpan pengaju, referensi eksternal bila tersedia, waktu bayar yang dilaporkan, waktu terima server, nominal aktual, referensi berkas privat dan status verifikasi. |
| `qris_decisions` | Riwayat keputusan per laporan, pelaku, waktu, alasan, ID tinjauan dan tautan penerimaan bila ada. Maksimal satu keputusan menerima untuk pelunasan normal per permintaan dan satu penerimaan per laporan. |

Gunakan FK komposit dengan `tenant_id`, RLS dan ID sesuai [konvensi](conventions.md). Pastikan versi berasal dari metode yang dipilih. Kunci referensi penerimaan yang terverifikasi per usaha, acquirer dan NMID lintas versi metode. Laporan yang memakai referensi sama tetap dapat disimpan untuk pemeriksaan. Jangan mengandalkan nilai kosong atau kesamaan nominal sebagai bukti duplikat.

### Transisi dari skema tunai

[Migrasi awal](../../packages/backend/payment/src/migrations/20261218100014-payments.ts) membatasi metode ke `cash` dan satu baris per pesanan serta metode. Buat migrasi baru untuk menambah `qris`, menjaga keunikan tunai dengan indeks parsial dan mengaitkan penerimaan QRIS secara unik ke laporan sumber. Pertahankan persamaan tunai. Untuk QRIS gunakan `tendered = amount` dan `change = 0`. Simpan hanya dana terkonfirmasi di `payments`. Status sebelum konfirmasi berada pada permintaan dan laporan. Koreksi tetap berupa catatan baru.

## Pembayaran, alokasi dan deposit

Alur pembayaran menggunakan pending, processing dan confirmed, dengan jalur failed, expired atau cancelled. Pembalikan menghasilkan dokumen terkait dan status reversed. Simpan refund terpisah agar pembayaran asal tetap dapat diaudit.

- Satu tagihan dapat dilunasi beberapa metode. Satu penerimaan dapat melunasi beberapa tagihan pelanggan yang sama. Batasi alokasi terhadap dana terkonfirmasi dan sisa tagihan. Tampilkan jatuh tempo di dashboard. Saluran pengingat pelanggan menunggu D-07 di [PRD](../prd.md).
- Tagihan Rp275.000 dengan QRIS Rp100.000, transfer Rp75.000 dan tunai Rp150.000 menghasilkan kembalian tunai Rp50.000. Laci bertambah Rp100.000. Selesaikan kelebihan nontunai melalui refund atau deposit dengan persetujuan pelanggan.
- Uang muka dan deposit merupakan kewajiban hingga digunakan atau dikembalikan. Catat setoran, pemakaian dan pengembalian per pelanggan. Cegah penggunaan saldo yang sama dua kali. Pemakaian deposit tidak menambah kas lagi.
- Refund wajib online dengan referensi pembayaran asli, alasan, bukti pencairan dan PIN Owner atau supervisor berizin. Batasi total refund terhadap sisa yang dapat dikembalikan. Gunakan metode asal secara default. Metode berbeda memerlukan persetujuan khusus. Lihat [retur POS](07-sales.md#retur-dan-penukaran).

## Laci, kas kecil dan brankas

Catat saldo pembukaan, penerimaan, pengeluaran, penarikan, transfer, setoran modal, prive, insentif langsung dan penyesuaian dengan pelaku, waktu, alasan dan dokumen sumber. Saldo awal yang sudah ada tidak boleh dibukukan ulang sebagai penerimaan.

Owner mengatur kategori kasir, batas per transaksi dan harian, kewajiban lampiran nota, ambang persetujuan serta batas uang di laci. Pengeluaran mencatat akun, kategori, penerima, nominal dan keterangan. Satu pengeluaran hanya berdampak sekali pada laci meskipun muncul di laporan biaya dan shift.

Jika laci melewati batas, sarankan setoran ke brankas. Catat pengirim dan konfirmasi penerima. Usulan untuk jeda serah terima adalah akun kas dalam perjalanan. Setiap perpindahan harus atomik dan menjaga total dana. Contoh setoran Rp2.500.000 dari laci Rp3.500.000 ke brankas Rp10.000.000 menghasilkan saldo akhir Rp1.000.000 dan Rp12.500.000.

## Pencairan dan rekonsiliasi

1. Saat pembayaran QRIS atau EDC dikonfirmasi, catat bruto pada akun perantara provider. Simpan tanggal perkiraan pencairan dan aturan biaya yang dapat dikonfigurasi.
2. Impor laporan provider atau catat pencairan manual. Alokasikan sebagian atau seluruh pembayaran ke pencairan. Simpan tanggal aktual, biaya, koreksi, bukti dan sisa bruto. Beri peringatan untuk selisih dan keterlambatan.
3. Contoh bruto Rp100.000 dicairkan dua kali. Pencairan pertama Rp60.000 mencatat bank Rp59.580 dan biaya Rp420. Sisa perantara Rp40.000. Pencairan kedua mencatat bank Rp39.720 dan biaya Rp280. Saldo perantara menjadi nol. Biaya ini hanya simulasi.
4. Cocokkan mutasi bank manual atau impor CSV/Excel di MVP. Integrasi API bank masuk fase 2. Gunakan nominal, tanggal, referensi, keterangan dan nama pengirim untuk menyarankan pasangan, termasuk beberapa pembayaran per mutasi. Pencocokan tidak menciptakan penerimaan kedua.
5. Simpan status unmatched, partially_matched, matched, disputed atau ignored_with_reason. Tampilkan selisih yang belum dijelaskan. Cegah impor dan alokasi ganda.

## Penutupan dan buku pembantu

Kasir melakukan hitung buta sesuai [domain 07](07-sales.md). Kas harapan adalah kas awal ditambah penerimaan tunai bersih setelah kembalian dan kas masuk lain, dikurangi pengeluaran, setoran ke brankas dan refund tunai. Jangan kurangi komponen yang sudah masuk angka bersih.

Owner atau Admin berizin menutup hari per outlet. Rekap shift, saldo tiap akun, rekonsiliasi, pengeluaran, selisih, transaksi digital, pencairan tertunda dan perangkat belum sinkron. Tandai angka sementara jika data belum lengkap. Sediakan ekspor PDF dan Excel. Penutupan harian terpisah dari penguncian periode akuntansi.

Ledger dana bersifat append-only. Bangun ulang saldo dari entri, koreksi melalui pembalik dan gunakan kunci unik per peristiwa sumber untuk pengiriman ulang. Setiap posting terhubung dengan jurnal otomatis. Buku besar domain 10 menjadi sumber laporan keuangan resmi.

## Rancangan tabel dan batas pencatatan

Ikuti [konvensi database](conventions.md). Gunakan ruang nama pembayaran merchant yang terpisah dari billing platform.

| Tabel | Fungsi |
|---|---|
| `financial_accounts`, `financial_account_balances` | Identitas akun dan saldo yang dapat dibangun ulang |
| `payment_methods`, `payment_method_accounts` | Aturan verifikasi, provider serta pemetaan akun per outlet dan terminal |
| `payments`, `payment_allocations` | Peristiwa pembayaran dan jumlah yang digunakan tiap dokumen |
| `cash_movements`, `cash_transfers` | Kas masuk, keluar dan perpindahan antar akun |
| `expenses`, `expense_categories` | Biaya, kategori, bukti dan kontrol nominal |
| `settlements`, `settlement_items`, `settlement_adjustments` | Pencairan provider, alokasi bruto dan selisih |
| `bank_statements`, `bank_statement_items`, `bank_reconciliations`, `bank_reconciliation_items` | Impor rekening, baris sumber dan pencocokan |
| `customer_deposits`, `customer_deposit_transactions` | Saldo dan riwayat dana pelanggan |
| `daily_closings`, `daily_closing_items` | Hasil penutupan per hari bisnis dan outlet |
| `financial_transactions`, `financial_ledger_entries` | Referensi sumber unik, akun, nilai dan pembalik |
| `financial_approvals` | Tindakan, pengaju, penyetuju, keputusan dan alasan |

Usulan integrasi menggunakan satu ID alokasi dana. Tabel alokasi [penjualan](07-sales.md) dan [pembelian](06-purchasing.md) menghubungkan ID tersebut ke tagihan masing-masing. Pembayaran supplier, refund dan insentif merujuk pergerakan dana yang sama dengan dokumen asal. Hanya domain 09 yang memutasi buku pembantu dana.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan verifikasi per metode, alokasi, kas, deposit, pencairan, rekonsiliasi dan penutupan harian. |
| 0.2 | 18 Desember 2026 | Catat pembayaran tunai dan pergerakan laci awal. |
| 0.3 | 18 Desember 2026 | Catat refund tunai dari laci. |
| 0.4 | 21 Desember 2026 | Pisahkan versi QRIS, permintaan, bukti dan penerimaan terkonfirmasi sesuai PAY-08. |
