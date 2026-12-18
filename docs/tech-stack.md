# Stack teknologi — POS UMKM

Draft v0.19 · 18 Desember 2026

Pilihan berikut sudah disepakati untuk [MVP](prd.md). Status draft berlaku untuk dokumen ini.

## Keputusan

| Komponen | Pilihan | Tanggung jawab |
|---|---|---|
| Runtime | Node.js 24 LTS (minimal 24.7 untuk Argon2id bawaan) | Dikunci melalui `.nvmrc` dan `engines` |
| Pengelola paket | pnpm 12 | Mengelola dependensi semua workspace dengan satu `pnpm-lock.yaml` di root monorepo |
| Orkestrasi build | Turborepo | Mengatur urutan tugas build dan pengujian dalam [monorepo](technical/01-monorepo.md) |
| Bahasa | TypeScript 6.0 strict | Web, mobile dan backend. Versi 7 belum didukung typescript-eslint dan Nest CLI. |
| Dashboard | React 19.3 + Vite 8 | Administrasi, inventori dan laporan |
| Kasir | React Native 0.88.2 + Expo SDK 58 | Transaksi Android dan integrasi perangkat kasir |
| Katalog | JsBarcode 3, read-excel-file 9, write-excel-file 4, expo-camera 58 | Cetak Code 128 dan pertukaran XLSX di browser, pemindaian di Android |
| Build paket bersama | tsup | Menghasilkan ESM, CommonJS dan deklarasi tipe agar paket dapat dipakai NestJS, Vite dan Metro |
| Kontrak | Zod 4 | Validasi runtime dan tipe lintas aplikasi |
| Worker | NestJS 12 standalone + pg-boss 12 | Proses terpisah dengan pekerjaan persisten di schema `jobs` |
| Kualitas kode | ESLint + Prettier + dependency-cruiser 18 | Pemeriksaan, pemformatan dan pengujian batas impor |
| Git hooks | Husky + lint-staged | Pemeriksaan berkas yang akan di-commit |
| Commit | Commitlint + Conventional Commits | Validasi pesan commit |
| Versi paket | Changesets | Riwayat perubahan paket bersama |
| ID | uuid | UUID v7 terurut waktu di backend |
| Unit test | Vitest 5 | Pengujian unit |
| Infrastruktur lokal | Docker Compose | PostgreSQL, Redis, SeaweedFS dan Mailpit sesuai [TDD 19](technical/19-infrastructure.md#tahap-development) |
| CI/CD | GitHub Actions | Pemeriksaan dan rilis |
| Autentikasi web | jose 6, cookie 2, nodemailer 10 | JWT Ed25519, cookie sesi dan email SMTP |
| Backend | NestJS 12 | API, validasi, sinkronisasi dan pembukuan. Aplikasi dan paket backend memakai ESM; alasannya ada di [TDD 01](technical/01-monorepo.md). |
| HTTP adapter | Fastify (`@nestjs/platform-fastify`) | Server HTTP `apps/api` |
| ORM backend | TypeORM 1 + pg 8 | Akses PostgreSQL dan migrasi skema melalui [lapisan infrastructure](architecture.md#akses-data-backend) |
| Perhitungan desimal | decimal.js | Menghitung nominal, harga modal dan kuantitas sesuai [konvensi database](database/conventions.md) |
| Database pusat | PostgreSQL 18+ | Catatan resmi transaksi tersinkron, mutasi stok dan jurnal |
| Autentikasi terminal | Modul Expo Kotlin, Bouncy Castle bcprov-jdk18on 1.79, Android Keystore | Ed25519, Argon2id dan enkripsi rekaman lokal sesuai [TDD 12](technical/12-mobile.md#penyimpanan-terminal-android) |
| Database lokal | SQLite | Katalog lokal, keranjang dan transaksi yang menunggu sinkronisasi |
| Cache | Redis (klien ioredis 6) | Menyimpan sementara data yang dapat dibangun ulang dari database pusat |
| Realtime dashboard | Server-Sent Events + Redis pub/sub | Petunjuk pembaruan dashboard sesuai [TDD 09](technical/09-events.md#realtime-dashboard-dengan-sse) |
| Pekerjaan latar belakang | pg-boss 12 | Antrean job di PostgreSQL sesuai [TDD 15](technical/15-background-jobs.md) |
| Pustaka web | TanStack Router, TanStack Query, TanStack Table, Zustand, React Hook Form, ECharts, i18next | Rincian di [TDD 11](technical/11-web.md#pustaka) |
| UI web | Tailwind CSS 4 + Radix UI | Komponen `@pos/ui-web` sesuai [TDD 13](technical/13-design-system.md) |
| Pustaka mobile | Expo Router, expo-sqlite dengan SQLCipher, Drizzle ORM, TanStack Query, Zustand, expo-secure-store, FlashList | Rincian di [TDD 12](technical/12-mobile.md#pustaka) |
| Bahasa dan tema | Indonesia (default) dan Inggris, tema terang dan gelap | Sesuai NFR-06 dan [TDD 13](technical/13-design-system.md#tema) |
| Observabilitas | OpenTelemetry + pino 10 (nestjs-pino 5) | Lokal selama development sesuai [TDD 17](technical/17-observability.md) |
| Pengujian | Vitest, Testcontainers 12, Playwright, Maestro, k6 | `unplugin-swc` menghasilkan metadata decorator NestJS di Vitest. Rincian di [TDD 18](technical/18-testing.md) |

Lihat [sinkronisasi offline](sinkronisasi-offline.md) untuk alur transaksi antara perangkat dan server.

## Pilihan yang masih terbuka

- Versi dependensi aplikasi, dicatat saat setiap aplikasi dibuat.
- Pustaka integrasi printer dan laci kas, dievaluasi pada perangkat pilot sesuai [TDD 12](technical/12-mobile.md#perangkat-kasir).
- Layanan observabilitas terkelola, ditunda bersama penyedia cloud.
- Penyedia cloud dan lingkungan deployment. Ditunda sampai tahap development selesai. Selama development, semua layanan berjalan lokal sesuai [TDD 19](technical/19-infrastructure.md#tahap-development).
- Penyedia payment gateway. Ditunda. Port dan adapter simulasi ada di [TDD 02](technical/02-backend-architecture.md#adapter-layanan-eksternal).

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
| 0.9 | 17 Desember 2026 | Tetapkan development lokal tanpa layanan berbayar dan tunda payment gateway. |
| 0.10 | 17 Desember 2026 | Catat pustaka web, mobile, job, UI, pengujian serta bahasa dan tema dari TDD yang disetujui. |
| 0.11 | 17 Desember 2026 | Kunci Node.js 24, pnpm 12 dan TypeScript 6.0, serta catat SeaweedFS untuk object storage lokal. |
| 0.12 | 17 Desember 2026 | Catat tsup, Zod 4, uuid dan versi Vitest untuk paket bersama. |
| 0.13 | 17 Desember 2026 | Catat NestJS 12, Fastify, nestjs-pino, pg-boss 12, TypeORM 1, ioredis, Testcontainers dan unplugin-swc untuk API dan worker. |
| 0.14 | 17 Desember 2026 | Tautkan alasan backend ESM ke TDD 01 agar tidak duplikat. |
| 0.15 | 18 Desember 2026 | Catat dependency-cruiser untuk uji arsitektur. |
| 0.16 | 18 Desember 2026 | Catat versi React, Vite, Tailwind, React Native dan Expo pada fondasi klien. |
| 0.17 | 18 Desember 2026 | Catat kebutuhan runtime, JWT, cookie dan email dashboard. |
| 0.18 | 18 Desember 2026 | Catat modul native untuk kunci perangkat dan PIN kasir. |
| 0.19 | 18 Desember 2026 | Catat pustaka label, Excel dan kamera kasir. |
