# Pedoman modul accounting

Draft v0.9 · 22 Desember 2026

## Tanggung jawab

Daftar akun, jurnal, buku besar dan penutupan periode. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [10](../../../docs/database/10-accounting.md).

**Invariant** — Pastikan debit sama dengan kredit sebelum commit dan tolak posting pada periode terkunci.

## Batas modul

Telusuri HPP dari semua mutasi bahan untuk item racikan dan paket. Uang muka F&B memakai 2202 dan akrual overhead memakai 2105. Lihat [alur Modul 6](../../../docs/database/08-fnb.md#modul-6--fb).

Gunakan `record` di dalam transaksi untuk tindakan pembukuan. Periksa izin Owner sebelum mengubah pemetaan dan periode. Gunakan `report` untuk kedua mode dan ekspor. Pertahankan versi pemetaan saat replay. Ikuti [alur buku besar](../../../docs/database/10-accounting.md#pembukuan-modul-5) untuk otorisasi, jadwal dan penguncian lintas outlet.

Gunakan `postEventJournal` untuk jurnal pembelian. Akun 1106 dan 2104 menampung dokumen yang belum cocok, 1107–1109 mencatat deposit, klaim dan kredit pemasok, 5102 mencatat selisih retur.

Gunakan akun 2203 untuk kelebihan bayar. Kurangi kewajiban saat refund atau pindahkan ke 2201 saat pelanggan menyetujui deposit.

Jurnal pembayaran memakai 1103 untuk piutang, 1130 untuk perantara, 2201 untuk deposit dan 2202 untuk uang muka. Tolak penggunaan ulang sumber dengan isi berbeda.

- Ekspor publik `AccountingModule` melalui `@pos/backend-accounting`. Modul juga mengekspor migrasi dan fungsi atau data untuk dashboard (`initializeAccounts`) dan `postStockJournal`. Ikuti [jurnal stok](../../../docs/database/10-accounting.md#implementasi-awal). `postEventJournal` memposting jurnal peristiwa penjualan dan kas. Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-accounting test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat migrasi dan kontrak awal untuk akun dan onboarding. |
| 0.3 | 18 Desember 2026 | Catat jurnal mutasi stok dan periode tertutup. |
| 0.4 | 18 Desember 2026 | Catat jurnal peristiwa penjualan. |
| 0.5 | 21 Desember 2026 | Perbarui kontrak modul 3. |
| 0.6 | 21 Desember 2026 | Catat kewajiban kelebihan bayar QRIS. |
| 0.7 | 22 Desember 2026 | Catat kontrak dan batas akses pembelian. |
| 0.8 | 22 Desember 2026 | Tambahkan batas posting, laporan dan periode. |
| 0.9 | 22 Desember 2026 | Catat integrasi F&B Modul 6. |
