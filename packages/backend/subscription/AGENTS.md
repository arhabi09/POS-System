# Pedoman modul subscription

Draft v0.5 · 29 Desember 2026

## Tanggung jawab

Paket, kuota dan penagihan platform. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [03](../../../docs/database/03-subscription.md).

**Invariant** — Periksa status langganan dan batas paket pada tenant yang sedang aktif.

## Batas modul

- Ekspor publik `SubscriptionModule` melalui `@pos/backend-subscription`. Modul juga mengekspor migrasi dan fungsi atau data untuk dashboard (`startTrial`, `subscription`, `quota`, `restrictedSince`, `billing`, `invoicePdf`, `status`, `limits`). Gunakan `remind` dalam transaksi per tenant dan `settle` hanya setelah otorisasi layanan platform. Gunakan `changeFree` hanya setelah pemeriksaan pemilik platform. Panggil `reserveUpload` dalam transaksi yang menyimpan reservasi berkas. Pertahankan isolasi dari jurnal merchant. Tidak ada event integrasi keluar. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-subscription test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat migrasi dan kontrak awal untuk akun dan onboarding. |
| 0.3 | 22 Desember 2026 | Catat jalur publik dan batas aktivasi paket. |
| 0.4 | 24 Desember 2026 | Ekspor fungsi status dan batas kuota untuk konsol platform. |
| 0.5 | 29 Desember 2026 | Catat kontrak kuota berkas dan Free. |
