# Pedoman modul production

Draft v0.2 · 22 Desember 2026

## Tanggung jawab

Order produksi, hasil dan waste. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [08](../../../docs/database/08-fnb.md).

**Invariant** — Catat pemakaian bahan dan hasil aktual sekali per penyelesaian batch. Hindari pemotongan ulang bahan saat barang jadi dijual.

## Batas modul

Gunakan `allocate` untuk membagi nilai hasil produksi setelah kerugian abnormal. Simpan nilai per hasil dan periksa berat beserta susut. Lihat [alur Modul 6](../../../docs/database/08-fnb.md#modul-6--fb).

- Ekspor publik `ProductionModule` melalui `@pos/backend-production`. Kontrak sinkron tersedia melalui ekspor publik. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-production test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 22 Desember 2026 | Catat integrasi F&B Modul 6. |
