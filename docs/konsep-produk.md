# Dokumen Konsep — Aplikasi POS untuk UMKM

Draft v0.6 · 17 Desember 2026 · [PRD MVP](prd.md)

> **Cara baca:** Bagian bertanda **[ASUMSI]** adalah usulan dari penulis yang belum dikonfirmasi. Semua pertanyaan yang perlu diputuskan dikumpulkan di [Bagian 12](#12-pertanyaan-terbuka-untuk-direview).

---

## Keputusan produk

Sejak rilis pertama, aplikasi dijual sebagai **SaaS berlangganan** untuk **retail dan F&B**. Keduanya mendapat **pembukuan lengkap**, dari saldo awal hingga tutup buku. Pemilik bisa menelusuri angka laporan sampai ke transaksi kasir atau gudang.

Lihat [stack teknologi](tech-stack.md) dan [sinkronisasi offline](sinkronisasi-offline.md) untuk rincian teknis.

Rincian paket, batas outlet, dan fitur per fase di Bagian 11 masih berupa usulan.

## Daftar Isi

1. [Latar Belakang & Masalah](#1-latar-belakang--masalah)
2. [Visi Produk](#2-visi-produk)
3. [Target Pengguna](#3-target-pengguna)
4. [Gambaran Modul](#4-gambaran-modul)
5. [Detail Modul](#5-detail-modul)
6. [Konsep Perhitungan HPP](#6-konsep-perhitungan-hpp)
7. [Konsep Pembukuan Otomatis](#7-konsep-pembukuan-otomatis)
8. [Alur Utama (User Flow)](#8-alur-utama-user-flow)
9. [Kebutuhan Non-Fungsional](#9-kebutuhan-non-fungsional)
10. [Referensi Kompetitor](#10-referensi-kompetitor)
11. [Usulan Pembagian Fase](#11-usulan-pembagian-fase)
12. [Pertanyaan Terbuka untuk Direview](#12-pertanyaan-terbuka-untuk-direview)
13. [Glosarium](#13-glosarium)

---

## 1. Latar Belakang & Masalah

Kebanyakan UMKM di Indonesia masih mencatat transaksi pakai buku tulis, Excel, atau sama sekali tidak mencatat. Masalah yang sering muncul:

| Masalah | Dampak |
|---|---|
| Tidak tahu **HPP sebenarnya** per produk | Harga jual ditebak, bisa jualan rugi tanpa sadar |
| Stok tidak tercatat rapi | Barang habis tanpa ketahuan, barang hilang/kadaluarsa, modal "nyangkut" |
| Uang usaha dan uang pribadi tercampur | Tidak tahu usaha untung atau rugi |
| Tidak ada laporan keuangan | Susah mengajukan KUR/pinjaman, susah hitung pajak |
| Kasir manual | Antrian lama, salah hitung kembalian, rawan kecurangan karyawan |
| Aplikasi yang ada terpisah-pisah | Kasir di satu aplikasi, stok di Excel, pembukuan di buku → datanya tidak nyambung |

**Inti masalahnya:** pemilik UMKM tidak punya satu sumber data yang menghubungkan *penjualan → stok → modal → untung/rugi*.

## 2. Visi Produk

> **Satu aplikasi yang membuat pemilik UMKM tahu persis berapa untungnya, tanpa harus paham akuntansi.**

Prinsip produk:

1. **Pembukuan terjadi sendiri.** Setiap transaksi kasir, pembelian, dan stok otomatis menghasilkan jurnal. User tidak perlu tahu istilah debit/kredit.
2. **HPP selalu akurat.** HPP dihitung otomatis dari harga beli asli (dan resep untuk F&B), bukan diisi manual.
3. **Bisa jalan tanpa internet.** Kasir tetap bisa jualan saat sinyal hilang.
4. **Gampang dipakai.** Kasir baru bisa paham dalam 15 menit. Bahasa yang dipakai bahasa sehari-hari, bukan istilah akuntansi.
5. **Murah untuk mulai.** Bisa jalan di HP/tablet Android biasa + printer thermal bluetooth.

## 3. Target Pengguna

### 3.1 Segmen Usaha

| Segmen | Contoh | Kebutuhan khas |
|---|---|---|
| **F&B** | Kedai kopi, warung makan, bakery | Resep/BOM, modifier (level pedas, extra shot), meja/dine-in, pajak resto (PB1) |
| **Retail** | Toko kelontong, minimarket, toko bangunan | Barcode, banyak SKU, satuan bertingkat (pcs/pak/dus), harga grosir |
| **Retail fashion/aksesoris** | Distro, toko baju | Varian (ukuran × warna), musim/koleksi |
| **Retail + F&B [ASUMSI]** | Kedai kopi yang juga menjual biji kopi kemasan | Barang dan menu dalam satu struk, stok dan laporan terpadu |

**[ASUMSI]** Target awal 1–5 outlet dan 1–20 karyawan. Item jasa tetap tersedia sebagai pelengkap. Alur khusus bisnis jasa di luar MVP.

### 3.2 Persona & Peran

| Peran | Siapa | Yang dilakukan di aplikasi |
|---|---|---|
| **Owner** | Pemilik usaha, sering tidak di toko | Lihat dashboard dan laporan dari HP, atur harga, approve |
| **Manajer/Admin** | Kepala toko | Kelola produk, pembelian, stok opname, karyawan |
| **Kasir** | Karyawan front | Transaksi penjualan, buka/tutup shift |
| **Staf Gudang** | Karyawan back | Terima barang, transfer stok, stok opname |
| **Akuntan/Konsultan** | Internal atau eksternal | Lihat dan ekspor laporan. Owner dapat memberi izin jurnal penyesuaian dan rekonsiliasi |

## 4. Gambaran Modul

```
┌─────────────────────────────────────────────────────────────────┐
│                         DASHBOARD OWNER                         │
│        (omzet, laba, produk terlaris, stok menipis, kas)        │
└─────────────────────────────────────────────────────────────────┘
        │              │               │               │
┌───────▼──────┐ ┌─────▼──────┐ ┌──────▼──────┐ ┌──────▼───────┐
│    KASIR     │ │   GUDANG   │ │  PEMBELIAN  │ │  PEMBUKUAN   │
│    (POS)     │ │ (Inventori)│ │ & SUPPLIER  │ │ (Akuntansi)  │
└───────┬──────┘ └─────┬──────┘ └──────┬──────┘ └──────▲───────┘
        │              │               │               │
        └──────────────┴───────┬───────┴───────────────┘
                               │ setiap transaksi
                        ┌──────▼──────┐
                        │  MESIN HPP  │──── jurnal otomatis ────┘
                        └─────────────┘

Data master: Produk · Pelanggan · Supplier · Karyawan · Outlet · Gudang
```

Daftar modul:

1. **Kasir (POS)** — transaksi penjualan
2. **Produk & Katalog** — data master barang, jasa, varian, resep
3. **Gudang (Inventori)** — stok, mutasi, transfer, opname
4. **Pembelian & Supplier** — PO, penerimaan barang, hutang ke supplier
5. **Mesin HPP** — hitung modal per item secara otomatis
6. **Pembukuan** — jurnal, kas & bank, laporan keuangan
7. **Pelanggan (CRM ringan)** — data pelanggan, piutang, poin
8. **Karyawan & Shift** — akun, hak akses, shift, setoran kas
9. **Laporan & Dashboard**
10. **Pengaturan** — outlet, pajak, struk, printer, metode pembayaran

## 5. Detail Modul

### 5.1 Kasir (POS)

**Fitur inti:**
- Cari produk lewat nama, kategori (grid bergambar), atau **scan barcode** (kamera / scanner USB/bluetooth)
- Keranjang: ubah qty, catatan per item, **varian & modifier** (misal: "Es Kopi — Large — Less Sugar + Extra Shot")
- **Diskon** per item / per transaksi (nominal atau persen), promo terjadwal
- **Pajak & service charge** yang bisa diatur (PPN / PB1 / service)
- **Banyak metode bayar:** tunai, QRIS, debit/kredit (EDC), transfer, e-wallet, **split payment** (sebagian tunai, sebagian QRIS)
- Hitung kembalian + tombol nominal cepat (Rp50rb, Rp100rb, uang pas)
- **Simpan pesanan (hold/open bill)** — untuk F&B dine-in atau pelanggan yang belum bayar
- **Split bill** (F&B)
- Pilih pelanggan → poin / harga khusus / bayar tempo (piutang)
- **Struk:** cetak (printer thermal 58/80mm), kirim via WhatsApp, atau struk digital (link)
- **Void / refund / retur** — wajib PIN supervisor, tercatat di log
- **Mode offline** — transaksi tetap jalan, sinkron saat online lagi

**Shift kasir:**
- Buka shift: input **kas awal (modal kembalian)**
- Selama shift: catat **kas masuk/keluar** kecil (misal beli es batu Rp10rb dari laci)
- Tutup shift: kasir input uang fisik → sistem bandingkan dengan seharusnya → **selisih kas** tercatat
- Laporan shift: total per metode bayar, jumlah transaksi, void/refund

**F&B sejak MVP:** manajemen meja, kirim pesanan ke dapur (printer dapur), tipe pesanan (dine-in / take away / ojol).

### 5.2 Produk & Katalog

- **Tipe item:**
  - *Barang jadi* — dibeli lalu dijual lagi (retail)
  - *Barang racikan/produksi* — dibuat dari bahan baku lewat **resep (BOM)** (F&B)
  - *Bahan baku* — tidak dijual langsung, dipakai di resep
  - *Jasa* — tanpa stok (potong rambut, ongkos pasang)
  - *Paket/bundling* — gabungan beberapa item
- Kategori, SKU, barcode, foto
- **Varian** (ukuran, warna) — tiap varian punya stok & harga sendiri
- **Modifier/add-on** — bisa mempengaruhi harga dan memotong stok bahan (misal extra shot memotong 18g kopi)
- **Satuan bertingkat** — beli per dus (isi 24), jual per pcs, dengan konversi otomatis
- **Harga bertingkat** — harga ecer, grosir (min. qty), harga per outlet, harga per golongan pelanggan
- Batas stok minimum → notifikasi stok menipis
- **[ASUMSI fase 2]** Tanggal kadaluarsa & nomor batch (penting untuk makanan/obat/kosmetik)
- Import/export produk via Excel (untuk migrasi awal)

### 5.3 Gudang (Inventori)

- **Lokasi stok:** tiap outlet punya minimal 1 gudang. Bisa ditambah gudang pusat **[ASUMSI fase 2: multi-gudang]**
- **Kartu stok** per item — riwayat semua mutasi masuk/keluar beserta sumbernya (penjualan, pembelian, transfer, opname, produksi, retur, rusak)
- **Penerimaan barang** — dari PO atau tanpa PO, bisa terima sebagian
- **Transfer stok** antar gudang/outlet (kirim → dalam perjalanan → diterima)
- **Stok opname** — hitung fisik, bandingkan dengan sistem, catat selisih + alasan. Bisa opname sebagian (per kategori/rak)
- **Penyesuaian stok** — barang rusak, hilang, kadaluarsa, dipakai sendiri
- **Produksi** (F&B/bakery) — misal produksi 50 roti dari adonan → bahan baku berkurang, stok roti bertambah dengan HPP hasil produksi
- Notifikasi stok menipis & saran jumlah reorder
- **Nilai persediaan** — total modal yang tertahan di stok, real-time

### 5.4 Pembelian & Supplier

- Data supplier (kontak, termin pembayaran, riwayat harga)
- **Purchase Order (PO)** → kirim ke supplier via WhatsApp/PDF
- **Penerimaan barang** dari PO → stok bertambah, HPP terupdate
- **Biaya tambahan pembelian (landed cost)** — ongkir, biaya bongkar → dibebankan ke HPP barang
- **Faktur pembelian** — tunai atau tempo → otomatis jadi **hutang usaha**
- **Pembayaran hutang** — sebagian/lunas, pengingat jatuh tempo
- **Retur pembelian**
- Riwayat harga beli per supplier → bantu bandingkan supplier

### 5.5 Pembukuan

Lihat detail di [Bagian 7](#7-konsep-pembukuan-otomatis). Fitur yang terlihat oleh user:

- **Kas & Bank** — daftar akun kas (laci kasir, kas kecil, rekening BCA, saldo QRIS, dst), saldo real-time, transfer antar akun
- **Catat pengeluaran** — form sederhana: "Bayar listrik Rp500rb dari Kas" → jurnal otomatis
- **Catat pemasukan lain** — pendapatan di luar penjualan
- **Modal & Prive** — pemilik setor modal / ambil uang pribadi (agar uang usaha & pribadi terpisah)
- **Hutang & Piutang** — daftar, umur hutang/piutang, pengingat
- **Jurnal umum** — tersedia sejak MVP untuk pengguna berizin, termasuk jurnal penyesuaian dan pembalik
- **Daftar akun (Chart of Accounts)** — template bawaan sesuai jenis usaha, bisa ditambah
- **Tutup buku** bulanan — mengunci periode supaya data lama tidak berubah
- **Laporan keuangan:**
  - Laba Rugi
  - Neraca
  - Arus Kas
  - Buku Besar
  - Neraca saldo dan laporan perubahan ekuitas
  - Catatan atas laporan keuangan
- **Rekonsiliasi** kas, bank, dan pencairan QRIS dengan transaksi serta biaya terkait
- **Aset tetap** dengan jadwal penyusutan dan jurnal bulanan
- **[ASUMSI]** Format laporan mengacu pada SAK EMKM dan perlu ditinjau akuntan. Rekap pajak direncanakan pada fase 3.

### 5.6 Pelanggan

- Data pelanggan (nama, no. HP), riwayat belanja
- **Piutang / kasbon** — jual tempo, pengingat tagihan via WhatsApp
- **[ASUMSI fase 2]** Program poin/membership, golongan harga (member, reseller)

### 5.7 Karyawan & Hak Akses

- Akun per karyawan, login pakai PIN (cepat untuk kasir)
- **Hak akses berbasis peran** (lihat 3.2), bisa dikustom per izin (misal kasir boleh diskon maks. 10%)
- Penugasan karyawan ke outlet tertentu
- **Log aktivitas (audit trail)** — siapa melakukan apa dan kapan (void, ubah harga, hapus transaksi)
- **[ASUMSI fase 3]** Absensi & komisi penjualan; payroll di luar lingkup awal

### 5.8 Laporan & Dashboard

**Dashboard owner (HP-friendly):**
- Omzet hari ini vs kemarin / minggu lalu
- Laba kotor & laba bersih (estimasi)
- Produk terlaris & paling menguntungkan
- Stok menipis, hutang jatuh tempo, piutang belum dibayar
- Saldo kas & bank

**Laporan:**
- Penjualan: per periode, per produk, per kategori, per kasir, per metode bayar, per jam (jam ramai)
- **Margin per produk** (harga jual − HPP) — fitur kunci
- Stok: posisi stok, kartu stok, nilai persediaan, selisih opname, barang lambat laku (slow moving)
- Pembelian: per supplier, per produk
- Shift & selisih kas
- Keuangan (lihat 5.5)
- Semua laporan bisa **diekspor ke Excel/PDF**

### 5.9 Pengaturan

- Profil usaha & outlet (logo, alamat, NPWP)
- Pajak: aktif/nonaktif, tarif, harga sudah termasuk pajak atau belum
- Template struk (header, footer, logo, info sosmed)
- Printer (bluetooth/USB/LAN), cash drawer
- Metode pembayaran & biaya MDR-nya
- Metode HPP (lihat [Bagian 6](#6-konsep-perhitungan-hpp))
- Penomoran dokumen (format nomor invoice, PO, dst)

## 6. Konsep Perhitungan HPP

HPP (Harga Pokok Penjualan) = modal dari barang yang terjual. Ini fitur pembeda utama, jadi harus akurat dan **bisa ditelusuri** (user bisa klik dan lihat asal angkanya).

### 6.1 Metode Penilaian Persediaan

| Metode | Cara kerja | Cocok untuk |
|---|---|---|
| **Rata-rata Tertimbang Bergerak (Moving Average)** — **[ASUMSI: default]** | Setiap kali barang masuk, harga rata-rata dihitung ulang | Mayoritas UMKM: sederhana, stabil, mudah dipahami |
| **FIFO (Masuk Pertama Keluar Pertama)** | Barang yang dibeli lebih dulu dianggap terjual lebih dulu | Barang yang punya kadaluarsa, atau harga belinya sering naik turun |

> Usulan: metode dipilih **per usaha di awal** dan tidak bisa diganti sembarangan (mengganti metode di tengah jalan akan mengacaukan laporan).

**Contoh — Moving Average:**

| Kejadian | Qty | Harga/unit | Nilai | Stok | Nilai stok | Rata-rata |
|---|---|---|---|---|---|---|
| Stok awal | 10 | 5.000 | 50.000 | 10 | 50.000 | 5.000 |
| Beli | 20 | 6.000 | 120.000 | 30 | 170.000 | **5.666,67** |
| Jual | 15 | 5.666,67 | **85.000 (HPP)** | 15 | 85.000 | 5.666,67 |

**Contoh yang sama — FIFO:** jual 15 = 10 × 5.000 + 5 × 6.000 = **HPP 80.000**. Sisa stok: 15 × 6.000 = 90.000.

### 6.2 HPP Produk Racikan (Resep / BOM) — untuk F&B

HPP produk = jumlah (takaran bahan × HPP per satuan bahan) + bahan kemasan.

**Contoh — Es Kopi Susu Gula Aren:**

| Bahan | Harga beli | HPP/satuan | Takaran | Biaya |
|---|---|---|---|---|
| Biji kopi | Rp200.000 / 1 kg | Rp200 / g | 18 g | 3.600 |
| Susu segar | Rp20.000 / 1 L | Rp20 / ml | 150 ml | 3.000 |
| Gula aren cair | Rp40.000 / 1 L | Rp40 / ml | 20 ml | 800 |
| Es batu | — | — | 1 porsi | 300 |
| Cup + tutup + sedotan | — | — | 1 set | 1.500 |
| **HPP** | | | | **9.200** |
| Harga jual | | | | 22.000 |
| **Laba kotor** | | | | **12.800 (58%)** |

Perilaku sistem:
- Saat Es Kopi Susu terjual, **stok bahan baku langsung berkurang** sesuai resep (*backflush*)
- Kalau harga beli susu naik, **HPP resep ikut terupdate otomatis** → owner dapat peringatan "margin Es Kopi Susu turun dari 58% ke 52%"
- Modifier bisa punya resep sendiri (Extra Shot = +18 g kopi = +Rp3.600 HPP)
- **Resep bertingkat** — misal "Saus Bumbu" dibuat dulu dari bahan baku, lalu dipakai di beberapa menu
- **[ASUMSI]** Opsional: faktor *waste/penyusutan* per bahan (misal sayur 10% terbuang)

### 6.3 Biaya Tambahan Pembelian (Landed Cost)

Ongkir dan biaya lain saat pembelian dimasukkan ke HPP, dibagi proporsional (berdasarkan nilai, qty, atau berat).

> Contoh: beli 100 pcs A (Rp1jt) + 50 pcs B (Rp1jt), ongkir Rp200rb → dibagi berdasarkan nilai: A dapat Rp100rb (+Rp1.000/pcs), B dapat Rp100rb (+Rp2.000/pcs).

### 6.4 Kasus Khusus yang Harus Ditangani

| Kasus | Usulan perilaku |
|---|---|
| **Stok minus** (jual saat stok sistem 0, karena belum input pembelian) | Diizinkan (pengaturan) supaya kasir tidak terhambat. HPP sementara pakai HPP terakhir, lalu **dikoreksi otomatis** saat pembelian diinput |
| **Pembelian diinput mundur** (backdate) | Hitung ulang HPP sejak tanggal tersebut — selama periodenya belum ditutup |
| **Retur penjualan** | Barang kembali ke stok dengan HPP saat terjual |
| **Retur pembelian** | Stok keluar dengan harga beli asli |
| **Barang gratis/bonus dari supplier** | Masuk stok dengan harga 0 → menurunkan rata-rata |
| **Transfer antar gudang** | Membawa HPP dari gudang asal |
| **Item jasa** | HPP = 0, atau bisa diisi biaya tetap (misal komisi tukang) |

**[ASUMSI]** HPP dihitung **per gudang**, bukan gabungan seluruh usaha. Ini perlu diputuskan (lihat pertanyaan terbuka).

## 7. Konsep Pembukuan Otomatis

Pembukuan menggunakan **double-entry (debit–kredit)** di balik layar, tetapi user hanya melihat bahasa sederhana. Setiap transaksi operasional otomatis membuat jurnal.

### 7.1 Pemetaan Transaksi → Jurnal

| Transaksi (bahasa user) | Debit | Kredit |
|---|---|---|
| **Penjualan tunai** Rp22.000, HPP Rp9.200 | Kas 22.000<br>HPP 9.200 | Penjualan 22.000<br>Persediaan 9.200 |
| **Penjualan QRIS** (MDR 0,3%) | Saldo QRIS / Bank (nett)<br>Beban MDR | Penjualan |
| **Penjualan + pajak** (bila PKP / PB1) | Kas | Penjualan<br>Hutang Pajak (PPN Keluaran / PB1) |
| **Diskon** | Diskon Penjualan | (mengurangi Kas/Piutang) |
| **Penjualan tempo/kasbon** | Piutang Usaha | Penjualan |
| **Pelanggan bayar kasbon** | Kas | Piutang Usaha |
| **Beli barang tempo** | Persediaan | Hutang Usaha |
| **Beli barang tunai** | Persediaan | Kas |
| **Bayar hutang supplier** | Hutang Usaha | Kas/Bank |
| **Bayar listrik/sewa/gaji** | Beban terkait | Kas/Bank |
| **Stok opname — kurang** | Beban Selisih Persediaan | Persediaan |
| **Stok opname — lebih** | Persediaan | Pendapatan Selisih Persediaan |
| **Barang rusak/kadaluarsa** | Beban Kerusakan Persediaan | Persediaan |
| **Selisih kas shift (kurang)** | Beban Selisih Kas | Kas |
| **Owner setor modal** | Kas | Modal Pemilik |
| **Owner ambil uang pribadi** | Prive | Kas |
| **Refund penjualan** | Retur Penjualan<br>Persediaan | Kas<br>HPP |

### 7.2 Aturan Pembukuan

- Jurnal otomatis **tidak bisa diedit langsung**. Untuk memperbaiki, edit/batalkan transaksi sumbernya, atau buat jurnal koreksi
- Setiap jurnal selalu terhubung ke dokumen sumber (struk, faktur, opname) → bisa ditelusuri
- **Tutup buku** mengunci periode. Membuka kembali hanya bisa dilakukan Owner dan tercatat di log
- Saldo awal (migrasi) diinput saat onboarding: kas, stok awal + harga, hutang, piutang, modal

### 7.3 Chart of Accounts Bawaan **[ASUMSI]**

```
1 ASET            1-1 Kas (Laci Kasir, Kas Kecil) · 1-2 Bank · 1-3 Saldo E-wallet/QRIS
                  1-4 Piutang Usaha · 1-5 Persediaan · 1-6 Aset Tetap (peralatan)
2 KEWAJIBAN       2-1 Hutang Usaha · 2-2 Hutang Pajak · 2-3 Hutang Bank/KUR
3 EKUITAS         3-1 Modal Pemilik · 3-2 Prive · 3-3 Laba Ditahan
4 PENDAPATAN      4-1 Penjualan · 4-2 Diskon & Retur Penjualan · 4-3 Pendapatan Lain
5 HPP             5-1 HPP · 5-2 Selisih & Kerusakan Persediaan
6 BEBAN           6-1 Gaji · 6-2 Sewa · 6-3 Listrik & Air · 6-4 MDR/Biaya Bank
                  6-5 Pemasaran · 6-6 Penyusutan · 6-9 Beban Lain
```

## 8. Alur Utama (User Flow)

### 8.1 Onboarding

```
Daftar → Buat ruang usaha → Pilih paket → Isi profil & outlet
→ Pilih retail, F&B, atau keduanya → Impor produk dan/atau susun resep
→ Isi stok dan harga modal → Masukkan saldo awal dan cek keseimbangan

→ Hubungkan printer → Transaksi pertama
```
Target **[ASUMSI]** untuk usaha baru dengan katalog kecil adalah transaksi pertama dalam 30 menit. Migrasi saldo usaha berjalan diukur terpisah.

### 8.2 Penjualan

```
Buka shift (input kas awal) → Pilih produk/scan → Atur qty, varian, diskon
→ Pilih metode bayar → Bayar → Cetak/kirim struk
   └─(di belakang layar) stok berkurang → HPP dihitung → jurnal dibuat
→ ... → Tutup shift (hitung uang fisik) → Laporan shift
```

**Contoh transaksi campuran [ASUMSI]** — Pelanggan memesan kopi Rp25.000 dengan HPP resep Rp9.000 dan membeli satu bungkus biji kopi Rp80.000 dengan modal Rp55.000. Kasir mengirim menu ke dapur dan memindai barcode kemasan. Setelah pembayaran tunai, kas dan penjualan bertambah Rp105.000. Sistem mengurangi bahan sesuai resep serta satu kemasan. HPP tercatat Rp64.000 dan laba kotor Rp41.000. Jika pelanggan membagi tagihan, stok dan HPP tetap tercatat satu kali.

### 8.3 Pembelian

```
Buat PO → Kirim ke supplier (WA/PDF) → Barang datang → Terima barang (cek qty)
→ Input faktur (harga final, ongkir) → Stok bertambah + HPP terupdate + Hutang tercatat
→ Bayar hutang saat jatuh tempo
```

### 8.4 Stok Opname

```
Buat sesi opname (semua/per kategori) → Bekukan stok sistem sebagai acuan
→ Staf hitung fisik (bisa pakai scan di HP) → Review selisih + alasan
→ Approve (Manajer/Owner) → Stok disesuaikan + jurnal selisih dibuat
```

### 8.5 Tutup Buku Bulanan

```
Cek checklist (semua shift ditutup, opname selesai, pembelian sudah diinput)
→ Pastikan semua perangkat sudah sinkron → Cocokkan kas, bank, QRIS dan stok
→ Cocokkan piutang dan utang dengan buku besar → Catat penyusutan dan penyesuaian
→ Cek neraca saldo → Tinjau laporan keuangan dan catatan → Owner mengunci periode
```

## 9. Kebutuhan Non-Fungsional

| Aspek | Kebutuhan |
|---|---|
| **Offline-first** | Kasir harus bisa transaksi tanpa internet minimal 1×24 jam, lalu sinkron otomatis. Konflik stok diselesaikan di server |
| **Perangkat** | Android tablet/HP (min. Android 8, RAM 2GB) sebagai prioritas; web untuk back-office & owner. **[ASUMSI]** iOS dan desktop di fase berikutnya |
| **Hardware** | Printer thermal bluetooth/USB 58 & 80mm, barcode scanner, cash drawer, EDC (opsional) |
| **Performa** | Tambah item ke keranjang < 200ms; transaksi selesai < 2 detik; katalog 10.000 SKU tetap lancar |
| **Multi-tenant** | Satu sistem untuk banyak usaha, data antar usaha terisolasi penuh |
| **Keamanan** | Login PIN/password, hak akses per peran, audit trail, enkripsi data, backup harian otomatis |
| **Akurasi angka** | Uang & qty pakai tipe desimal (bukan float); aturan pembulatan konsisten |
| **Data & privasi** | Patuh UU Pelindungan Data Pribadi (UU PDP); data pelanggan bisa diekspor/dihapus |
| **Bahasa** | Bahasa Indonesia (utama), Inggris (opsional) |
| **Zona waktu** | Mendukung WIB/WITA/WIT per outlet |

### Operasional SaaS **[ASUMSI]**

- Setiap usaha memiliki ruang data terpisah. Hak akses, pencarian, ekspor, cadangan dan sinkronisasi offline dibatasi ke usaha yang aktif.
- Owner mengelola paket, undangan staf, tagihan dan perpanjangan. Tagihan langganan aplikasi terpisah dari struk pelanggan toko.
- Jika pembayaran terlambat, beri pemberitahuan dan masa tenggang. Setelahnya Owner tetap bisa membaca dan mengekspor data serta menyinkronkan transaksi tertunda. Perpanjangan memulihkan akses transaksi.

### Integrasi **[ASUMSI — diurutkan berdasarkan prioritas]**

1. **QRIS dinamis** (lewat payment gateway, misal Midtrans/Xendit/DOKU) — nominal otomatis di QR, status bayar otomatis terkonfirmasi
2. **WhatsApp** — kirim struk, tagihan, PO
3. **Ekspor Excel/PDF**
4. Marketplace & ojol (GoFood, GrabFood, ShopeeFood, Tokopedia, Shopee) — sinkron stok & pesanan
5. e-Faktur / Coretax (untuk usaha yang sudah PKP)

## 10. Referensi Kompetitor

| Produk | Kelebihan yang bisa ditiru | Celah yang bisa dimanfaatkan |
|---|---|---|
| **Moka POS** | Kasir F&B matang, integrasi ojol | Mahal untuk mikro; pembukuan terbatas |
| **Majoo** | Modul lengkap (kasir + akuntansi + CRM) | Kompleks, kurva belajar tinggi |
| **Pawoon** | Mudah dipakai | Fitur inventori & akuntansi dasar |
| **Olsera** | Retail & online store | — |
| **Kasir Pintar / iReap** | Gratis/murah, ringan | HPP & pembukuan sangat sederhana |
| **Jurnal.id / Accurate** | Akuntansi lengkap | Bukan POS; terlalu "akuntan" untuk UMKM |

**Usulan positioning [ASUMSI]:** *"Kasir yang sekaligus jadi pembukuan"* — sederhananya seperti Kasir Pintar, tetapi HPP dan laporan keuangannya seakurat software akuntansi.

## 11. Usulan Pembagian Fase

### Fase 1 — MVP SaaS untuk retail dan F&B dengan pembukuan lengkap

**[ASUMSI]** Satu outlet dan satu gudang per usaha pada rilis pertama. Platform melayani banyak usaha terpisah.

- **SaaS** — pendaftaran mandiri, paket, tagihan, perpanjangan, isolasi data dan undangan Owner, Admin, Kasir, Gudang serta Akuntan.
- **Kasir bersama** — shift, diskon, pembayaran tunai dan nontunai, QRIS manual, struk cetak dan WA, void, refund serta transaksi offline.
- **Retail** — impor Excel, kategori, SKU, barcode, varian, konversi satuan dan harga grosir.
- **F&B** — resep dan modifier yang mengubah konsumsi bahan, produksi per batch, meja, makan di tempat, bungkus, pesanan ojol manual, open bill, split bill dan printer dapur.
- **Gudang dan pembelian** — supplier, faktur tunai atau tempo, penerimaan, retur, kartu stok, penyesuaian, opname, Moving Average dan alokasi ongkir.
- **Pembukuan** — seluruh fungsi Bagian 5.5 dan 7, termasuk saldo awal, jurnal otomatis dan manual, utang dan piutang, rekonsiliasi, penyusutan, laporan keuangan dan tutup buku.
- **Laporan operasional** — penjualan, margin barang dan menu, stok serta shift.

### Fase 2 — Ekspansi outlet dan operasional

- Multi-outlet, multi-gudang, transfer stok dan laporan gabungan
- Purchase Order dan layar dapur digital
- Membership, poin dan golongan harga pelanggan
- QRIS dinamis via payment gateway
- FIFO, kedaluwarsa dan pelacakan nomor batch
- Peran tambahan dan izin kustom

### Fase 3 — Ekspansi
- Integrasi marketplace & ojol
- Toko online / pemesanan mandiri (QR menu)
- Rekap pajak, e-Faktur/Coretax
- Absensi & komisi karyawan
- Insight otomatis: prediksi stok, saran harga, deteksi anomali kasir
- Aplikasi iOS / desktop

## 12. Pertanyaan Terbuka untuk Direview

Diurutkan dari yang paling mempengaruhi desain:

**Bisnis & produk**
1. Langganan dihitung per usaha, per outlet, atau berdasarkan paket fitur?
2. Berapa lama masa uji coba dan masa tenggang pembayaran?
3. Apakah satu outlet dan satu gudang per usaha cukup untuk rilis pertama?
4. Siapa calon pengguna pilot dari masing-masing segmen?

**Fungsional**

5. Apakah satu outlet perlu bisa menjual barang retail dan menu F&B dalam satu struk sejak MVP?
6. Metode HPP: cukup Moving Average, atau FIFO juga wajib dari awal?
7. HPP dihitung **per gudang** atau **gabungan seluruh usaha**?
8. Apakah stok minus diizinkan secara default?
9. Perlu dukungan usaha **PKP (PPN)** sejak MVP, atau fokus ke non-PKP dulu?
10. Apakah perlu integrasi payment gateway (QRIS dinamis) di MVP, atau cukup QRIS statis yang dikonfirmasi manual oleh kasir?

**Teknis**
11. Model HP, tablet, printer, scanner dan laci kas mana yang akan dipakai untuk uji kasir?
12. Siapa tim pelaksana dan siapa pengguna pilot?
13. Target waktu rilis MVP?

## 13. Glosarium

| Istilah | Arti |
|---|---|
| **HPP** | Harga Pokok Penjualan — modal dari barang yang terjual |
| **BOM / Resep** | Bill of Materials — daftar bahan & takaran untuk membuat satu produk |
| **Moving Average** | Metode HPP rata-rata yang dihitung ulang tiap barang masuk |
| **FIFO** | First In First Out — barang pertama masuk dianggap pertama keluar |
| **Landed cost** | Biaya tambahan pembelian (ongkir, dll) yang dimasukkan ke modal barang |
| **Stok opname** | Penghitungan fisik stok untuk dicocokkan dengan sistem |
| **Prive** | Pengambilan uang usaha oleh pemilik untuk keperluan pribadi |
| **MDR** | Merchant Discount Rate — potongan biaya per transaksi non-tunai |
| **PKP** | Pengusaha Kena Pajak — usaha yang wajib memungut PPN |
| **PB1** | Pajak Barang dan Jasa Tertentu (dulu pajak restoran), pajak daerah |
| **SAK EMKM** | Standar Akuntansi Keuangan untuk Entitas Mikro, Kecil, dan Menengah |
| **Backflush** | Pemotongan stok bahan baku otomatis saat produk jadi terjual |
| **Tutup buku** | Mengunci periode akuntansi agar data tidak bisa diubah lagi |

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Draft awal konsep POS UMKM. |
| 0.2 | 17 Desember 2026 | Tetapkan SaaS, retail dan F&B serta pembukuan lengkap sejak MVP. |
| 0.3 | 17 Desember 2026 | Pilih React Native untuk kasir dan React untuk dashboard. |
| 0.4 | 17 Desember 2026 | Tetapkan TypeScript, Vite, Expo, NestJS, PostgreSQL, SQLite dan Redis. |
| 0.5 | 17 Desember 2026 | Seragamkan metadata dan lengkapi riwayat sejak draft awal. |
| 0.6 | 17 Desember 2026 | Rujuk dokumen teknis terpisah dan pindahkan pertanyaan cloud ke stack teknologi. |
