# Basecode langkah 2 — paket bersama dan shared-kernel

Draft v0.1 · 17 Desember 2026

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Paket lintas platform `@pos/constants`, `@pos/validators`, `@pos/contracts`, `@pos/business-logic`, `@pos/api-client`, `@pos/design-tokens`, `@pos/testing` dan `@pos/backend-shared-kernel` berisi fondasi yang dipakai API, worker, web dan mobile, masing-masing dengan uji.

**Architecture:** Paket lintas platform dibangun dengan tsup ke ESM + CJS + deklarasi tipe, sehingga dapat dipakai NestJS (CommonJS), Vite dan Metro tanpa menunggu keputusan ESM/CJS backend di langkah 3. `shared-kernel` hanya untuk Node dan bebas NestJS serta TypeORM sesuai [TDD 02](../../technical/02-backend-architecture.md#shared-kernel).

**Tech Stack:** tsup 9, Vitest 5, Zod 4, decimal.js 10, uuid 14.

**Spec:** [rancangan basecode](../specs/2026-12-17-basecode-design.md), [TDD 01](../../technical/01-monorepo.md#kepemilikan-kode-bersama), [TDD 02](../../technical/02-backend-architecture.md), [TDD 05](../../technical/05-rest-api.md#format-respons), [TDD 13](../../technical/13-design-system.md#token), [TDD 18](../../technical/18-testing.md#fixture-bersama), [konvensi database](../../database/conventions.md#presisi-dan-waktu).

## Global Constraints

- Setiap paket: `package.json` bernama `@pos/<nama>`, skrip `build`, `typecheck`, `lint`, `test`; `exports` dengan kondisi `import`, `require` dan `types`; `eslint.config.js` memakai `@pos/eslint-config/node`.
- Aturan TDD 21: tanpa `any`, tanpa enum TypeScript, tanpa `new Date()` di luar adapter `Clock`, nominal dan kuantitas memakai decimal.js.
- Nilai desimal di kontrak berupa string. Skala: uang 4, harga modal per unit 6, kuantitas 6, persentase 6.
- ID berupa UUID v7. Tanggal bisnis `YYYY-MM-DD`. Waktu ISO 8601 UTC.
- Respons API: `{ data, requestId }`, `{ data, page: { nextCursor, hasMore }, requestId }`, `{ error: { code, message, details }, requestId }`. Tanpa field `success`.
- Paket klien tidak mengimpor `@pos/backend-*`, NestJS, TypeORM atau modul Node seperti `node:async_hooks`.

## Review Focus

- Nominal desimal dengan skala lebih dari yang diizinkan (`"1.00001"` untuk uang) atau notasi eksponen (`"1e3"`): validator menolak. Task 2.
- Respons server non-JSON atau tanpa envelope (misalnya 502 dari proxy berisi HTML): api-client melempar `ApiError` dengan kode `NETWORK_INVALID_RESPONSE`, bukan crash parsing. Task 4.
- Retry `POST` setelah timeout: `Idempotency-Key` yang sama dipakai ulang. Task 4.
- Uang tunai kurang dari total: `calculateChange` menolak dengan error, bukan kembalian negatif. Task 3.
- `RequestContextStore.require()` di luar request: melempar error yang jelas, bukan `undefined` diam-diam. Task 6.

---

### Task 1: Infrastruktur paket dan `@pos/constants`

**Files:**
- Create: `packages/constants/{package.json,tsconfig.json,tsup.config.ts,eslint.config.js,vitest.config.ts,src/index.ts,src/index.test.ts}`
- Create: `tooling/typescript/library.json` (extends `base.json`, `module: ESNext`, `moduleResolution: Bundler`, `noEmit: true`; tsup yang menulis output)
- Modify: `turbo.json` bila perlu agar `test` tidak bergantung pada `build` paket sendiri

**Interfaces:**
- Produces: `SUPPORTED_LOCALES = ['id', 'en'] as const`, `type Locale`, `DEFAULT_LOCALE: Locale = 'id'`, `THEME_PREFERENCES = ['light', 'dark', 'system'] as const`, `type ThemePreference`, `HEADERS` (`authorization`, `idempotencyKey: 'Idempotency-Key'`, `correlationId: 'X-Correlation-Id'`, `requestId: 'X-Request-Id'`, `clientVersion: 'X-Client-Version'`, `clientPlatform: 'X-Client-Platform'`, `deviceId: 'X-Device-Id'`, `acceptLanguage: 'Accept-Language'`), `DECIMAL_SCALE = { money: 4, unitCost: 6, quantity: 6, percent: 6 } as const`.

- [ ] **Step 1:** Tulis `index.test.ts`: `DEFAULT_LOCALE` termasuk `SUPPORTED_LOCALES`; `HEADERS.idempotencyKey === 'Idempotency-Key'`; `DECIMAL_SCALE.money === 4`. Jalankan `pnpm --filter @pos/constants test`. Expected: FAIL (modul belum ada).
- [ ] **Step 2:** Implementasikan. Jalankan test, build, lalu `node -e "require('@pos/constants')"` dan `node --input-type=module -e "import('@pos/constants')"` dari root. Expected: PASS, CJS dan ESM termuat.
- [ ] **Step 3:** Commit `feat(constants): add shared constants package`.

### Task 2: `@pos/validators`

**Files:** `packages/validators/` dengan berkas standar Task 1, `src/decimal.ts`, `src/identifiers.ts`, `src/phone.ts`, uji per berkas.

**Interfaces:**
- Consumes: `DECIMAL_SCALE` dari Task 1.
- Produces: `decimalString(scale: number): z.ZodString` (pola `^-?\d+(\.\d+)?$`, digit pecahan ≤ scale), `moneyString`, `unitCostString`, `quantityString`, `percentString`; `uuidV7Schema`; `businessDateSchema` (`YYYY-MM-DD`, tanggal kalender valid); `skuSchema` (1–64 karakter `[A-Za-z0-9._-]`); `normalizeIndonesianPhone(input: string): string | null` (menerima `08…`, `628…`, `+628…`, keluaran `+628…`, panjang total 11–15 digit setelah `+`).

- [ ] **Step 1:** Tulis uji: `moneyString` menerima `"15000.0000"`, `"-5"`, menolak `"1.00001"`, `"1e3"`, `"abc"`, `""`; `quantityString` menerima `"1.500000"`; `uuidV7Schema` menolak UUID v4; `businessDateSchema` menolak `"2026-02-30"`; `normalizeIndonesianPhone('0812-3456-7890') === '+6281234567890'`, `normalizeIndonesianPhone('12345') === null`. Expected: FAIL.
- [ ] **Step 2:** Implementasikan dengan Zod 4. Expected: PASS.
- [ ] **Step 3:** Commit `feat(validators): add decimal, identifier and phone validators`.

### Task 3: `@pos/business-logic` dan `@pos/testing`

**Files:** `packages/business-logic/src/money.ts`, `packages/testing/src/fixtures/change.ts`, `packages/testing/src/fixtures/tenants.ts`, uji.

**Interfaces:**
- Produces (business-logic): `calculateChange(totalDue: string, tendered: string): string` mengembalikan string skala 4; melempar `InsufficientPaymentError` (kode `SALES_INSUFFICIENT_PAYMENT`) bila `tendered < totalDue`. `roundMoney(value: string): string` (ROUND_HALF_UP, skala 4).
- Produces (testing): `changeFixtures: ReadonlyArray<{ name: string; totalDue: string; tendered: string; expected: string }>`; `TENANT_A`, `TENANT_B` (UUID v7 tetap) dan `SHARED_SKU = 'SKU-001'` untuk uji isolasi.

- [ ] **Step 1:** Tulis `changeFixtures` minimal 3 kasus (`"15000.0000"`/`"20000"`→`"5000.0000"`, pas, pecahan `"0.3333"`) dan uji business-logic yang menjalankan semua fixture, plus uji `tendered < totalDue` melempar error dengan `code === 'SALES_INSUFFICIENT_PAYMENT'`, dan `roundMoney('1.00005') === '1.0001'`. Expected: FAIL.
- [ ] **Step 2:** Implementasikan dengan decimal.js. `@pos/testing` hanya devDependency di business-logic. Expected: PASS.
- [ ] **Step 3:** Commit `feat(business-logic): add change calculation with shared fixtures`.

### Task 4: `@pos/contracts` dan `@pos/api-client`

**Files:** `packages/contracts/src/{envelope.ts,errors.ts,health.ts}`, `packages/api-client/src/{client.ts,api-error.ts}`, uji.

**Interfaces:**
- Produces (contracts): `dataEnvelope<T>(schema: T)`, `pageEnvelope<T>(item: T)`, `errorEnvelopeSchema`, `type ErrorBody = { code: string; message: string; details: Record<string, unknown> | null }`, `healthResponseSchema` (`{ status: 'ok' | 'degraded', checks: Record<string, 'up' | 'down'>, version: string }`).
- Produces (api-client): `createApiClient(options: ApiClientOptions): ApiClient` dengan `ApiClientOptions = { baseUrl: string; platform: 'web' | 'pos'; clientVersion: string; getLocale(): Locale; getAccessToken?(): string | null; fetch?: typeof fetch; retries?: number; generateId?(): string }`. `ApiClient.get<T>(path, schema, opts?)`, `post<T>(path, body, schema, opts?)`, `patch<T>(path, body, schema, opts?)` mengembalikan data yang sudah divalidasi. `class ApiError extends Error { status: number; code: string; details; requestId: string | null }`.
- Perilaku: setiap request mengirim `X-Correlation-Id` (baru per pemanggilan, sama untuk semua retry), `Accept-Language`, `X-Client-Version`, `X-Client-Platform`, `Authorization` bila token ada. `POST` mengirim `Idempotency-Key` yang sama di semua retry. Retry hanya untuk kegagalan jaringan dan 502/503/504, default 2 kali. Respons tanpa envelope valid → `ApiError` kode `NETWORK_INVALID_RESPONSE`. Kegagalan jaringan setelah retry habis → `NETWORK_UNAVAILABLE`.

- [ ] **Step 1:** Tulis uji contracts: `dataEnvelope(healthResponseSchema)` menerima contoh TDD 05 dan menolak objek dengan `success`. Tulis uji api-client dengan `fetch` palsu: header terkirim; `POST` yang gagal 503 lalu 200 memakai `Idempotency-Key` yang sama; respons HTML 502 tiga kali → `NETWORK_INVALID_RESPONSE`; respons error envelope 422 → `ApiError` dengan `code` dan `requestId` dari body, tanpa retry. Expected: FAIL.
- [ ] **Step 2:** Implementasikan. `generateId` default memakai `crypto.randomUUID()`. Expected: PASS.
- [ ] **Step 3:** Commit `feat(api-client): add envelope contracts and http client`.

### Task 5: `@pos/design-tokens`

**Files:** `packages/design-tokens/src/{tokens.ts,css.ts,index.ts}`, `packages/design-tokens/scripts/extract-pen.ts` (sekali jalan, membaca `POS.pen` dari path argumen), uji.

**Interfaces:**
- Produces: `colorTokens: Record<ColorToken, { light: string; dark: string }>` berisi 39 token warna dari `POS.pen` dengan nama tanpa prefiks `pos-` (contoh `bg.canvas`, `status.offline.soft`, `chart.1`); `radius = { sm, md, lg }` dalam px dan `fontFamily = 'Inter'` dari berkas yang sama; `spacing` skala kelipatan 4; `toCssVariables(theme: 'light' | 'dark'): string` menghasilkan `--pos-bg-canvas: #F5F6FA;` dst.; `mobileTheme(theme): { colors: Record<ColorToken, string>, radius, spacing, fontFamily }`.

- [ ] **Step 1:** Tulis uji: jumlah token warna 39; `colorTokens['bg.canvas']` sama dengan `{ light: '#F5F6FA', dark: '#0E1120' }`; setiap token punya nilai hex `light` dan `dark`; `toCssVariables('dark')` memuat `--pos-bg-canvas: #0E1120;`. Expected: FAIL.
- [ ] **Step 2:** Jalankan skrip ekstraksi pada `/Users/bvarta-naufal/Documents/POS.pen` untuk menulis `tokens.ts`, lalu implementasikan fungsi. `tokens.ts` di-commit; skrip tidak dipanggil saat build. Expected: PASS.
- [ ] **Step 3:** Commit `feat(design-tokens): add tokens extracted from the design file`.

### Task 6: `@pos/backend-shared-kernel`

**Files:** `packages/backend/shared-kernel/src/domain/{entity.ts,aggregate-root.ts,value-object.ts,domain-event.ts,errors.ts}`, `src/application/{clock.ts,id-generator.ts,unit-of-work.ts,event-bus.ts}`, `src/infrastructure/{request-context.ts,transaction-context.ts}`, `src/index.ts`, uji. Memakai `@pos/typescript-config/nest.json`, build dengan `tsc` ke CJS.

**Interfaces:**
- Produces: `abstract class AppError extends Error { readonly code: string; readonly details: Record<string, unknown> | null }` dan turunan `DomainError`, `ValidationError`, `AuthorizationError`, `NotFoundError`, `ConflictError`, `InfrastructureError`, `ExternalServiceError`, masing-masing dengan `readonly kind` literal yang dipakai presentation untuk status HTTP di langkah 3.
- Produces: `abstract class Entity<TId extends string>` (kesamaan berdasarkan `id`), `abstract class AggregateRoot<TId>` dengan `addEvent(event)` dan `pullEvents(): DomainEvent[]`, `abstract class ValueObject<TProps>` (kesamaan struktural), `interface DomainEvent { eventId; eventType; occurredAt: string; payload }`.
- Produces: `interface Clock { now(): Date }`, `SystemClock`, `FixedClock` (untuk uji, `advance(ms)`); `interface IdGenerator { next(): string }`, `UuidV7Generator`; `interface UnitOfWork { run<T>(work: () => Promise<T>): Promise<T> }`; `interface EventBus { publish(events: DomainEvent[]): Promise<void> }`.
- Produces: `interface RequestContext` persis seperti TDD 02; `RequestContextStore` dengan `run<T>(ctx, fn: () => T): T`, `get(): RequestContext | undefined`, `require(): RequestContext` (melempar `InfrastructureError` kode `REQUEST_CONTEXT_MISSING`); `TransactionContext<TManager>` dengan `run`, `current()` berbasis AsyncLocalStorage.

- [ ] **Step 1:** Tulis uji: `NotFoundError` adalah `AppError` dan `instanceof Error` dengan `code` yang diberikan; `AggregateRoot.pullEvents()` mengosongkan antrean; dua `ValueObject` dengan props sama setara; `UuidV7Generator().next()` lolos `uuidV7Schema` dan berurutan naik; `FixedClock.advance`; `RequestContextStore.require()` di luar `run` melempar `REQUEST_CONTEXT_MISSING`, dan konteks bertahan melewati `await` di dalam `run`. Expected: FAIL.
- [ ] **Step 2:** Implementasikan. Expected: PASS.
- [ ] **Step 3:** Commit `feat(shared-kernel): add domain primitives, ports and request context`.

### Task 7: Verifikasi dan dokumen

- [ ] **Step 1:** Dari clone bersih: `pnpm install --frozen-lockfile && pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build`. Expected: semua lulus.
- [ ] **Step 2:** Perbarui rancangan basecode (catat `ui-web` dan `ui-mobile` pindah ke langkah 5), tech-stack (tsup, Vitest, Zod, uuid) dan README indeks. Cocokkan versi dan tautan.
- [ ] **Step 3:** Commit `docs: record shared packages step`, push branch `chore/basecode-shared-packages`, buka PR.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan rencana langkah 2 basecode. |
