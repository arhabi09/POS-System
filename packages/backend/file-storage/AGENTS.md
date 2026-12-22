# Pedoman modul file-storage

Draft v0.3 · 22 Desember 2026

## Tanggung jawab

Lampiran, faktur dan gambar. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend).

**Invariant** — Batasi path berkas per tenant dan periksa izin sebelum menerbitkan signed URL. Lihat [TDD 14](../../../docs/technical/14-file-storage.md).

## Batas modul

Gunakan `PurchaseFiles1797836410000` dan tujuan `purchasing` untuk lampiran pembelian. Periksa tujuan, pemilik, status dan outlet sebelum menautkan atau membuka lampiran.

- Ekspor publik `FileStorageModule` melalui `@pos/backend-file-storage`. Gunakan `uploadEvidence`, `completeEvidence` `assertEvidence` dan `paymentEvidenceUrl` untuk bukti pembayaran milik anggota tenant aktif. Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-file-storage test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 21 Desember 2026 | Tambahkan kontrak unggah, penyelesaian dan validasi bukti pembayaran. |
| 0.3 | 22 Desember 2026 | Catat kontrak dan batas akses pembelian. |
