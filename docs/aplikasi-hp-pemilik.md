# Aplikasi HP untuk pemilik

Disepakati v1.1 · 30 Desember 2026

Pemilik dapat memantau usaha, berjualan dan mengelola toko dari satu aplikasi Android. Dokumen ini memetakan layar dan urutan pengerjaan. [PRD HP-01–09](prd.md#dashboard-usaha-di-android) menjadi acuan perilaku dan kriteria penerimaan. Fitur baru masih dalam tahap desain.

## Masalah sekarang

| Kondisi di aplikasi saat ini | Akibat bagi pemilik yang bekerja sendiri |
|---|---|
| HP hanya berisi fitur kasir. Omzet, laba dan laporan hanya ada di dashboard. | Harus membuka web untuk mengetahui hasil hari ini. |
| Pendaftaran dan persiapan usaha hanya ada di web. | Tidak bisa mulai hanya dengan HP. |
| Pemilik tidak dapat mempunyai PIN kasir. | Harus membuat kasir terpisah untuk dirinya. Kasir itu memakai satu dari tiga kuota staf Lite. |
| Login pemilik di HP hanya untuk mengatur terminal dan berakhir setelah 15 menit atau saat aplikasi ditinggalkan. | Tidak cocok untuk mengecek angka beberapa kali sehari. |
| Shift wajib dibuka, dihitung dan ditutup. | Langkah serah terima uang antarorang tetap harus dijalani sendirian. |
| Dashboard mempunyai 15 menu. | Sulit menemukan hal yang dipakai setiap hari. |

Aplikasi sejenis juga memberi pemilik akses dari HP. Kasir Pintar, misalnya, menyediakan [aplikasi dashboard untuk pemilik](https://apps.apple.com/id/app/kasir-pintar-dashboard/id6471390801) dengan laporan laba rugi dan arus keuangan, terpisah dari aplikasi kasirnya. Rancangan ini menggabungkan keduanya dalam satu aplikasi.

## Alur masuk

Dari **Selamat datang**, pilih sesuai penggunaan HP (HP-01).

- **Kelola usaha** → masuk akun → Beranda → **Jual** → pilih produk → bayar → struk. Pemilik langsung memakai outlet aktif. Tidak ada langkah aktivasi kasir. Kuota mengikuti SaaS-07.
- **Siapkan kasir** → pemilik atau Admin berizin memilih outlet dan mendaftarkan terminal toko sekali → staf masuk dengan kode dan PIN. Saat berganti pengguna, pilih identitas sebelum membuka kunci. Terapkan HP-02 sebelum menampilkan data usaha.
- **Daftar** → buat usaha sesuai SaaS-01 dan HP-06 → Beranda.

Lihat [peta frame](ui-status.md#hp-pemilik) untuk kedua jalur.

## Susunan aplikasi

Navigasi bawah berisi lima menu. Empat di antaranya sama dengan navigasi dashboard versi ponsel di desain, ditambah **Jual** di tengah.

| Menu | Isi |
|---|---|
| **Beranda** | Angka hari ini dan hal yang perlu ditindak |
| **Produk** | Barang, harga, stok dan barang masuk |
| **Jual** | Layar kasir yang ada sekarang |
| **Laporan** | Statistik dan laporan per periode |
| **Lainnya** | Transaksi, pelanggan, uang, pemasok, staf, pengaturan, langganan dan Lanjutan |

### Beranda

```text
┌──────────────────────────────┐
│ Selamat sore, Sari        🔔 │
│ Hari ini ▾   Diperbarui 16.20│
│                              │
│ Penjualan         Rp1.250.000│
│ ▲ 12% dari kemarin jam sama  │
│                              │
│ Untung kotor      Transaksi  │
│ Rp380.000         34         │
│                              │
│ Perlu dicek                  │
│ • 3 barang hampir habis    › │
│ • 2 utang jatuh tempo      › │
│                              │
│ Paling laku                  │
│ Indomie Goreng        48 pcs │
├──────────────────────────────┤
│ Beranda Produk JUAL Lapor Lain│
└──────────────────────────────┘
```

- Setiap angka dapat diketuk sampai ke daftar transaksinya.
- Sebut **Untung kotor** apa adanya, yaitu penjualan dikurangi modal barang. Biaya seperti listrik dan gaji belum dikurangkan. Untung bersih ada di Laporan.
- Jika modal suatu barang belum diisi, tampilkan tanda bahwa untung belum lengkap. Jangan menampilkan angka seolah sudah pasti.
- Jika ada perangkat yang belum sinkron, tampilkan bahwa angka masih bisa bertambah.

### Bahasa sehari-hari

| Istilah dashboard | Istilah di HP |
|---|---|
| Penjualan bersih | Penjualan |
| Laba kotor | Untung kotor |
| HPP | Modal barang |
| Piutang | Utang pelanggan |
| Utang usaha | Utang ke pemasok |
| Persediaan | Stok |
| Laba rugi | Untung rugi |
| Penerimaan barang | Barang masuk |

Istilah akuntansi tetap dipakai di **Lanjutan** agar cocok dengan laporan untuk akuntan.

## Pemetaan fitur dashboard ke HP

Tahap merujuk ke [urutan pengerjaan](#urutan-pengerjaan). Kolom server menunjukkan apakah layanan yang dipakai dashboard sudah tersedia.

| Menu dashboard | Bentuk di HP | Tahap | Server |
|---|---|---|---|
| Beranda, notifikasi | Beranda dan daftar **Perlu dicek** | 1 | Ada, perlu ringkasan hemat data |
| Laporan | Penjualan per hari, jam, produk, kasir dan metode bayar. Stok menipis, stok mati, posisi stok, jatuh tempo dan rincian struk. Bagikan sebagai PDF atau Excel. | 1 | Ada |
| Pembukuan: laba rugi, arus kas | Untung rugi dan arus kas sederhana per periode | 1 | Ada |
| Penjualan | Daftar dan detail transaksi | 1 | Ada |
| Persediaan | Lihat stok (1), penyesuaian, opname dan pindah lokasi (3) | 1 dan 3 | Ada |
| Pelanggan | Lihat utang (1), tambah, terima bayaran dan atur limit (3) | 1 dan 3 | Ada |
| Pendaftaran dan persiapan usaha | Daftar, verifikasi email, isi nama, pilih jenis usaha dan paket, langsung jualan | 2 | Ada, perlu penyesuaian sesi HP |
| Katalog | Tambah dan ubah produk, harga, kategori, satuan, barcode dan promo | 3 | Ada |
| Pembelian | Barang masuk sudah ada. Tambah pemasok, bayar utang dan retur. | 3 | Ada |
| Kas & Bank | Catat pengeluaran, pemasukan, setoran dan tutup hari | 3 | Ada |
| Verifikasi pembayaran | Setujui QRIS dan transfer yang menunggu | 3 | Ada |
| Staf & Akses | Tambah karyawan, ganti PIN dan pilih hak akses sederhana | 3 | Ada |
| Perangkat & Sinkronisasi | Status perangkat, cabut perangkat dan tinjau konflik | 3 | Ada |
| Pengaturan | Profil usaha, pajak, QRIS, struk dan keamanan akun | 3 | Ada |
| Langganan | Lihat status sesuai HP-09. | 3 | Ada |
| F&B | Tambah menu dan resep (3), produksi dan pengaturan meja (4). Tidak tampil untuk retail. | 3 dan 4 | Ada |
| Pembukuan lengkap | Jurnal, neraca, aset, saldo awal dan tutup buku | 4 | Ada |
| Rekonsiliasi bank | Cocokkan mutasi dan unggah berkas bank dari HP | 4 | Ada |
| Aktivitas & Audit | Riwayat perubahan dan peringatan | 4 | Ada |
| Impor Excel, cetak label | Pilih berkas dari HP dan cetak lewat printer thermal | 4 | Sebagian |

Setelah tahap 3, pemilik Lite tidak memerlukan dashboard untuk kegiatan sehari-hari. Dashboard tetap tersedia untuk semua paket.

## Acuan desain dan teknis

- [Status UI](ui-status.md#hp-pemilik) memetakan layar di POS.pen.
- [TDD 06](technical/06-authentication.md#target-autentikasi-hp-pemilik) dan [domain identitas](database/02-auth.md#target-identitas-hp) memisahkan sesi, PIN dan izin.
- [TDD 12](technical/12-mobile.md#target-dashboard-android) menjelaskan navigasi, ringkasan dan penyimpanan hasil terakhir.
- [Paket](database/03-subscription.md#paket-dan-harga), [sinkronisasi](sinkronisasi-offline.md#hak-berjualan) dan [shift](database/07-sales.md#target-shift-pemilik) menjabarkan batas transaksi dan pemulihan.

## Urutan pengerjaan

| Tahap | Hasil bagi pemilik | Isi |
|---|---|---|
| **1. Pantau** | Semua statistik dapat dilihat dari HP | Login pemilik yang bertahan, navigasi baru, Beranda, Laporan, untung rugi, transaksi, lihat stok dan utang |
| **2. Jualan sendiri** | Bisa mulai dan berjualan hanya dengan HP | Daftar di HP, pilih jenis usaha, PIN pemilik, shift otomatis, Tutup hari dan pembatasan offline untuk Lite |
| **3. Kelola** | Kegiatan harian tidak memerlukan dashboard | Produk atau menu dan resep, stok, pelanggan, pengeluaran, pemasok, staf, pengaturan dan langganan |
| **4. Lanjutan** | Cakupan setara dengan dashboard | Produksi F&B dan pengaturan meja, pembukuan lengkap, rekonsiliasi, audit, impor dan label |

Setiap tahap dapat dirilis sendiri dan dipecah menjadi beberapa PR. Tahap 1 didahulukan karena langsung menjawab kebutuhan utama dan sebagian besar layanannya sudah tersedia.

Tahap 4 masih berupa calon cakupan. Tinjau pemakaian setelah tahap 3 sebelum memutuskan fitur lanjutan.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 30 Desember 2026 | Usulkan tampilan pemilik di HP, mode jualan sendiri, pemetaan fitur dashboard dan urutan pengerjaan. |
| 0.2 | 30 Desember 2026 | Catat keputusan pemilik produk. Tambahkan pilihan jenis usaha, akses tampilan pemilik dan batas offline Lite. |
| 1.0 | 30 Desember 2026 | Pindahkan keputusan ke PRD dan hubungkan peta fitur ke desain serta rancangan teknis. |
| 1.1 | 30 Desember 2026 | Bedakan jalur HP pribadi dan HP toko serta hapus langkah aktivasi pemilik. |
