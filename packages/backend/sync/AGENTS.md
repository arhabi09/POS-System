# Pedoman modul sync

Draft v0.3 · 18 Desember 2026

## Tanggung jawab

Sinkronisasi offline dan resolusi konflik. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [11](../../../docs/database/11-audit-sync.md).

**Invariant** — Pemrosesan ulang operasi perangkat yang sama tidak boleh menggandakan dampak bisnis.

## Batas modul

- Ekspor publik `SyncModule` dan migrasi `Push1797562817000` untuk `sync.idempotency_keys` dan `DeviceStatus1797562822000` untuk `sync.device_status` serta `sync.conflicts`. Endpoint push ada di aplikasi API sesuai [TDD 10](../../../docs/technical/10-offline-sync.md#implementasi-awal). Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-sync test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat kunci idempotensi push. |
| 0.3 | 18 Desember 2026 | Catat status perangkat dan bukti konflik. |
