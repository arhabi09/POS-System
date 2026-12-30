# Sinkronisasi offline — POS UMKM

Draft v0.5 · 30 Desember 2026

Dokumen ini menjabarkan [Persyaratan lintas modul](prd.md#4-persyaratan-lintas-modul) berdasarkan [stack teknologi](tech-stack.md). Format pesan, cursor dan endpoint diusulkan di [TDD 10](technical/10-offline-sync.md).

## Hak berjualan

Ikuti [matriks paket](database/03-subscription.md#paket-dan-harga) dan NFR-01. Operasi penjualan offline di bawah hanya berlaku dengan izin yang masih sah. Tanpa hak offline, pastikan server terjangkau sebelum menerima pembayaran baru. Pertahankan keranjang dan sesi ketika sinyal terputus. Jika pembayaran sudah tercatat dan konfirmasi hilang, kirim ulang ID lama saat tersambung tanpa menagih lagi. Uji juga ketika paket berubah di tengah pengiriman.

## Ketahanan transaksi

Kasir menyimpan transaksi di SQLite sampai server mengonfirmasi penyimpanan di PostgreSQL. Jika konfirmasi terputus, kasir mengirim ulang ID yang sama sesuai NFR-02. Mengosongkan Redis tidak boleh menghapus transaksi, mengubah saldo atau menghilangkan antrean sinkronisasi.

## Operasi offline

Tampilkan status setiap saat di halaman kasir, misalnya **Offline — 12 transaksi tersimpan di perangkat. Akan dikirim otomatis saat internet kembali.** Bedakan transaksi yang sudah tersimpan lokal dari transaksi yang sudah dibukukan di pusat.

| Kondisi | Aktivitas |
|---|---|
| Perangkat terdaftar dengan izin offline valid | PIN terverifikasi sebelumnya, barcode, tunai, diskon tersimpan, cetak struk, parkir dan lanjutkan keranjang, stok lokal dan tutup shift |
| Masuk antrean | Permintaan Gudang dan perubahan operasional lokal. Tampilkan status menunggu konfirmasi. |
| Bergantung verifikasi | Transfer dan QRIS merchant mengikuti aturan per metode. Jika verifikasi wajib tidak tersedia, pembayaran tetap pending. |
| Wajib online | Login pertama, refund, perubahan limit kredit, harga master, penyesuaian stok, PO, jurnal manual, perubahan izin dan tutup buku |

Setelah 24 jam dari validasi online terakhir, blokir transaksi finansial baru sampai validasi ulang. PIN lokal tidak memperpanjang batas. Pertahankan data lama dan antrean sesuai [aturan sesi](database/02-auth.md#sesi-dan-perangkat).

## Alur dan pemulihan

| Kejadian | Perilaku yang diharapkan |
|---|---|
| Kasir menyelesaikan penjualan offline | Simpan struk dan antrean kirim dalam satu transaksi lokal sebelum menampilkan sukses. |
| Aplikasi ditutup lalu dibuka | Pulihkan transaksi tertunda beserta ID asalnya. |
| Koneksi pulih | Server memeriksa usaha dan ID transaksi sebelum membukukan penjualan, mutasi dan jurnal. |
| Konfirmasi hilang | Kirim ulang dengan ID yang sama. Untuk isi identik, kembalikan hasil sebelumnya. Untuk isi berbeda, tandai konflik dan pertahankan data lokal. |
| Konfirmasi diterima | Tandai struk tersinkron dan keluarkan dari antrean tanpa menghapus riwayat. |

## Pengiriman dan pengambilan perubahan

1. Simpan pesanan, item, pembayaran, struk, mutasi lokal, audit dan event outbox dalam satu transaksi SQLite. Jika satu gagal, batalkan seluruhnya dan beri tahu kasir. Nyatakan sukses lokal hanya setelah commit.
2. Dorong penjualan, pembayaran, shift, kas, permintaan stok, tiket dapur dan audit sesuai urutan dependensi. Server memeriksa konteks usaha, kunci event dan isi. Untuk transaksi sah, simpan hasil deduplikasi bersama perubahan bisnis, pembayaran, mutasi, jurnal dan audit secara atomik. Jika respons hilang setelah commit, kembalikan hasil terdahulu untuk isi identik.
3. Gunakan pending, syncing, synced, failed, conflict dan rejected. Bukti yang disimpan untuk review tetap bertanda conflict atau rejected. Jangan menganggapnya sudah diposting. Ikuti [aturan resolusi](database/11-audit-sync.md#resolusi-konflik).
4. Ambil perubahan katalog, harga, promo, resep, stok, izin, konfigurasi dan langganan sejak cursor terbitan server. Sertakan penonaktifan dan penghapusan logis. Terapkan satu halaman beserta cursor dalam satu commit lokal. Pertahankan transaksi lokal tertunda ketika memperbarui saldo.
5. Mulai sinkronisasi ketika aplikasi dibuka, koneksi pulih atau kasir menekan tombol sinkronisasi. Ulangi gangguan sementara dengan jeda eksponensial dan variasi acak. Pulihkan pengiriman terputus dengan ID lama. Lanjutkan unduhan dari cursor terakhir yang berhasil disimpan.
6. Peringatkan jika penyimpanan hampir penuh. Blokir penghapusan data melalui aplikasi selama ada transaksi belum selesai. Sediakan cadangan lokal terenkripsi. Saat pemulihan, pertahankan ID lama dan verifikasi cakupan perangkat sebelum mengirim ulang.

## Verifikasi

Ulangi pengiriman tiga kali setelah koneksi terputus saat konfirmasi. Cocokkan satu struk dengan satu penjualan, satu rangkaian mutasi dan satu rangkaian jurnal. Ulangi dengan cache kosong. Untuk konflik stok dan penutupan periode, ikuti INV-05 dan ACC-07 di [PRD](prd.md).

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Pisahkan alur sinkronisasi dan usulan pemulihan dari spesifikasi produk. |
| 0.2 | 17 Desember 2026 | Tetapkan operasi offline, outbox atomik, sinkronisasi bertahap, pemulihan dan indikator kasir. |
| 0.3 | 17 Desember 2026 | Tautkan protokol sinkronisasi di TDD 10. |
| 0.4 | 21 Desember 2026 | Selaraskan istilah QRIS merchant dengan PAY-08. |
| 0.5 | 30 Desember 2026 | Batasi penjualan baru berdasarkan hak paket. |
