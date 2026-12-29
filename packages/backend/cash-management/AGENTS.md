# Pedoman modul cash-management

Draft v0.5 · 29 Desember 2026

## Tanggung jawab

Akun keuangan dan mutasi kas. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [09](../../../docs/database/09-payments.md).

**Invariant** — Telusuri mutasi ke akun dan transaksi sumber. Transfer antarakun harus mencatat kedua sisi.

## Batas modul

- Migrasi `CashControls1797562825000` menambah aturan, pengajuan, keputusan dan rekap outlet. Jalankan `saveCashPolicy`, `requestCash`, `decideCash` dan jurnal di transaksi tenant. Gunakan `cashRequests` untuk antrean, `cashDay` dan `closeCashDay` untuk rekap, `closedDay` dan `exportCashDay` untuk mengunduh hasil yang sama. Setoran baru memindahkan dana saat dikonfirmasi penerima.
- Ekspor publik `CashManagementModule`, migrasi `Drawer1797562815000`, `recordDrawer`, `insertDrawer` dan `drawerExpected`. Pakai `insertDrawer` hanya bila jurnal kas sudah dibuat modul asal, misalnya pembayaran pemasok. Jenis laci `refund` mengurangi kas seharusnya. Ikuti [domain pembayaran](../../../docs/database/09-payments.md#implementasi-awal). Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-cash-management test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat pergerakan laci. |
| 0.3 | 18 Desember 2026 | Catat refund laci. |
| 0.4 | 21 Desember 2026 | Tambahkan pengendalian kas kecil, konfirmasi setoran dan ekspor tutup hari. |
| 0.5 | 29 Desember 2026 | Catat mutasi laci untuk pembayaran pemasok. |
