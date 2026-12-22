# Pedoman modul sales

Draft v0.9 · 22 Desember 2026

## Tanggung jawab

Keranjang, pesanan, pemenuhan, retur penjualan dan shift. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [07](../../../docs/database/07-sales.md).

**Invariant** — Pisahkan status pesanan, pembayaran dan pemenuhan. Koreksi transaksi selesai melalui alur retur.

## Batas modul

Tolak tutup shift yang memiliki tagihan F&B terbuka. Abaikan nomor struk dapur saat menghitung urutan struk biasa. Lihat [alur Modul 6](../../../docs/database/08-fnb.md#modul-6--fb).

Migrasi `Promotions1797836407000` mempertahankan versi aturan per outlet. Gunakan `promotions` dan `savePromotion`. Jasa insidental memerlukan varian jasa tanpa stok dan izin khusus. Retur jasa tidak menambah stok.

Gunakan `currentPolicy` dan `pendingDeliveries` untuk menyiapkan data kasir sesuai outlet.

Tambahkan Receivables1797562826000 dan SalesExtras1797836405000. Gunakan lockInvoice dan collect dalam transaksi, customerBalances untuk saldo dan checkoutExtra untuk operasi penjualan lanjutan.

- Ekspor publik `SalesModule`, migrasi `Sales1797562813000`, `openShift`, `moveCash`, `completeSale`, `closeShift`, `shiftExists`, `salesState`, `salesDay`, `saveSettings`, `createApproval`, `useApproval`, `refundSale`, `receiptLookup`, `voidCart`, `handoverShift`, `forceCloseShift`, `devices`, `reviewQueue` dan `markReviewed`. Hook `permissionsOf` dipakai untuk memeriksa kasir pengganti dan kasir pada payload penjualan offline. Modul lain disuntikkan lewat `SalesHooks` agar sales tidak mengimpor modul bisnis lain. Ikuti [domain penjualan](../../../docs/database/07-sales.md#implementasi-awal). Belum ada event domain aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-sales test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat kontrak publik shift dan penjualan tunai. |
| 0.3 | 18 Desember 2026 | Catat kontrak persetujuan, refund, void dan serah terima. |
| 0.4 | 18 Desember 2026 | Catat atribusi kasir dari payload. |
| 0.5 | 18 Desember 2026 | Catat antrean tinjau dan status perangkat. |
| 0.6 | 21 Desember 2026 | Perbarui kontrak modul 3. |
| 0.7 | 21 Desember 2026 | Tambahkan versi promo serta validasi item insidental. |
| 0.8 | 21 Desember 2026 | Tambahkan pembacaan aturan insentif dan penyerahan tertunda. |
| 0.9 | 22 Desember 2026 | Catat integrasi F&B Modul 6. |
