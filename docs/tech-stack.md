# Stack teknologi — POS UMKM

Draft v0.3 · 17 Desember 2026

Pilihan berikut sudah disepakati untuk [MVP](prd.md). Status draft berlaku untuk dokumen ini.

## Keputusan

| Komponen | Pilihan | Tanggung jawab |
|---|---|---|
| Pengelola paket | pnpm | Mengelola dependensi semua workspace dengan satu `pnpm-lock.yaml` di root monorepo |
| Orkestrasi build | Turborepo | Mengatur urutan tugas build dan pengujian dalam [monorepo](architecture.md) |
| Bahasa | TypeScript | Web, mobile dan backend |
| Dashboard | React + Vite | Administrasi, inventori dan laporan |
| Kasir | React Native + Expo | Transaksi Android dan integrasi perangkat kasir |
| Backend | NestJS | API, validasi, sinkronisasi dan pembukuan |
| Database pusat | PostgreSQL | Catatan resmi transaksi tersinkron, mutasi stok dan jurnal |
| Database lokal | SQLite | Katalog lokal, keranjang dan transaksi yang menunggu sinkronisasi |
| Cache | Redis | Menyimpan sementara data yang dapat dibangun ulang dari database pusat |

Lihat [sinkronisasi offline](sinkronisasi-offline.md) untuk alur transaksi antara perangkat dan server.

## Pilihan yang masih terbuka

- Versi pnpm, runtime dan dependensi.
- ORM, pustaka antarmuka, pengelolaan state dan integrasi perangkat kasir.
- Penyedia cloud dan lingkungan deployment.

Validasi pilihan perangkat terhadap NFR-01, NFR-03 dan NFR-06 di [PRD](prd.md#4-persyaratan-lintas-modul).

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Pindahkan keputusan teknologi dari PRD dan konsep produk. |
| 0.2 | 17 Desember 2026 | Tetapkan Turborepo dan pertahankan pilihan package manager sebagai keputusan terbuka. |
| 0.3 | 17 Desember 2026 | Tetapkan pnpm sebagai pengelola paket untuk seluruh monorepo. |
