# Basecode langkah 1 — root workspace, tooling dan infrastruktur lokal

Draft v0.3 · 17 Desember 2026

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Root monorepo pnpm + Turborepo dengan tooling bersama, Git hooks dan Docker Compose lokal, siap ditempati aplikasi dan paket pada langkah berikutnya.

**Architecture:** Workspace pnpm mendaftarkan `apps/*`, `packages/*`, `packages/backend/*` dan `tooling/*`. Konfigurasi TypeScript, ESLint dan Prettier menjadi paket `@pos/*` di `tooling/` yang dikonsumsi lewat `workspace:*`. Layanan lokal berjalan dari satu berkas Compose.

**Tech Stack:** Node.js 24, pnpm 12.29.0, Turborepo 2, TypeScript 6.0, ESLint 10 + typescript-eslint 8, Prettier 3, Husky 9, lint-staged, commitlint, Docker Compose.

**Spec:** [rancangan basecode](../specs/2026-12-17-basecode-design.md), [TDD 01](../../technical/01-monorepo.md), [TDD 19](../../technical/19-infrastructure.md#tahap-development), [TDD 21](../../technical/21-coding-standards.md), [TDD 22](../../technical/22-development-workflow.md).

## Global Constraints

- `engines.node`: `>=24 <25`. `.nvmrc`: `24`. `packageManager`: `pnpm@12.29.0`.
- TypeScript dikunci `~6.0.3`. TypeScript 7 belum didukung typescript-eslint (`<6.1.0`) dan Nest CLI (`~6.0.2`).
- Nama paket memakai namespace `@pos/*`. Dependensi internal memakai `workspace:*`.
- tsconfig dasar: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` aktif.
- Prettier: `printWidth: 100`, `singleQuote: true`, `trailingComma: 'all'`.
- ESLint: typescript-eslint strict + type-checked. `any` dilarang.
- Layanan lokal: `postgres:18`, Redis, SeaweedFS (pengganti MinIO yang tidak lagi tersedia), Mailpit. `grafana/otel-lgtm` hanya di profil `observability`.
- Tidak ada rahasia sungguhan di repo. `.env.example` hanya berisi nilai lokal.

## Review Focus

- Port host sudah dipakai proses lain (5432, 6379): port dapat diubah lewat `.env` tanpa mengedit Compose. Task 4 menguji `POSTGRES_PORT` override.
- `pnpm install` dari clone bersih tanpa cache: harus lulus dengan `--frozen-lockfile`. Task 5 memverifikasi.
- Commit dengan pesan bebas seperti `update` harus ditolak hook. Task 3 memverifikasi.
- Workspace tanpa berkas TypeScript: `pnpm lint` dan `pnpm typecheck` tidak boleh gagal hanya karena belum ada paket. Task 2 memverifikasi.
- Volume data Postgres bertahan setelah `infra:down`; penghapusan data hanya lewat `infra:reset`. Task 4 memverifikasi.

---

### Task 1: Root workspace

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `.nvmrc`, `.npmrc`, `.gitignore`, `.editorconfig`, `.env.example`

**Interfaces:**
- Produces: skrip root `dev`, `build`, `lint`, `typecheck`, `test`, `format`, `format:check`, `infra:up`, `infra:down`, `infra:reset`, `infra:logs`, dan placeholder `db:migrate`, `db:rollback`, `db:seed` yang mencetak "belum tersedia" lalu keluar 0 sampai langkah 3.
- Task turbo: `build` (dependsOn `^build`, outputs `dist/**`), `typecheck` dan `lint` (dependsOn `^build`), `test` (dependsOn `^build`), `dev` (`cache: false`, `persistent: true`).

- [ ] **Step 1:** Tulis berkas di atas. `pnpm-workspace.yaml` mendaftarkan `apps/*`, `packages/*`, `packages/backend/*`, `tooling/*`.
- [ ] **Step 2:** Jalankan `pnpm install`. Expected: lockfile `pnpm-lock.yaml` terbentuk tanpa error.
- [ ] **Step 3:** Jalankan `pnpm turbo run build`. Expected: lulus dengan "No tasks were executed" atau 0 paket.
- [ ] **Step 4:** Commit `chore: set up pnpm workspace and turborepo`.

### Task 2: Paket tooling bersama

**Files:**
- Create: `tooling/typescript/{package.json,base.json,node.json,react.json}` → `@pos/typescript-config`
- Create: `tooling/eslint/{package.json,base.js,node.js,react.js}` → `@pos/eslint-config`
- Create: `tooling/prettier/{package.json,index.js}` → `@pos/prettier-config`
- Create: `eslint.config.js`, `prettier.config.js`, `.prettierignore` di root
- Create: `tooling/eslint/fixtures/sample.ts` (uji konfigurasi)

**Interfaces:**
- Produces: `@pos/typescript-config/base.json`, `/node.json` (module `nodenext`), `/react.json` (jsx `react-jsx`, module `esnext`, moduleResolution `bundler`).
- Produces: `@pos/eslint-config` mengekspor `base`, `node`, `react` sebagai array flat config. Paket lain memakai `export default [...base]`.

- [ ] **Step 1:** Tulis fixture `sample.ts` berisi `const x: any = 1` dan `export {}`. Jalankan ESLint pada fixture. Expected: gagal dengan `@typescript-eslint/no-explicit-any`.
- [ ] **Step 2:** Implementasikan konfigurasi sampai Step 1 menghasilkan error yang diharapkan dan `.prettierignore` mengabaikan `pnpm-lock.yaml`, `dist`, `coverage`, `.turbo`.
- [ ] **Step 3:** Ubah fixture menjadi kode valid. Jalankan `pnpm lint` dan `pnpm format:check` dari root. Expected: lulus.
- [ ] **Step 4:** Commit `chore(tooling): add shared typescript, eslint and prettier configs`.

### Task 3: Git hooks dan commitlint

**Files:**
- Create: `.husky/pre-commit` (jalankan `pnpm lint-staged`), `.husky/commit-msg` (jalankan commitlint), `commitlint.config.js`, konfigurasi `lint-staged` di `package.json`
- Modify: `package.json` skrip `prepare: husky`

- [ ] **Step 1:** Jalankan `echo "update" | pnpm commitlint`. Expected: gagal (tipe kosong).
- [ ] **Step 2:** Jalankan `echo "chore: test" | pnpm commitlint`. Expected: lulus.
- [ ] **Step 3:** Coba `git commit --allow-empty -m "update"`. Expected: ditolak hook. Lalu commit perubahan dengan `chore: add git hooks and commitlint`.

### Task 4: Docker Compose lokal

> Catatan pelaksanaan: MinIO diganti SeaweedFS (S3 di port 8333), role dibuat oleh `00-roles.sh`, `wait-healthy.sh` tidak dibuat karena `up --wait` sudah menunggu, dan semua port hanya dibuka di `127.0.0.1`. Isi task di bawah adalah rencana awal.

**Files:**
- Create: `infrastructure/docker/compose.yaml`, `infrastructure/docker/postgres/init/00-roles.sql`, `infrastructure/scripts/wait-healthy.sh`
- Modify: `.env.example` (port dan kredensial lokal)

**Interfaces:**
- Produces: database `pos` di `localhost:${POSTGRES_PORT:-5432}`, Redis `${REDIS_PORT:-6379}`, MinIO API `9000` dan konsol `9001`, Mailpit SMTP `1025` dan UI `8025`. Bucket MinIO `pos-local` dibuat oleh service sekali jalan.
- Produces: role `pos_migrator`, `pos_app` (tanpa BYPASSRLS), `pos_readonly`, `pos_maintenance` dibuat oleh `00-roles.sql` dengan kata sandi lokal dari `.env.example`. Langkah 3 memakai role ini.

- [ ] **Step 1:** Tulis Compose dengan healthcheck untuk setiap layanan, volume bernama, dan profil `observability` untuk `grafana/otel-lgtm`. Skrip root: `infra:up` = `docker compose -f infrastructure/docker/compose.yaml --env-file .env up -d --wait`, `infra:reset` menambah `down -v`.
- [ ] **Step 2:** Jalankan `pnpm infra:up`. Expected: empat layanan `healthy`.
- [ ] **Step 3:** Verifikasi `psql` sebagai `pos_app`: `select rolbypassrls from pg_roles where rolname='pos_app'` menghasilkan `f`. Verifikasi Mailpit `curl localhost:8025` 200 dan bucket `pos-local` ada.
- [ ] **Step 4:** Jalankan `pnpm infra:down` lalu `pnpm infra:up`. Expected: tabel uji yang dibuat sebelumnya masih ada. Jalankan `POSTGRES_PORT=55432 pnpm infra:up`. Expected: Postgres terdengar di 55432.
- [ ] **Step 5:** Commit `chore(infra): add local docker compose services`.

### Task 5: README, CI dan verifikasi clone bersih

**Files:**
- Modify: `README.md` (prasyarat dan penyiapan lokal, naikkan versi dokumen)
- Create: `.github/workflows/ci.yml` (install `--frozen-lockfile`, `format:check`, `lint`, `typecheck`, `test`, `build`, commitlint untuk PR)
- Modify: `docs/tech-stack.md` (catat versi Node, pnpm, TypeScript, naikkan versi)

- [ ] **Step 1:** Clone repo ke direktori sementara, jalankan `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Expected: semua lulus.
- [ ] **Step 2:** Cocokkan versi dan tanggal dokumen dengan riwayat, periksa tautan.
- [ ] **Step 3:** Commit `docs: document local setup and add ci workflow`, push branch `chore/basecode-root-tooling`, buka PR.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan rencana langkah 1 basecode. |
| 0.2 | 17 Desember 2026 | Catat penggantian MinIO dengan SeaweedFS dan pembungkus Compose dari hasil pelaksanaan. |
| 0.3 | 17 Desember 2026 | Tandai isi Task 4 sebagai rencana awal dan catat hasil pelaksanaan. |
