# Jualan offline PR 2A — rencana implementasi

Draft v0.1 · 18 Desember 2026

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kasir menjual tunai tanpa internet hingga 24 jam dengan katalog, harga dan stok lokal, lalu mengirim otomatis.

**Architecture:** Snapshot berversi dari API, disimpan di SQLCipher; `quote` dan pencarian di `@pos/business-logic`; outbox dikirim berkala.

**Spec:** [rancangan jualan offline](../specs/2026-12-18-offline-sales-design.md)

## Global Constraints

- Harga modal tidak pernah dikirim ke perangkat. Batas offline 24 jam dari paket PIN.
- Dokumen mengikuti aturan versi `AGENTS.md`.

## Review Focus

- Snapshot kosong (outlet tanpa produk) dan perangkat yang belum pernah sinkron: kasir offline mendapat pesan jelas.
- Penjualan offline dikirim oleh kasir lain: atribusi kasir asli.
- Stok lokal: dua penjualan offline berturut-turut mengurangi sisa.
- `validUntil` lewat di tengah keranjang: pembayaran ditolak, keranjang tetap.
- Versi snapshot tidak berubah: tidak menimpa data lokal.

---

### Task 1: `quote` dan pencarian bersama

**Files:** `packages/business-logic/src/pricing.ts` (+test), `packages/backend/pricing/src/prices.ts` (memakai ulang), `packages/business-logic/src/index.ts`.

**Produces:** `quote(pack, {quantity, outlet, group}, date) → {price, min, total, baseQuantity}`; `searchItems(items: SnapshotItem[], query, quantity, outlet, date) → Offer[]`.

- [ ] Tes: grosir di ambang dan kembali normal, aturan outlet mengalahkan umum, aturan di luar tanggal diabaikan, barcode persis didahulukan, batas 50 hasil.

### Task 2: Snapshot dan atribusi kasir

**Files:** `packages/contracts/src/sales.ts`, `packages/backend/sales/src/infrastructure/snapshot.ts`, `events.ts`, `apps/api/src/accounts/sales.ts`, `apps/api/test/offline.mjs`.

**Produces:** `snapshotSchema = {version, unchanged?, items, stock:{variant, available}[], settings, serverTime}`.

- [ ] Uji API: snapshot berisi produk uji tanpa harga modal, versi sama → `unchanged`, penjualan dengan `payload.cashier` kasir lain di outlet tercatat atas namanya, `payload.cashier` acak → rejected.

### Task 3: Penyimpanan dan pemakaian lokal

**Files:** `apps/mobile/src/sales/db.ts` (migrasi 3), `apps/mobile/src/sales/offline.ts` (+test), `PriceLookup.tsx`, `SalesHome.tsx`, `apps/mobile/src/app/index.tsx`.

- [ ] Tes unit `offline.ts`: sisa stok = snapshot − penjualan lokal tertunda; `canSell(validUntil, now)`.
- [ ] Kasir offline melihat layar jual, pencarian lokal, pembayaran tunai, indikator offline dan waktu sinkron; fitur online dinonaktifkan; outbox dikirim tiap 60 detik dan saat aplikasi aktif. `pnpm turbo run lint typecheck test build --filter=@pos/mobile` lulus.

### Task 4: Dokumen, review dan PR

- [ ] TDD 10/12, domain 07, roadmap, README, AGENTS sales. Semua pemeriksaan dan uji API. Review akhir independen.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Susun rencana PR 2A. |
