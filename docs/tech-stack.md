# Stack teknologi — POS UMKM

Draft v0.8 · 17 Desember 2026

Pilihan berikut sudah disepakati untuk [MVP](prd.md). Status draft berlaku untuk dokumen ini.

## Keputusan

| Komponen | Pilihan | Tanggung jawab |
|---|---|---|
| Pengelola paket | pnpm | Mengelola dependensi semua workspace dengan satu `pnpm-lock.yaml` di root monorepo |
| Orkestrasi build | Turborepo | Mengatur urutan tugas build dan pengujian dalam [monorepo](technical/01-monorepo.md) |
| Bahasa | TypeScript strict | Web, mobile dan backend |
| Dashboard | React + Vite | Administrasi, inventori dan laporan |
| Kasir | React Native + Expo | Transaksi Android dan integrasi perangkat kasir |
| Kontrak | Zod | Validasi runtime dan tipe lintas aplikasi |
| Worker | NestJS standalone + PostgreSQL | Proses terpisah dengan pekerjaan persisten |
| Kualitas kode | ESLint + Prettier | Pemeriksaan dan pemformatan konsisten |
| Git hooks | Husky + lint-staged | Pemeriksaan berkas yang akan di-commit |
| Commit | Commitlint + Conventional Commits | Validasi pesan commit |
| Versi paket | Changesets | Riwayat perubahan paket bersama |
| Unit test | Vitest | Pengujian unit |
| Infrastruktur lokal | Docker Compose | Layanan pengembangan |
| CI/CD | GitHub Actions | Pemeriksaan dan rilis |
| Backend | NestJS | API, validasi, sinkronisasi dan pembukuan |
| ORM backend | TypeORM | Akses PostgreSQL dan migrasi skema melalui [lapisan infrastructure](architecture.md#akses-data-backend) |
| Perhitungan desimal | decimal.js | Menghitung nominal, harga modal dan kuantitas sesuai [konvensi database](database/conventions.md) |
| Database pusat | PostgreSQL 18+ | Catatan resmi transaksi tersinkron, mutasi stok dan jurnal |
| Database lokal | SQLite | Katalog lokal, keranjang dan transaksi yang menunggu sinkronisasi |
| Cache | Redis | Menyimpan sementara data yang dapat dibangun ulang dari database pusat |
| Realtime dashboard | Server-Sent Events + Redis pub/sub | Petunjuk pembaruan dashboard sesuai [TDD 09](technical/09-events.md#realtime-dashboard-dengan-sse) |

Lihat [sinkronisasi offline](sinkronisasi-offline.md) untuk alur transaksi antara perangkat dan server.

## Pilihan yang masih terbuka

- Versi pnpm, runtime dan dependensi.
- Driver SQLite untuk aplikasi kasir, pustaka antarmuka, pengelolaan state dan integrasi perangkat kasir.
- Penyedia cloud dan lingkungan deployment.

Validasi pilihan perangkat terhadap NFR-01, NFR-03 dan NFR-06 di [PRD](prd.md#4-persyaratan-lintas-modul).

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Pindahkan keputusan teknologi dari PRD dan konsep produk. |
| 0.2 | 17 Desember 2026 | Tetapkan Turborepo dan pertahankan pilihan package manager sebagai keputusan terbuka. |
| 0.3 | 17 Desember 2026 | Tetapkan pnpm sebagai pengelola paket untuk seluruh monorepo. |
| 0.4 | 17 Desember 2026 | Tetapkan TypeORM untuk backend. Pilihan driver SQLite tetap terbuka. |
| 0.5 | 17 Desember 2026 | Tetapkan decimal.js untuk perhitungan presisi di TypeScript. |
| 0.6 | 17 Desember 2026 | Tetapkan tooling monorepo, worker dan penyimpanan pekerjaan. |
| 0.7 | 17 Desember 2026 | Tetapkan PostgreSQL 18 atau lebih baru. |
| 0.8 | 17 Desember 2026 | Tetapkan SSE untuk pembaruan realtime dashboard. |
