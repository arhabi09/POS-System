# Rancangan basecode monorepo

Draft v0.4 · 17 Desember 2026

Rancangan tahap pertama implementasi: fondasi kode untuk API, worker, web, mobile dan paket bersama sesuai [TDD 01](../../technical/01-monorepo.md). Keputusan teknis tetap mengacu ke [indeks TDD](../../technical/README.md). Dokumen ini hanya menetapkan cakupan dan urutan kerja tahap ini.

## Tujuan

Pengembang dapat meng-clone repo, menjalankan `pnpm install`, `pnpm infra:up`, `pnpm db:migrate`, `pnpm db:seed` dan `pnpm dev`, lalu keempat aplikasi menyala tanpa langkah manual lain sesuai [TDD 22](../../technical/22-development-workflow.md#penyiapan-lokal). Fitur bisnis dibangun di atas fondasi ini pada tahap berikutnya.

## Definisi selesai

1. **Aplikasi menyala.**
   - `apps/api`: NestJS dengan `GET /v1/health` memeriksa PostgreSQL dan Redis, envelope respons, `requestId`, log pino.
   - `apps/worker`: NestJS standalone yang terhubung ke pg-boss.
   - `apps/web`: React + Vite dengan TanStack Router, shell kosong, tombol tema terang/gelap/sistem dan bahasa Indonesia/Inggris.
   - `apps/mobile`: Expo Router yang berjalan di emulator Android, dengan tema dan bahasa yang sama.
2. **Infrastruktur lokal.** Docker Compose menjalankan `postgres:18`, Redis, SeaweedFS dan Mailpit. Migrasi pertama membuat role database sesuai [TDD 03](../../technical/03-database.md) dan satu schema per modul.
3. **Kerangka 22 modul backend.** Setiap modul di `packages/backend/` memiliki `package.json`, struktur lapisan, NestJS module kosong, `index.ts` sebagai ekspor publik dan `AGENTS.md`. Tanpa logika bisnis. `shared-kernel` berisi primitive dasar: `AppError`, port `Clock` dan tipe request context.
4. **Paket bersama.** `contracts`, `validators`, `constants`, `api-client`, `business-logic`, `design-tokens` dan `testing` ada dengan satu contoh ekspor dan uji. `ui-web` dan `ui-mobile` dibuat di langkah 5 bersama aplikasinya agar versi React, Tailwind dan React Native sama. `design-tokens` memuat 43 token dari desain `POS.pen` untuk tema terang dan gelap.
5. **Kualitas.** `pnpm lint`, `pnpm typecheck`, `pnpm test` dan `pnpm build` lulus. dependency-cruiser menolak impor lintas batas. Husky, lint-staged dan commitlint aktif. Workflow GitHub Actions untuk PR berjalan hijau.

## Di luar cakupan

- Alur bisnis apa pun, termasuk login, shift dan penjualan. Alur pertama dari ujung ke ujung dikerjakan di tahap berikutnya.
- Tabel domain selain yang dibutuhkan untuk role dan schema.
- Deployment, staging dan layanan berbayar.
- SQLCipher, printer dan perangkat kasir.

## Pendekatan

| Pendekatan | Kelebihan | Kekurangan |
|---|---|---|
| A. Tulis semua berkas dengan tangan | Struktur persis sesuai TDD | Konfigurasi native Expo dan Vite rawan salah |
| B. Generator resmi untuk aplikasi, skrip generator internal untuk 22 modul | Konfigurasi aplikasi mengikuti default resmi, modul seragam | Hasil generator perlu dirapikan ke struktur TDD |
| C. Template monorepo pihak ketiga | Paling cepat | Struktur dan pilihan library tidak sesuai TDD |

Pilihan: **B**. `create-expo-app`, `create-vite` dan Nest CLI dipakai untuk aplikasi, lalu dirapikan. Modul backend dibuat oleh skrip `infrastructure/scripts/new-module` yang juga dipakai untuk modul baru di masa depan.

## Versi

- Node.js 24 LTS dikunci melalui `.nvmrc` dan `engines`.
- pnpm 12 dikunci melalui `packageManager`.
- Versi library memakai rilis stabil terbaru saat pemasangan, lalu dicatat di [stack teknologi](../../tech-stack.md).

## Urutan kerja

1. Root workspace, tooling, Docker Compose.
2. Paket bersama dan `shared-kernel`.
3. Dibagi dua. 3a: API, worker dan schema `jobs` ([rencana](../plans/2026-12-17-basecode-step3a-api-worker.md)). 3b: migrasi TypeORM, schema per modul, grant, RLS dan uji integrasi isolasi.
4. Kerangka 22 modul.
5. Web dan `ui-web`, lalu mobile dan `ui-mobile`.
6. CI dan verifikasi dari clone bersih.

Pekerjaan dikirim sebagai satu PR per langkah agar mudah di-review.

## Keputusan pelaksana

Penamaan berkas konfigurasi, isi seed awal dan bentuk halaman contoh diputuskan pelaksana selama sesuai TDD.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan cakupan, pendekatan dan urutan kerja basecode. |
| 0.2 | 17 Desember 2026 | Ganti MinIO dengan SeaweedFS sesuai TDD 19. |
| 0.3 | 17 Desember 2026 | Pindahkan `ui-web` dan `ui-mobile` ke langkah 5 agar versi React dan React Native mengikuti aplikasi. |
| 0.4 | 17 Desember 2026 | Pecah langkah 3 menjadi 3a (API, worker, schema jobs) dan 3b (migrasi, grant, RLS, uji isolasi). |
