# Sinkronisasi offline — POS UMKM

Draft v0.1 · 17 Desember 2026

Dokumen ini menjabarkan [NFR-01 dan NFR-02](prd.md#4-persyaratan-lintas-modul) berdasarkan [stack teknologi](tech-stack.md).

## Ketahanan transaksi

Kasir menyimpan transaksi di SQLite sampai server mengonfirmasi penyimpanan di PostgreSQL. Jika konfirmasi terputus, kasir mengirim ulang ID yang sama sesuai NFR-02. Mengosongkan Redis tidak boleh menghapus transaksi, mengubah saldo atau menghilangkan antrean sinkronisasi.

## Usulan alur dan pemulihan

| Kejadian | Perilaku yang diharapkan |
|---|---|
| Kasir menyelesaikan penjualan offline | Simpan struk dan antrean kirim dalam satu transaksi lokal sebelum menampilkan sukses. |
| Aplikasi ditutup lalu dibuka | Pulihkan transaksi tertunda beserta ID asalnya. |
| Koneksi pulih | Server memeriksa usaha dan ID transaksi sebelum membukukan penjualan, mutasi dan jurnal. |
| Konfirmasi hilang | Kirim ulang dengan ID yang sama. Untuk isi identik, kembalikan hasil sebelumnya. Untuk isi berbeda, tandai konflik dan pertahankan data lokal. |
| Konfirmasi diterima | Tandai struk tersinkron dan keluarkan dari antrean tanpa menghapus riwayat. |

## Verifikasi

Ulangi pengiriman tiga kali setelah koneksi terputus saat konfirmasi. Cocokkan satu struk dengan satu penjualan, satu rangkaian mutasi dan satu rangkaian jurnal. Ulangi dengan cache kosong. Untuk konflik stok dan penutupan periode, ikuti INV-05 dan ACC-07 di [PRD](prd.md).

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Pisahkan alur sinkronisasi dan usulan pemulihan dari spesifikasi produk. |
