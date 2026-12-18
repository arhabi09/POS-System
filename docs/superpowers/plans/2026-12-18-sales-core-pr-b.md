# Penjualan kasir inti PR B — rencana implementasi

Draft v0.1 · 18 Desember 2026

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Persetujuan supervisor, void, refund tunai, ubah harga, parkir keranjang, serah terima, tutup paksa, struk bagikan dan permintaan Gudang dari keranjang.

**Architecture:** Persetujuan dan refund adalah endpoint online kasir. Void, serah terima dan baris harga berizin lewat event sinkronisasi PR A. Logika modul ada di `@pos/backend-sales` dengan hook, API merangkai modul lain.

**Tech Stack:** sama dengan PR A; `Share` React Native untuk struk.

**Spec:** [rancangan PR B](../specs/2026-12-18-sales-core-pr-b-design.md)

## Global Constraints

- Persetujuan sekali pakai, berlaku 10 menit, penyetuju bukan pengaju kecuali pemilik.
- Refund wajib online, tunai saja, kumulatif ≤ terjual, HPP asli per unit.
- Nominal rupiah bulat, setengah ke atas. Dokumen mengikuti aturan versi `AGENTS.md`.

## Review Focus

- Persetujuan dipakai dua kali (Task 2).
- Refund dua kali secara bersamaan melebihi sisa (Task 3, kunci baris pesanan).
- Refund saat terminal tidak punya shift terbuka (Task 3, ditolak).
- Harga berizin dengan persetujuan untuk varian lain (Task 4, ditolak/ditandai).
- Keranjang parkir setelah restart masih ada (Task 6, uji unit penyimpanan).

---

### Task 1: Kontrak dan migrasi

**Files:** `packages/contracts/src/sales.ts` (+test), `packages/backend/sales/src/migrations/20261218100019-sales-b.ts`, `packages/backend/cash-management/src/migrations/20261218100020-drawer-refund.ts`, `packages/backend/authorization/src/permissions.ts`, `apps/worker/src/migrate.ts`.

**Produces:** `approveRequest = {code, pin, action:'void'|'refund'|'price'|'handover', reference: uuid, amount: rupiah}` → `{approval: uuid}`; `refundRequest = {order, lines:[{item, quantity, condition:'resellable'|'damaged'}], reason, approval}` → `{refund: uuid, amount}`; `saleLine.override?: {price, approval}`; events `sales.cart.voided {id, shift, lines, total, reason, approval}` dan `shift.handover {shift, to: membership code, counted, countedTotal, expected, approval?}`; `salesSettings.tolerance`. Tabel `sales.approvals`, `sales.voids`, `sales.refunds`, `sales.refund_items`, `sales.handovers`, kolom `sales.settings.tolerance`, `sales.shifts.cashier`, `sales.shifts.forced_reason`; laci `kind` tambah `refund`. Izin `sales.price.approve` ditambahkan ke daftar kode.

- [ ] Tes kontrak: event void dan handover valid, override tanpa approval ditolak. Migrasi naik, turun, naik.

### Task 2: Persetujuan

**Files:** `packages/backend/sales/src/infrastructure/approvals.ts`, `apps/api/src/accounts/sales.ts`, `apps/api/test/sales-b.mjs`.

**Produces:** `useApproval(db, id, action, reference): Promise<{approver}>` (lempar `SALES_APPROVAL_INVALID` bila tidak ada, kedaluwarsa, sudah dipakai, tindakan/referensi beda). Endpoint memeriksa PIN (gunakan ulang logika `devices/:id/token`, diekstrak menjadi `checkPin(db, code, oid)`), izin penyetuju dan bukan pengaju.

- [ ] Uji API: PIN salah 401, kasir sendiri tanpa izin 403, valid → id; dipakai dua kali → ditolak.

### Task 3: Refund dan void

**Files:** `packages/backend/sales/src/infrastructure/refunds.ts`, `events.ts`, `packages/backend/inventory/src/domain/stock.ts`, `mutate.ts`, API.

**Produces:** `refundSale(db, ctx, input, hooks)`; aksi internal inventori `return` (`condition`, `cost` per unit asli) yang menambah fisik atau rusak; `voidCart(db, ctx, e)`.

- [ ] Uji API: jual 3, refund 1 layak + 1 rusak, refund 2 lagi ditolak, sisa 1 diterima; stok fisik dan rusak, nilai dengan HPP asli, jurnal balik, laci berkurang; refund tanpa shift terbuka ditolak; void tercatat tanpa mutasi.

### Task 4: Harga berizin, serah terima, tutup paksa

**Files:** `events.ts`, `state.ts`, API, `apps/web/src/sales/screen.tsx`.

- [ ] Uji API: baris override dengan persetujuan → tanpa `price_review`; persetujuan untuk pesanan lain → `price_review`. Serah terima selisih di atas toleransi tanpa persetujuan → rejected, dengan persetujuan → accepted dan shift berganti kasir. Tutup paksa pemilik → shift closed dengan alasan. Dashboard: tutup paksa, toleransi, laporan shift siap cetak.

### Task 5: Struk dan parkir di perangkat

**Files:** `apps/mobile/src/sales/receipt.ts` (+test), `apps/mobile/src/sales/parking.ts` (+test), `db.ts` migrasi lokal 2.

**Produces:** `formatReceipt(r): string`; `nextQueue(existing: number[]): number`; tabel lokal `parked_carts`.

- [ ] Tes unit format struk (baris, diskon, pajak, kembalian) dan nomor antrean.

### Task 6: Layar kasir PR B

**Files:** `apps/mobile/src/sales/SalesHome.tsx`, `apps/mobile/src/sales/Approval.tsx`, `apps/mobile/src/sales/Refund.tsx`.

- [ ] Parkir/pulihkan, void dengan persetujuan, ubah harga dengan persetujuan, bagikan struk dan daftar struk shift, refund dengan pencarian nomor struk, serah terima, minta Gudang untuk kekurangan baris. `pnpm turbo run lint typecheck test build --filter=@pos/mobile` lulus.

### Task 7: Dokumen, review dan PR

- [ ] Domain 07/09/10/05, TDD 12, roadmap (item insidental dan promo pindah ke modul 3), README, AGENTS. Semua pemeriksaan dan uji API terisolasi. Review akhir independen.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Susun rencana PR B penjualan inti. |
