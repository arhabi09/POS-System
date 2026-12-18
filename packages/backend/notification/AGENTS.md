# Pedoman modul notification

Draft v0.1 · 18 Desember 2026

## Tanggung jawab

Email, WhatsApp dan push notification. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [12](../../../docs/database/12-reporting.md).

**Invariant** — Kirim setelah commit dan tangani pengiriman ulang event secara idempoten.

## Batas modul

- Ekspor publik `NotificationModule` melalui `@pos/backend-notification`. Belum ada facade atau event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-notification test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
