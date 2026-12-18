# Rancangan jualan offline PR 2A

Draft v0.1 · 18 Desember 2026

Modul 2 di [roadmap](../../roadmap.md), bagian pertama: NFR-01, NFR-02 dan NFR-09 di [PRD](../../prd.md). Pengguna menyetujui pembagian 2A (jualan offline) dan 2B (status perangkat, tinjau konflik, kebijakan stok minus).

## Tujuan

Kasir yang sudah login dapat mencari, memindai, menghitung harga dan menjual tunai tanpa internet hingga 24 jam. Data penjualan bertahan setelah aplikasi dimulai ulang dan terkirim otomatis saat koneksi kembali.

## Pendekatan

| Pendekatan | Untung | Rugi |
|---|---|---|
| Cursor `sync.change_log` sesuai TDD 10 | Kirim perubahan saja | Trigger di banyak tabel dan watermark snapshot, besar untuk satu PR |
| **Snapshot per outlet dengan versi (dipilih perancang)** | Satu endpoint, data lokal sama bentuknya | Mengirim ulang seluruh katalog saat ada satu perubahan |

Versi adalah SHA-256 dari isi snapshot. Perangkat mengirim versi terakhir; server menjawab `unchanged` bila sama. Bentuk data lokal tetap, sehingga pull berbasis cursor dapat menggantikan endpoint ini nanti.

## Keputusan

- `GET /v1/identity/cashier/snapshot?version=` dengan token kasir mengembalikan produk aktif outlet (varian, satuan, faktor, barcode internal dan pemasok, harga dan aturan yang berlaku untuk outlet, kategori), saldo tersedia Toko per varian, pengaturan kasir dan waktu server. Harga modal tidak dikirim.
- `quote` dipindah ke `@pos/business-logic` agar perangkat dan server menghitung harga grosir sama. Pencarian lokal mendahulukan barcode persis, lalu nama, SKU, varian atau kategori.
- Perangkat menyimpan snapshot di SQLCipher. Saat online, cek harga tetap memakai server; saat server tidak dapat dihubungi, perangkat memakai snapshot dan menampilkan waktu sinkron terakhir.
- Kasir yang masuk offline dengan PIN (paket 24 jam) dapat membuka shift dan menjual tunai. Setelah `validUntil` lewat, penjualan baru ditolak dan data lama tetap ada. Fitur yang wajib online (persetujuan, refund, permintaan Gudang) dinonaktifkan dengan pesan.
- Outbox dikirim otomatis setiap 60 detik, saat aplikasi kembali aktif dan setelah setiap transaksi, memakai token kasir online mana pun di perangkat. Server mencatat kasir penjualan dari `payload.cashier` setelah memastikan anggota aktif dengan akses outlet dan `sales.create`; event lain dicatat atas nama pengirim.
- Pemeriksaan stok offline memakai saldo snapshot dikurangi penjualan lokal yang belum tersinkron (TDD 10 bagian stok di perangkat). Kekurangan tetap memblokir pembayaran sesuai `block`; kebijakan lain menyusul di 2B.

## Verifikasi

- Uji unit: `quote` (ambang grosir, outlet, rentang tanggal), pencarian lokal, sisa stok lokal, batas 24 jam.
- Uji API: snapshot, versi tidak berubah, harga modal tidak ada, penjualan offline yang dikirim kasir lain tercatat atas nama kasir asli, `payload.cashier` tanpa akses ditolak.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Usulkan snapshot berversi, harga lokal, jualan offline 24 jam dan pengiriman otomatis. |
