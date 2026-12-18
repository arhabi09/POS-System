# Penjualan kasir inti PR A — rencana implementasi

Draft v0.1 · 18 Desember 2026

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kasir Android membuka shift, menjual tunai dengan keranjang lengkap, menerbitkan nomor struk dan menutup shift. Penjualan disimpan lokal lalu dikirim ke server, yang memotong stok Toko dan membentuk jurnal.

**Architecture:** Hitung keranjang di `@pos/business-logic` yang dipakai perangkat dan server. Perangkat menyimpan shift, penjualan dan `local_outbox` di SQLite terenkripsi, lalu mengirim event ke `POST /v1/sync/push`. Server memproses tiap event dalam transaksi sendiri lewat fungsi publik modul `sales`, `payment`, `cash-management`, `inventory` dan `accounting`.

**Tech Stack:** NestJS + Fastify, PostgreSQL + TypeORM migration SQL mentah, zod di `@pos/contracts`, decimal.js di `@pos/business-logic`, Expo + `expo-sqlite` (SQLCipher), modul native Kotlin `Terminal`, React dashboard.

**Spec:** [rancangan penjualan inti](../specs/2026-12-18-sales-core-design.md)

## Global Constraints

- Nominal dan kuantitas berupa string desimal. Nominal akhir dibulatkan ke rupiah, setengah ke atas (NFR-05).
- ID dibuat dengan UUID v7 di perangkat. Nomor struk `<kode outlet>-<kode terminal>-<YYMMDD>-<urutan 4 digit>`.
- Tanggal bisnis = tanggal Asia/Jakarta saat shift dibuka.
- Idempotensi `(tenant_id, eventId)` dengan `payloadHash` SHA-256 dari JSON kanonik. Hash berbeda menjadi `conflict`.
- Akun: 1101 Kas, 4101 Penjualan, 2102 PPN keluaran (baru), 4102 Pendapatan layanan (baru), 5101 HPP, 1104 Persediaan, 6101 lawan kas masuk/keluar sementara.
- Stok kurang saat diterima server: tetap posting, stok Toko boleh minus, tandai `stock_short`. Harga atau diskon di luar batas: tetap posting, tandai `price_review`.
- Izin: `sales.create` untuk menjual, `cash.record` untuk shift dan kas.
- Setiap dokumen di repo mengikuti aturan versi di `AGENTS.md`.

## Review Focus

- Push yang sama dikirim tiga kali setelah server commit: satu penjualan, satu pembayaran, satu set mutasi dan jurnal (Task 5).
- Event penjualan tiba sebelum `shift.opened`: status `retry`, bukan error (Task 5).
- Diskon transaksi Rp1 pada tiga baris: alokasi berjumlah tepat dan sisa di baris terakhir (Task 1).
- Aplikasi ditutup setelah simpan lokal sebelum push: event tetap `pending` dan terkirim saat dibuka lagi (Task 7).
- Stok Toko 1, penjualan 2 dari perangkat lain: posting tetap jalan, saldo −1, tanda `stock_short` (Task 4).

---

### Task 1: Perhitungan keranjang bersama

**Files:**
- Create: `packages/business-logic/src/cart.ts`, `packages/business-logic/src/cart.test.ts`
- Modify: `packages/business-logic/src/index.ts`

**Interfaces:**
- Produces: `calculateCart(input: CartInput): CartTotals` dengan
  `CartInput = { lines: { id: string; price: string; quantity: string; discount: Discount }[]; discount: Discount; serviceRate: string; taxRate: string; taxIncluded: boolean }`,
  `Discount = { kind: 'amount' | 'percent'; value: string }`,
  `CartTotals = { lines: { id; gross; lineDiscount; orderDiscount; net; service; tax; total }[]; subtotal; lineDiscount; orderDiscount; service; tax; total }` (semua string rupiah bulat). Melempar `InvalidAmountError` untuk total negatif.

- [ ] Tes: `20000 × 3` diskon baris 10% → net 54000; diskon transaksi 1 rupiah pada tiga baris 10000 → alokasi `0,0,1`; layanan 5% dan pajak 11% belum termasuk pada net 100000 → layanan 5000, pajak 11550, total 116550; pajak termasuk 11% pada 111000 → pajak 11000, total 111000; diskon melebihi subtotal → melempar.
- [ ] Jalankan `pnpm --filter @pos/business-logic test`, gagal.
- [ ] Implementasi dengan decimal.js `ROUND_HALF_UP`. Urutan: gross → diskon baris → alokasi diskon transaksi proporsional terhadap net baris (sisa ke baris terakhir) → layanan dari net (tanpa pajak bila termasuk) → pajak dihitung pada total lalu dialokasikan per baris, sisa ke baris terakhir.
- [ ] Tes lulus. Commit.

### Task 2: Kontrak event penjualan

**Files:**
- Create: `packages/contracts/src/sales.ts`, `packages/contracts/src/sales.test.ts`
- Modify: `packages/contracts/src/index.ts`

**Interfaces:**
- Produces: `shiftOpened = {shift, register, openedAt, businessDate, openingCash}`, `cashMoved = {id, shift, direction:'in'|'out', amount, reason}`, `saleCompleted = {id, shift, receipt, cashier, lines:[{id, variant, unit, factor, quantity, price, discount}], discount, serviceRate, taxRate, taxIncluded, totals: CartTotals, payment:{tendered, change}}`, `shiftClosed = {shift, counted: Record<denomination,string>, countedTotal, expected}`; `syncEvent` (union berdiskriminasi `type`: `shift.opened`, `cash.moved`, `sales.order.completed`, `shift.closed`) dengan `eventId, deviceSeq, occurredAt, businessDate, dependsOn, payloadHash, payload`; `pushRequest = {deviceId, schemaVersion: 1, deviceTime, events (maks 100)}`; `pushResult = {events:[{eventId, status:'accepted'|'duplicate'|'conflict'|'rejected'|'retry', message?}]}`; `salesState = {shift: null|{id, businessDate, openingCash}, lastReceipt: number, settings:{serviceRate, taxRate, taxIncluded, maxDiscount, outletCode, registerCode}}`; `denominations` = `['100000','50000','20000','10000','5000','2000','1000','500','200','100']`.

- [ ] Tes parse contoh valid dan tolak `type` tak dikenal, lebih dari 100 event, dan `receipt` yang tidak cocok pola.
- [ ] Implementasi, tes lulus, commit.

### Task 3: Migrasi data penjualan

**Files:**
- Create: `packages/backend/sales/src/migrations/20261218100013-sales.ts`, `packages/backend/accounting/src/migrations/20261218100014-sales-accounts.ts`, `packages/backend/sync/src/migrations/20261218100015-sync-push.ts`
- Modify: `packages/backend/{sales,accounting,sync}/src/index.ts`, `apps/worker/src/migrate.ts`, `packages/backend/accounting/src/infrastructure/setup.ts`

**Interfaces:**
- Produces tabel: `core.outlets` tambah `code`, `core.registers` tambah `code`; `sales.settings(tenant_id, outlet_id, service_rate, tax_rate, tax_included, max_discount)`; `sales.shifts(id, register_id, outlet_id, business_date, opened_by, opened_at, opening_cash, closed_by, closed_at, counted jsonb, counted_total, expected, status)` dengan unique satu `open` per register; `sales.orders(id, shift_id, receipt unique per tenant, cashier, business_date, occurred_at, subtotal, line_discount, order_discount, service, tax, total, flags text[], payload jsonb)`; `sales.order_items(order_id, id, variant_id, unit_id, factor, quantity, price, discount jsonb, net, service, tax, total)`; `payment.payments(id, order_id, method 'cash', amount, tendered, change)`; `cash_management.drawer_movements(id, shift_id, kind 'opening'|'sale'|'in'|'out', amount, reason, source)`; `accounting.event_journals(tenant_id, source, line, debit, credit, amount, business_date)` PK `(tenant_id, source, line)`; `sync.idempotency_keys(tenant_id, event_id, device_id, type, payload_hash, status, result jsonb)`. Akun 2102 dan 4102 ditambahkan ke templat dan ke tenant lama. Semua tabel memakai `enable_tenant_rls`; `orders`, `order_items`, `payments`, `drawer_movements`, `event_journals` menolak UPDATE/DELETE untuk `pos_app` kecuali `sales.shifts`.

- [ ] Jalankan migrate, rollback, migrate ulang di PostgreSQL terisolasi. Berhasil tiga kali.
- [ ] Commit.

### Task 4: Pemrosesan event di modul bisnis

**Files:**
- Create: `packages/backend/sales/src/infrastructure/events.ts`, `packages/backend/sales/src/infrastructure/state.ts`, `packages/backend/accounting/src/infrastructure/events.ts`
- Modify: `packages/backend/inventory/src/domain/stock.ts`, `packages/backend/inventory/src/infrastructure/mutate.ts`, `packages/contracts/src/inventory.ts`, `packages/backend/accounting/src/infrastructure/stock.ts`, `index.ts` tiap modul

**Interfaces:**
- Consumes: `calculateCart` (Task 1), skema Task 2, `applyStock`.
- Produces: `openShift(db, ctx, e)`, `moveCash(db, ctx, e)`, `completeSale(db, ctx, e, hooks)`, `closeShift(db, ctx, e)` dengan `ctx = { tid, oid, did, register, mid, permissions }` dan `hooks = { stock(actions): Promise<void>, journal(source, lines): Promise<void> }`; `salesState(db, ctx): SalesState`; `postEventJournal(db, source, businessDate, lines:{debit, credit, amount}[])`. Aksi stok baru `sale` (`location:'store'`, `quantity` satuan dasar, `reason` = nomor struk) yang mengabaikan pemeriksaan tersedia dan mengembalikan `short:boolean`; jurnal stok `sale` memakai Dr 5101 Cr 1104.

- [ ] Uji unit domain: aksi `sale` melebihi tersedia → `short=true`, saldo minus, nilai memakai rata-rata.
- [ ] Implementasi. `completeSale` menghitung ulang total; beda aritmetika melempar `DomainError('SALES_TOTAL_MISMATCH')`. Harga beda dari `quote` pada tanggal bisnis atau diskon di atas `max_discount` menambah `price_review`. Stok kurang menambah `stock_short`. Jurnal penjualan Dr 1101 total, Cr 4101 net−service, Cr 4102 service, Cr 2102 tax.
- [ ] Tes lulus, commit.

### Task 5: Endpoint push dan state kasir

**Files:**
- Create: `apps/api/src/accounts/sales.ts`, `apps/api/test/sales.mjs`
- Modify: `apps/api/src/accounts/terminals.ts` (ekspor `withCashier` sebagai helper), `apps/api/src/accounts/accounts.module.ts`, `apps/api/test/accounts.mjs`

**Interfaces:**
- Produces: `POST /v1/sync/push` (token kasir + `X-Device-Id`) → `pushResult`; `GET /v1/identity/cashier/sales` → `salesState`; `GET /v1/sales/:outlet?date=` (dashboard) → daftar shift dan penjualan dengan total; `POST /v1/sales/settings` (pemilik/Admin `products.update`) menyimpan `sales.settings` serta kode outlet dan terminal.
- Per event: cek `sync.idempotency_keys`; sama → `duplicate`; hash beda → `conflict`; dependensi belum ada → `retry`; error domain → `rejected` dengan pesan; sukses → `accepted`. Tiap event dalam savepoint/transaksi sendiri.

- [ ] Uji API: buka shift, kas masuk 50000, jual 1 dus isi 12 dan 9 pcs dengan diskon, tutup shift; push diulang 3× → hasil `duplicate`, 1 order, 12+9 unit terpotong, jurnal seimbang; hash beda → `conflict`; penjualan sebelum shift → `retry`; kasir tanpa `sales.create` → `rejected`; kas seharusnya = awal + tunai − kembalian + masuk − keluar.
- [ ] Implementasi, uji lulus, commit.

### Task 6: Dashboard penjualan dan pengaturan

**Files:**
- Create: `apps/web/src/sales/screen.tsx`, `apps/web/src/sales/sales.css`
- Modify: `apps/web/src/account.tsx`

- [ ] Tombol **Penjualan** untuk pemilik/Admin: pilih outlet dan tanggal, tampilkan shift (kas awal, seharusnya, fisik, selisih) dan penjualan (nomor struk, kasir, total, tanda). Form pengaturan pajak, layanan, termasuk pajak, diskon maksimum, kode outlet dan terminal.
- [ ] `pnpm turbo run lint typecheck build --filter=@pos/web` lulus. Commit.

### Task 7: Basis data lokal dan pengiriman

**Files:**
- Modify: `apps/mobile/modules/terminal/android/src/main/java/id/posumkm/terminal/TerminalModule.kt`, `apps/mobile/src/terminal.ts`, `apps/mobile/app.json`
- Create: `apps/mobile/src/sales/db.ts`, `apps/mobile/src/sales/outbox.ts`, `apps/mobile/src/sales/outbox.test.ts`, `apps/mobile/src/sales/uuid.ts`

**Interfaces:**
- Produces: native `databaseKey(): Promise<string>` (32 byte acak, disimpan terenkripsi seperti `save`); `openSalesDb(tid): Promise<SalesDb>` dengan `PRAGMA key` dan migrasi lokal; `record(db, event)` menyimpan baris bisnis + outbox dalam satu transaksi; `nextReceipt(db, state)`; `push(db, send)` mengirim `pending`/`retry` urut `deviceSeq`, menandai hasil; `uuidv7()`; `canonicalHash(payload)`.
- `app.json`: plugin `["expo-sqlite", {"useSQLCipher": true}]`.

- [ ] Tes unit `outbox.test.ts` dengan adaptor db palsu: urutan, penandaan per status, `retry` tetap tertunda, `uuidv7` berurutan, hash kanonik stabil terhadap urutan key.
- [ ] Implementasi, tes lulus, commit.

### Task 8: Layar kasir

**Files:**
- Create: `apps/mobile/src/sales/ShiftScreen.tsx`, `apps/mobile/src/sales/CartScreen.tsx`, `apps/mobile/src/sales/cart.ts`, `apps/mobile/src/sales/cart.test.ts`
- Modify: `apps/mobile/src/app/index.tsx`, `apps/mobile/src/PriceLookup.tsx`

**Interfaces:**
- Consumes: Task 1, 2, 7, `PriceLookup` dengan `onAdd(offer)`.
- Produces: reducer `cartReducer(state, action)` untuk tambah, ubah jumlah (memicu re-quote), diskon, hapus.

- [ ] Tes reducer: tambah offer sama menambah jumlah; ubah jumlah ke ambang grosir mengganti harga dari quote; diskon baris di atas `maxDiscount` ditolak di perangkat.
- [ ] Alur: tanpa shift → form kas awal. Dengan shift → cari/pindai, keranjang, total, bayar tunai (tombol uang pas dan pecahan), simpan lokal, push, tampilkan struk. Tab shift: kas masuk/keluar, tutup shift dengan pecahan lalu ringkasan. Indikator tertunda/gagal dan tombol kirim.
- [ ] `pnpm turbo run lint typecheck test build --filter=@pos/mobile` lulus. Commit.

### Task 9: Dokumen dan PR

**Files:** `docs/database/07-sales.md`, `docs/database/09-payments.md`, `docs/database/10-accounting.md`, `docs/technical/10-offline-sync.md`, `docs/technical/12-mobile.md`, `docs/roadmap.md`, `README.md`, `AGENTS.md` modul sales, payment, cash-management, sync, accounting, inventory.

- [ ] Tambah bagian "Implementasi awal" dan riwayat versi. Jalankan `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`, `pnpm format:check` dan uji API terisolasi. Buka PR.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Susun rencana PR A penjualan inti. |
