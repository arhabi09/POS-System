# Pedoman modul authorization

Draft v0.10 · 29 Desember 2026

## Tanggung jawab

Peran, izin, kebijakan dan cakupan outlet. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [02](../../../docs/database/02-auth.md).

**Invariant** — Periksa izin membership aktif beserta cakupan outlet untuk setiap operasi.

Batasi `devices.manage` ke pemilik dan Admin yang mendapat izin individual sesuai [TDD 06](../../../docs/technical/06-authentication.md#implementasi-kasir-android).

Pengelolaan produk membutuhkan `products.read` serta `products.create` atau `products.update` sesuai tindakan. Admin menerima keduanya secara bawaan.

Kasir menerima `inventory.read`, `inventory.request` dan `inventory.receive_store`. Gudang menerima `inventory.send` dan `inventory.adjust`. Admin menerima keduanya ditambah `inventory.send_store` dan `inventory.receive_warehouse`. `products.view_cost` dimiliki Gudang, Admin dan Akuntan. `inventory.approve` untuk persetujuan opname tidak termasuk peran bawaan dan hanya diberikan sebagai izin individual. Pemilik memiliki semua izin. `sales.void.approve`, `sales.refund.approve` dan `sales.price.approve` diberikan sebagai izin individual kepada supervisor.

## Batas modul

Batasi delegasi `suppliers.pay` ke Admin atau Akuntan dan `purchasing.approve` ke Admin. Kenaikan harga di atas ambang dikonfirmasi Owner. `purchasing.terminal` hanya diberikan sebagai izin individual dan membuka Barang masuk di aplikasi kasir.

Periksa izin `sales.incidental` saat menjual jasa insidental, termasuk saat sinkronisasi.

Izin individual modul 3 meliputi credit.approve, customers.limit, cash.close, payments.verify dan sales.incentive.

- Ekspor publik `AuthorizationModule` melalui `@pos/backend-authorization`. Modul juga mengekspor migrasi dan fungsi atau data untuk dashboard (`grantRoles`, `membershipAccess`, `effectivePermissions`, `permissionCodes`, `assignableCodes`, `rolePermissions`, `staffRoles`). Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-authorization test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat migrasi dan kontrak awal untuk akun dan onboarding. |
| 0.3 | 18 Desember 2026 | Catat batas akses dan data terminal kasir. |
| 0.4 | 18 Desember 2026 | Catat izin baca, tambah dan ubah produk. |
| 0.5 | 18 Desember 2026 | Catat izin inventori per peran. |
| 0.6 | 18 Desember 2026 | Catat izin persetujuan penjualan. |
| 0.7 | 21 Desember 2026 | Perbarui kontrak modul 3. |
| 0.8 | 21 Desember 2026 | Tambahkan izin khusus jasa insidental. |
| 0.9 | 22 Desember 2026 | Catat kontrak dan batas akses pembelian. |
| 0.10 | 29 Desember 2026 | Tambahkan izin barang masuk di aplikasi kasir. |
