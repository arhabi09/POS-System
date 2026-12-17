# Basecode langkah 3a — API NestJS dan worker

Draft v0.1 · 17 Desember 2026

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `apps/api` (NestJS + Fastify) menjawab `GET /v1/health` dengan envelope TDD 05, mencatat log terstruktur dan memetakan `AppError` ke status HTTP. `apps/worker` (NestJS standalone) menjalankan pg-boss di schema `jobs` dengan graceful shutdown. `pnpm db:migrate` memasang schema `jobs`.

**Architecture:** Backend memakai ESM karena NestJS 12 dan pg-boss 12 hanya tersedia sebagai ESM. Preset `@pos/typescript-config/nest.json` diubah ke ESM dan `@pos/backend-shared-kernel` dipindah ke ESM. Migrasi domain, RLS dan TypeORM entity ada di langkah 3b.

**Tech Stack:** NestJS 12, `@nestjs/platform-fastify`, nestjs-pino 5 + pino 10, TypeORM 1 + `pg` 8 (hanya koneksi untuk health di langkah ini), ioredis 6, pg-boss 12, Zod 4, Vitest 5, Testcontainers 12.

**Spec:** [rancangan basecode](../specs/2026-12-17-basecode-design.md), [TDD 02](../../technical/02-backend-architecture.md), [TDD 05](../../technical/05-rest-api.md), [TDD 15](../../technical/15-background-jobs.md), [TDD 17](../../technical/17-observability.md#log), [TDD 18](../../technical/18-testing.md), [TDD 03](../../technical/03-database.md) (role).

## Lingkungan pelaksana

- Shell default memakai Node 20. Jalankan `. .superpowers/env.sh` di root repo sebelum perintah apa pun (Node 24, pnpm 12, Docker di PATH).
- Docker Desktop berjalan. `pnpm infra:up` menyalakan Postgres 18 (`localhost:5432`, db `pos`), Redis (`6379`). Role dan kata sandi lokal ada di `.env.example`: `pos_migrator`/`pos_migrator_local`, `pos_app`/`pos_app_local`. `pos_app` tidak boleh DDL.
- pnpm 12 memblokir build script dependensi. Bila `pnpm add` gagal dengan `ERR_PNPM_IGNORED_BUILDS`, tambahkan paket ke `allowBuilds` di `pnpm-workspace.yaml` hanya bila memang dibutuhkan.
- Pola paket yang ada: lihat `packages/constants` (tsup) dan `packages/backend/shared-kernel` (tsc). Konfigurasi ESLint memakai `@pos/eslint-config/node`, tsconfig memakai preset di `tooling/typescript`.
- Commit memakai Conventional Commits. Hook lint-staged dan commitlint aktif.

## Global Constraints

- Paket `apps/api`, `apps/worker` dan `packages/backend/*` memakai `"type": "module"`, `module`/`moduleResolution` `NodeNext`, import relatif berakhiran `.js`, `experimentalDecorators` dan `emitDecoratorMetadata` aktif.
- Nama paket: `@pos/api`, `@pos/worker`. Skrip: `dev`, `build`, `start`, `typecheck`, `lint`, `test`.
- Konfigurasi dibaca dari environment dan divalidasi Zod saat startup. Variabel wajib yang hilang menghentikan proses dengan pesan yang menyebut nama variabel. Contoh nilai di `apps/<app>/.env.example`.
- Respons sukses `{ data, requestId }`, error `{ error: { code, message, details }, requestId }`, tanpa `success`. Header respons `X-Request-Id` dan `X-Correlation-Id`.
- Pemetaan `AppError.kind` → status: `validation` 400, `authorization` 403, `not_found` 404, `conflict` 409, `domain` 422, `external_service` 502, `infrastructure` 503. Error lain → 500 kode `INTERNAL_ERROR` tanpa membocorkan pesan atau stack.
- Body maksimum 1 MB. Log JSON pino; field `password`, `pin`, `token`, `otp`, `mfaCode`, `privateKey`, `accountNumber`, header `authorization` dan `cookie` di-redact. Body request tidak dicatat.
- API dan worker terhubung ke Postgres sebagai `pos_app`. Hanya perintah migrasi yang memakai `pos_migrator`.

## Review Focus

- Postgres atau Redis mati saat API berjalan: `GET /v1/health` menjawab 503 dengan `status: 'degraded'` dan cek yang `down`, bukan hang atau 500. Batas waktu tiap cek 2 detik. Task 4.
- Request dengan `X-Correlation-Id` dari klien: nilai itu dipakai ulang di respons dan log. Tanpa header, server membuat UUID. Nilai bukan UUID atau lebih dari 128 karakter diganti. Task 3.
- Body JSON rusak atau lebih dari 1 MB: 400 atau 413 dengan envelope error, bukan HTML Fastify. Route tidak ada: 404 envelope `ROUTE_NOT_FOUND`. Task 3.
- Worker menerima SIGTERM saat job berjalan: berhenti mengambil job baru dan menunggu job selesai sampai 30 detik. Job yang belum selesai tetap ada setelah restart. Task 5.
- `pnpm db:migrate` dijalankan dua kali: kedua kalinya tidak gagal. Task 5.

---

### Task 1: Backend ESM

**Files:**
- Modify: `tooling/typescript/nest.json` (ESM: hapus `verbatimModuleSyntax: false`, tetap `experimentalDecorators`, `emitDecoratorMetadata`), `tooling/typescript/fixtures/nest/*` (fixture jadi ESM dengan import `.js`)
- Modify: `packages/backend/shared-kernel/{package.json,src/**/*.ts}` (`"type": "module"`, import relatif `.js`; ganti nama `vitest.config.mts`→`vitest.config.ts`, `eslint.config.mjs`→`eslint.config.js`)

**Interfaces:**
- Produces: preset `nest.json` untuk aplikasi dan modul NestJS ESM. Ekspor `@pos/backend-shared-kernel` tidak berubah.

- [ ] **Step 1:** Ubah fixture `tooling/typescript/fixtures/nest` menjadi ESM (`"type": "module"`, `import type { Clock } from './clock.js'`) dan tambahkan pada fixture sebuah kelas dengan decorator yang menerima dependensi kelas lain lewat constructor (metadata DI). Jalankan `pnpm --filter @pos/typescript-config typecheck`. Expected: lulus setelah preset diubah; catat hasil sebelum perubahan di ledger.
- [ ] **Step 2:** Ubah preset dan shared-kernel. Jalankan `pnpm --filter @pos/backend-shared-kernel test build` lalu `node --input-type=module -e "import('@pos/backend-shared-kernel').then(m => console.log(Object.keys(m).length))"` dari `packages/backend/shared-kernel`. Expected: tes lulus, 19 ekspor.
- [ ] **Step 3:** Commit `refactor(backend): switch backend packages to esm`.

### Task 2: Kerangka `apps/api`

**Files:**
- Create: `apps/api/{package.json,tsconfig.json,tsconfig.build.json,eslint.config.js,vitest.config.ts,.env.example}`, `apps/api/src/main.ts`, `src/app.module.ts`, `src/app.factory.ts`, `src/config/env.ts`, `src/config/env.test.ts`
- Modify: root `.gitignore` tidak perlu; `turbo.json` bila `start` perlu.

**Interfaces:**
- Produces: `loadEnv(source: Record<string, string | undefined>): ApiEnv` dengan `ApiEnv = { NODE_ENV: 'development' | 'test' | 'production'; PORT: number (default 3000); DATABASE_URL: string; REDIS_URL: string; LOG_LEVEL: 'fatal'|'error'|'warn'|'info'|'debug'|'trace' (default 'info'); APP_VERSION: string (default '0.0.0') }`. Melempar `Error` yang menyebut nama variabel bermasalah.
- Produces: `createApp(env: ApiEnv): Promise<NestFastifyApplication>` yang memasang prefix global `v1`, batas body 1 MB, dan semua komponen Task 3–4. `main.ts` hanya memanggil `loadEnv(process.env)`, `createApp`, `listen(PORT, '0.0.0.0')` dan `enableShutdownHooks()`.
- `.env.example`: `DATABASE_URL=postgres://pos_app:pos_app_local@localhost:5432/pos`, `REDIS_URL=redis://localhost:6379`.
- Skrip: `dev` = jalankan `src/main.ts` dengan watch memakai `tsx` atau `node --watch` di atas hasil `tsc --watch`; pilih satu dan catat. `build` = `tsc -p tsconfig.build.json`. `start` = `node dist/main.js`.

- [ ] **Step 1:** Tulis `env.test.ts`: default `PORT` 3000 dan `LOG_LEVEL` `info`; `DATABASE_URL` hilang melempar error yang memuat `DATABASE_URL`; `PORT=abc` ditolak. Expected: FAIL.
- [ ] **Step 2:** Implementasikan `loadEnv`, `AppModule` kosong, `createApp` dan `main.ts`. Expected: tes lulus; `pnpm --filter @pos/api build` lulus.
- [ ] **Step 3:** Commit `feat(api): scaffold nestjs fastify app with validated env`.

### Task 3: Request context, log, envelope dan error

**Files:**
- Create: `apps/api/src/http/request-id.ts` (hook Fastify `onRequest`), `src/http/envelope.interceptor.ts`, `src/http/app-exception.filter.ts`, `src/http/logger.ts` (konfigurasi nestjs-pino), uji `src/http/http.e2e.test.ts`
- Create: `apps/api/src/testing/test-app.ts` (membuat app dengan `HealthModule` diganti stub agar uji HTTP tidak butuh database)

**Interfaces:**
- Consumes: `AppError`, `ErrorKind` dari `@pos/backend-shared-kernel`; `HEADERS` dari `@pos/constants`.
- Produces: setiap request punya `requestId` (UUID v7 dari `UuidV7Generator`) dan `correlationId` (dari header bila UUID valid dan ≤128 karakter, selain itu `requestId`), tersedia di `request.raw` dan di log pino setiap baris. Header respons `X-Request-Id`, `X-Correlation-Id`.
- Produces: `EnvelopeInterceptor` membungkus nilai kembalian controller menjadi `{ data, requestId }`. Controller yang perlu status lain memakai `@HttpCode`. Controller boleh mengembalikan objek `Paged<T> = { items: T[]; page: PageInfo }` untuk respons daftar `{ data: items, page, requestId }`.
- Produces: `AppExceptionFilter` memetakan sesuai Global Constraints; `HttpException` Nest dipetakan: 404 → `ROUTE_NOT_FOUND`, 400 body JSON rusak → `VALIDATION_INVALID_JSON`, 413 → `REQUEST_TOO_LARGE`, lainnya → `HTTP_<status>`. Error 5xx dicatat level `error` dengan stack; 4xx level `warn` tanpa stack.

- [ ] **Step 1:** Tulis `http.e2e.test.ts` memakai `app.inject()` Fastify dengan controller uji yang: mengembalikan objek; melempar `NotFoundError('CATALOG_PRODUCT_NOT_FOUND', ...)`; melempar `DomainError`; melempar `Error('rahasia')`. Assert: envelope sukses dan `requestId` sama dengan header `X-Request-Id`; 404/422 dengan kode asli; 500 `INTERNAL_ERROR` tanpa kata "rahasia"; `X-Correlation-Id` klien valid dipantulkan, nilai `"bukan-uuid"` diganti; route tak ada → 404 `ROUTE_NOT_FOUND`; body `{"a":` → 400 `VALIDATION_INVALID_JSON`; body 1,1 MB → 413 `REQUEST_TOO_LARGE`; tidak ada field `success`. Uji redaksi: logger menulis ke stream memori, request dengan header `authorization: Bearer x` → string `Bearer x` tidak muncul di log. Expected: FAIL.
- [ ] **Step 2:** Implementasikan. Expected: PASS.
- [ ] **Step 3:** Commit `feat(api): add request ids, structured logging and error envelope`.

### Task 4: Health

**Files:**
- Create: `apps/api/src/health/{health.module.ts,health.controller.ts,health.service.ts,checks.ts}`, `src/infrastructure/database.module.ts` (TypeORM `DataSource` tanpa entity, `pos_app`), `src/infrastructure/redis.module.ts` (ioredis), uji `src/health/health.service.test.ts` dan `apps/api/test/health.integration.test.ts`

**Interfaces:**
- Consumes: `healthResponseSchema`, `HealthResponse` dari `@pos/contracts`.
- Produces: `GET /v1/health` → 200 `{ data: { status: 'ok', checks: { postgres: 'up', redis: 'up' }, version }, requestId }`; bila ada cek `down` → 503 dengan `status: 'degraded'` di `data` (tetap envelope sukses karena ini laporan status, bukan error). Tiap cek dibatasi 2 detik.
- Produces: `HealthService.check(): Promise<HealthResponse>` dengan dependensi `checks: Record<string, () => Promise<void>>` yang dapat disuntik untuk uji.

- [ ] **Step 1:** Tulis uji unit `HealthService`: semua cek sukses → ok; satu cek melempar → degraded dan `down`; satu cek tidak selesai 5 detik → `down` dalam ~2 detik (pakai fake timers). Tulis uji integrasi dengan Testcontainers (`postgres:18-alpine` dengan `infrastructure/docker/postgres/init` di-mount ke `/docker-entrypoint-initdb.d`, dan `redis:8-alpine`): health 200 dan body lolos `dataEnvelope(healthResponseSchema)`; setelah container Redis dihentikan → 503 `degraded`, `redis: 'down'`. Expected: FAIL.
- [ ] **Step 2:** Implementasikan. Uji integrasi dijalankan oleh skrip `test:integration` (bukan `test`), dan turbo task `test:integration` ditambahkan tanpa cache. Expected: PASS untuk `test` dan `test:integration`.
- [ ] **Step 3:** Jalankan `pnpm infra:up`, salin `.env.example` ke `apps/api/.env`, `pnpm dev:api`, lalu `curl -i localhost:3000/v1/health`. Expected: 200 dengan envelope. Commit `feat(api): add health endpoint for postgres and redis`.

### Task 5: Worker dan schema jobs

**Files:**
- Create: `apps/worker/{package.json,tsconfig.json,tsconfig.build.json,eslint.config.js,vitest.config.ts,.env.example}`, `src/main.ts`, `src/worker.module.ts`, `src/config/env.ts`, `src/jobs/job-runner.ts`, `src/jobs/install-schema.ts`, `src/jobs/queues.ts`, uji unit `src/config/env.test.ts`, uji integrasi `test/worker.integration.test.ts`
- Modify: root `package.json` skrip `db:migrate` menjalankan `pnpm --filter @pos/worker db:install-jobs` (sementara sampai langkah 3b)

**Interfaces:**
- Produces: `WorkerEnv = { NODE_ENV; DATABASE_URL (pos_app); LOG_LEVEL; SHUTDOWN_TIMEOUT_MS (default 30000) }`; `installJobsSchema(migratorUrl: string, appRole = 'pos_app'): Promise<void>` membuat schema `jobs` milik `pos_migrator`, menjalankan migrasi pg-boss, lalu memberi `pos_app` USAGE pada schema dan SELECT, INSERT, UPDATE, DELETE pada semua tabel serta USAGE pada sequence, termasuk default privileges. Idempoten. Dibaca dari `MIGRATOR_DATABASE_URL`.
- Produces: `JobRunner` (provider Nest) membungkus `PgBoss` dengan `schema: 'jobs'`, `migrate: false`; `onApplicationBootstrap` memanggil `start()`; `beforeApplicationShutdown` memanggil `stop({ graceful: true, timeout: SHUTDOWN_TIMEOUT_MS })`. `register(queue, handler, options)` untuk antrean dari TDD 15. `QUEUES` berisi nama antrean TDD 15 sebagai konstanta `as const`.
- Produces: antrean `maintenance` dengan handler `maintenance.heartbeat` yang hanya mencatat log, untuk membuktikan alur.
- `main.ts` membuat `NestFactory.createApplicationContext(WorkerModule)` dan `enableShutdownHooks()`.

- [ ] **Step 1:** Tulis uji env worker (default timeout 30000, `DATABASE_URL` wajib). Tulis uji integrasi Testcontainers: `installJobsSchema` dua kali tanpa error; `pos_app` tidak punya hak `CREATE` di schema `jobs`; worker kirim job ke `maintenance` dan handler dipanggil; job yang sedang berjalan saat `app.close()` menunggu sampai selesai (handler 500 ms); job yang dikirim saat worker mati diproses setelah worker baru dinyalakan. Expected: FAIL.
- [ ] **Step 2:** Implementasikan. Expected: PASS.
- [ ] **Step 3:** Jalankan `pnpm infra:up && pnpm db:migrate && pnpm db:migrate && pnpm dev:worker`. Expected: migrasi kedua lulus, worker log siap. Commit `feat(worker): run pg-boss in the jobs schema with graceful shutdown`.

### Task 6: CI, dokumen dan verifikasi

**Files:**
- Modify: `.github/workflows/ci.yml` (job `integration` menjalankan `pnpm turbo run test:integration` di ubuntu dengan Docker), `README.md` (cara menjalankan API dan worker, naikkan versi), `docs/technical/01-monorepo.md` dan `docs/technical/02-backend-architecture.md` (catat backend ESM dan Fastify, naikkan versi minor), `docs/tech-stack.md` (NestJS 12, Fastify, nestjs-pino, pg-boss 12, TypeORM 1, ioredis, Testcontainers), rancangan basecode (pecah langkah 3 menjadi 3a dan 3b)

- [ ] **Step 1:** Dari clone bersih: `pnpm install --frozen-lockfile && pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm turbo run test:integration`. Expected: lulus.
- [ ] **Step 2:** Cocokkan versi dan tanggal dokumen dengan riwayat, periksa tautan.
- [ ] **Step 3:** Commit `docs: record backend esm, api and worker setup`.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan rencana langkah 3a basecode. |
