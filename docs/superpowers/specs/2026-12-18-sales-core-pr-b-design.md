# Rancangan penjualan kasir inti PR B

Draft v0.1 · 18 Desember 2026

Lanjutan [rancangan penjualan inti](2026-12-18-sales-core-design.md) untuk POS-05, POS-06, POS-08, POS-10, POS-14 dan sisa INV-06 di [PRD](../../prd.md). Pengguna memilih opsi A: struk dibagikan lewat share sheet Android, cetak Bluetooth/USB menjadi PR terpisah setelah ada printer uji. Pengguna meminta langsung dikerjakan, sehingga keputusan di bawah adalah keputusan perancang dan dapat dikoreksi.

## Tujuan dan batas

Kasir dapat memarkir keranjang, membatalkan keranjang dan mengembalikan penjualan dengan persetujuan, mengubah harga dengan persetujuan, menyerahkan shift ke kasir lain, membagikan atau mengirim ulang struk dengan nomor sama, dan meminta stok Gudang dari keranjang. Pemilik dapat menutup paksa shift dan mencetak laporan shift.

**Bukan cakupan:** cetak thermal, item insidental dan promo beli X gratis Y (dipindah ke modul 3 bersama pembayaran dan insentif), refund nontunai, retur makanan F&B.

## Keputusan

### Persetujuan

- `POST /v1/identity/cashier/approve` menerima kode dan PIN supervisor dari perangkat yang sama, memakai penguncian PIN yang sudah ada, lalu mengembalikan ID persetujuan sekali pakai yang berlaku 10 menit. Tabel `sales.approvals` menyimpan tindakan, referensi, jumlah, pengaju, penyetuju dan waktu pakai.
- Izin penyetuju: `sales.void.approve` untuk void, `sales.refund.approve` untuk refund, `sales.price.approve` (baru) untuk ubah harga dan selisih serah terima. Penyetuju harus orang lain kecuali pemilik.

### Parkir dan void

- Keranjang diparkir di SQLite lokal dengan nomor antrean harian dan nama, bertahan setelah aplikasi dimulai ulang, dan tidak menahan stok.
- Void keranjang yang belum dibayar memerlukan alasan dan persetujuan. Event `sales.cart.voided` menyimpan salinan keranjang untuk audit tanpa mutasi stok atau jurnal.

### Refund

- Refund wajib online lewat `POST /v1/identity/cashier/refund`: struk asal, baris dan jumlah, kondisi barang (`resellable` atau `damaged`), alasan dan persetujuan. Jumlah kumulatif tidak boleh melebihi yang terjual. Nominal per unit memakai total baris asal termasuk alokasi diskon, layanan dan pajak.
- Uang tunai dikembalikan dari laci shift terbuka terminal itu (jenis laci `refund`). Barang layak jual kembali ke Toko dengan HPP asli per unit dari mutasi jual. Barang rusak kembali sebagai stok rusak dengan HPP asli.
- Jurnal: Dr 4101, Dr 4102, Dr 2102, Cr 1101. HPP: Dr 1104, Cr 5101.

### Kontrol harga

- Kasir dapat mengganti harga baris dengan alasan dan persetujuan `sales.price.approve`. Baris membawa `override` berisi ID persetujuan. Server memverifikasi persetujuan, sehingga baris itu tidak ditandai `price_review`.

### Serah terima dan tutup paksa

- Event `shift.handover` mencatat kasir asal, kasir pengganti, hitungan per pecahan, kas seharusnya dan selisih. Selisih melebihi `sales.settings.tolerance` (default Rp0) memerlukan persetujuan. Shift yang sama berlanjut dengan kasir baru.
- Pemilik atau pemegang `sales.void.approve` dapat menutup paksa shift dari dashboard dengan alasan. Laporan shift tampil di dashboard dan dapat dicetak ke PDF lewat browser.

### Struk dan permintaan Gudang

- Struk teks (nama usaha, outlet, nomor, waktu, baris, total, bayar, kembalian) dibagikan lewat share sheet Android. Daftar struk shift memungkinkan berbagi ulang dengan nomor yang sama tanpa transaksi baru.
- Baris keranjang yang melebihi stok Toko menawarkan permintaan dari Gudang sebesar kekurangannya. Kasir memarkir keranjang sambil menunggu.

## Verifikasi

- Uji API: persetujuan salah PIN, penyetuju sama ditolak, persetujuan dipakai dua kali ditolak. Refund sebagian lalu sisa, melebihi yang terjual ditolak, stok dan jurnal kembali sesuai HPP asli. Void tercatat tanpa stok atau jurnal. Serah terima dengan selisih di atas toleransi tanpa persetujuan ditolak. Tutup paksa oleh pemilik.
- Uji unit: format struk, nomor antrean parkir, nominal refund proporsional.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Usulkan cakupan PR B, persetujuan supervisor, refund, serah terima, struk bagikan dan permintaan Gudang. |
