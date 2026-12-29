# Pedoman modul platform

Draft v0.3 · 29 Desember 2026

## Tanggung jawab

Akun pengelola platform, sesi konsol dan catatan kondisi layanan. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [03](../../../docs/database/03-subscription.md). Rancangan lengkap di [TDD 23](../../../docs/technical/23-platform-console.md).

**Invariant** — Data lintas usaha hanya terbaca lewat sesi pengelola platform yang masih berlaku, dan tidak pernah memuat isi transaksi.

## Batas modul

- Ekspor publik `PlatformModule` melalui `@pos/backend-platform`. Fungsi akun, sesi, metadata toko, perangkat, catatan error dan detak worker diekspor dari `src/infrastructure`, sedangkan aturan peringatan dari `src/domain/health.ts`. Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Baca data toko hanya lewat fungsi `platform.*` yang memeriksa sesi. Jangan menambah kebijakan `platform_read` pada tabel penjualan, pembayaran, stok, jurnal atau pelanggan, dan jangan mengembalikan nilai uang milik toko. Nominal hanya untuk penagihan SaaS. Gunakan [kontrak operasi](../../contracts/src/operations.ts), periksa sesi pemilik dan pastikan perubahan beserta audit bersifat atomik. Jangan salin payload, stack, kredensial, parameter URL atau isi berkas ke telemetri.
- Status dan batas kuota memakai fungsi publik `@pos/backend-subscription` agar sama dengan penagihan.
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-platform test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 24 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 24 Desember 2026 | Catat ekspor, batas data dan aturan perubahan fungsi lintas usaha. |
| 0.3 | 29 Desember 2026 | Batasi kontrak operasi, nominal SaaS dan telemetri lintas usaha. |
