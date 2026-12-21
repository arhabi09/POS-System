# Pedoman modul payment

Draft v0.5 · 21 Desember 2026

## Tanggung jawab

Pembayaran, refund dan settlement. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [09](../../../docs/database/09-payments.md).

**Invariant** — Proses konfirmasi pembayaran secara idempoten dan batasi refund sesuai nilai yang masih dapat dikembalikan.

## Batas modul

Migrasi `Cancelled1797836408000` mengizinkan laporan QRIS setelah batal dengan bukti tanpa pesanan. Seluruh dana terverifikasi menjadi kewajiban. Simpan ID pemberi persetujuan saat rekening refund berubah. Jangan simpan PIN dalam perintah.

Migrasi `Overpayments1797836406000` memisahkan kelebihan bayar dari alokasi penjualan. Perintah `resolve` menyimpan keputusan unik untuk setiap penerimaan.

- Ekspor publik `PaymentModule`, migrasi `Payments1797562814000`, `PaymentOperations1797836401000`, `Merchant1797836402000` dan `recordCashPayment`. Ikuti [domain pembayaran](../../../docs/database/09-payments.md#implementasi-awal). Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Validasi perintah dengan `paymentCommandSchema`. Panggil `runPayment` dalam transaksi aktif bersama `PaymentHooks` untuk mengunci tagihan, memeriksa pelanggan, mencatat atau membalik alokasi dan membuat jurnal. Bangun `PaymentActor` dari izin, shift dan hasil verifikasi PIN server. Periksa kepemilikan bukti sebelum memproses perintah.
- Batasi `readPayments` untuk pengelola keuangan outlet. Gunakan `readCashierMethods` untuk daftar metode kasir. `restoreQris`, `cancelQris`, `reportQris` dan `decideQris` hanya memodelkan transisi dalam memori. `qrisIssuanceAllowed` membatasi penerbitan pada profil yang diaktifkan sesuai [D-06](../../../docs/qris-merchant.md#batas-operasional).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-payment test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat pembayaran tunai. |
| 0.3 | 21 Desember 2026 | Tambahkan transaksi nontunai, deposit, pencairan, rekonsiliasi, refund dan model status QRIS. |
| 0.4 | 21 Desember 2026 | Tambahkan pengakuan dan penyelesaian kelebihan bayar. |
| 0.5 | 21 Desember 2026 | Catat migrasi laporan tanpa pesanan dan audit persetujuan refund. |
