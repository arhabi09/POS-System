# Roadmap pengembangan MVP

Draft v0.8 · 30 Desember 2026

Dokumen ini mengatur urutan pembangunan kebutuhan [PRD](prd.md) setelah basecode. Kebutuhan dan kriteria penerimaan tetap di PRD. Rincian teknis tetap di [TDD](technical/README.md) dan [desain database](database/README.md). Setiap PR mencantumkan ID kebutuhan yang dikerjakan.

## HP pemilik

Ikuti [tahapan aplikasi HP](aplikasi-hp-pemilik.md#urutan-pengerjaan) dan [kriteria PRD](prd.md#dashboard-usaha-di-android). Mulai dari sesi, izin dan pantau, lanjut ke pendaftaran dan jualan sendiri, lalu pengelolaan harian. Sebelum memberlakukan batas Lite, selaraskan penerbitan izin offline, aplikasi kasir dan informasi paket di halaman masuk web. Evaluasi tahap lanjutan setelah tahap ketiga.

## Sudah selesai

| PR | Cakupan | ID PRD |
|---|---|---|
| #10 | Registrasi, verifikasi email, pembuatan usaha dan akses tim | SaaS-01, SaaS-02 |
| #11 | Registrasi terminal Android dan masuk kasir online atau offline dengan PIN | Dasar NFR-01 dan NFR-04 |
| #12 | Produk, varian, satuan, barcode, harga jual, histori dan impor Excel katalog | CAT-01 sampai CAT-03, sebagian SaaS-05 |
| #13 | Saldo Toko dan Gudang, perpindahan, opname, valuasi dan jurnal stok | INV-03, INV-06 sampai INV-09 |
| #14 | Shift, keranjang, pembayaran tunai, nomor struk, outbox lokal, stok dan jurnal penjualan | POS-01, POS-02, POS-03, POS-04 tunai |
| #16 | Jualan offline dengan katalog, harga dan stok lokal, sinkron otomatis | NFR-01, NFR-02, NFR-09 |
| #15 | Persetujuan supervisor, void, refund, ubah harga, parkir, serah terima, tutup paksa dan struk bagikan | POS-05 bagikan, POS-06, POS-08, POS-10 sebagian, POS-14, sisa INV-06 |

## Urutan berikutnya

Penjualan dibangun lebih dulu karena kas, HPP, jurnal dan laporan bergantung pada transaksi penjualan. Sinkronisasi offline langsung menyusul agar kode penjualan tidak dirombak dua kali.

| Urutan | Modul | ID PRD | Perkiraan |
|---|---|---|---|
| 1 | Penjualan kasir inti (PR B sedang dikerjakan: persetujuan, void, refund, parkir, ubah harga, serah terima, struk bagikan; cetak thermal menyusul setelah ada printer uji): shift, keranjang, pembayaran tunai, struk, pembatalan dan retur, parkir transaksi, kontrol harga dan serah terima shift | POS-01 sampai POS-06, POS-08, POS-10, POS-14, sisa INV-06 | 2–3 PR |
| 2 | Offline dan sinkronisasi penjualan (2A selesai; 2B status perangkat, tinjau konflik dan stok minus sedang dikerjakan) | NFR-01, NFR-02, NFR-09, NFR-10, NFR-11, INV-05 | 2–3 PR |
| 3 | Pembayaran dan kas: QRIS, transfer, kas kecil, tutup hari, tempo, kasbon, tukar barang, insentif, item insidental dan promo | PAY-01 sampai PAY-08, POS-07, POS-09, POS-11 sampai POS-13, POS-15 | 2 PR |
| 4 | Pembelian dan HPP: penerimaan, biaya tambahan, pembayaran supplier, retur dan saran pengadaan | INV-01, INV-02, INV-04, PUR-01 sampai PUR-05 | 2 PR |
| 5 | Pembukuan lengkap: jurnal otomatis, kas dan bank, utang piutang, laporan keuangan dan periode | ACC-01 sampai ACC-13 | 2–3 PR |
| 6 | F&B: resep, dapur, meja, pisah tagihan, produksi dan paket | FNB-01 sampai FNB-10, CAT-04 | 2–3 PR |
| 7 | Laporan dan dashboard HP | REP-01 sampai REP-05 | 1–2 PR |
| 8 | Langganan SaaS: paket, kuota, penagihan dan promo | SaaS-03, SaaS-04, SaaS-06 sampai SaaS-08, sisa SaaS-05 | 1–2 PR |
| 9 | Hardening sebelum pilot: performa, printer dan laci kas, audit, keamanan dan cadangan | NFR-03 sampai NFR-08 | 1–2 PR |
| 10 | Konsol pemantauan platform, di luar syarat pilot | OPS-01 sampai OPS-06 | 1 PR |

Perkiraan total 15 sampai 20 PR. Urutan boleh berubah bila ada keputusan baru di [bagian 7 PRD](prd.md#7-keputusan-terbuka). Perbarui tabel dan riwayat dokumen ini setiap kali sebuah modul selesai atau urutan berubah.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan urutan sembilan modul setelah inventori. |
| 0.2 | 18 Desember 2026 | Catat PR A penjualan inti sedang dikerjakan. |
| 0.3 | 18 Desember 2026 | PR A selesai (#14), PR B berjalan; item insidental dan promo pindah ke modul 3, cetak thermal menjadi PR terpisah. |
| 0.4 | 18 Desember 2026 | Modul 1 selesai (#14, #15); modul 2 PR 2A berjalan. |
| 0.5 | 18 Desember 2026 | Modul 2 PR 2A selesai (#16), PR 2B berjalan. |
| 0.6 | 19 Desember 2026 | Modul 3 mencakup PAY-08 QRIS dinamis dan POS-15 kelola pelanggan. |
| 0.7 | 24 Desember 2026 | Tambahkan konsol pemantauan platform. |
| 0.8 | 30 Desember 2026 | Tambahkan urutan pengembangan HP pemilik. |
