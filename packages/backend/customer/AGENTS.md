# Pedoman modul customer

Draft v0.2 · 21 Desember 2026

## Tanggung jawab

Master pelanggan, profil dan kebijakan kredit. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [07](../../../docs/database/07-sales.md), [09](../../../docs/database/09-payments.md).

**Invariant** — Jaga profil per tenant. Ambil saldo dan piutang melalui kontrak pemilik data keuangan.

## Batas modul

Gunakan Customers1797562824000 dan kontrak addCustomer, customers, lockCustomer, changeLimit serta archiveCustomer. Kunci pelanggan sebelum memeriksa saldo.

- Ekspor publik `CustomerModule` melalui `@pos/backend-customer`. Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-customer test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 21 Desember 2026 | Perbarui kontrak modul 3. |
