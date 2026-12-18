# Pedoman modul payment

Draft v0.2 · 18 Desember 2026

## Tanggung jawab

Pembayaran, refund dan settlement. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [09](../../../docs/database/09-payments.md).

**Invariant** — Proses konfirmasi pembayaran secara idempoten dan batasi refund sesuai nilai yang masih dapat dikembalikan.

## Batas modul

- Ekspor publik `PaymentModule`, migrasi `Payments1797562814000` dan `recordCashPayment`. Ikuti [domain pembayaran](../../../docs/database/09-payments.md#implementasi-awal). Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-payment test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat pembayaran tunai. |
