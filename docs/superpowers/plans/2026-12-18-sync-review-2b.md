# Status perangkat, tinjau dan stok minus PR 2B — rencana implementasi

Draft v0.1 · 18 Desember 2026

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Status perangkat di dashboard, bukti konflik, antrean tinjau penjualan bertanda dan kebijakan stok minus per outlet.

**Spec:** [rancangan PR 2B](../specs/2026-12-18-sync-review-design.md)

## Global Constraints

- Tanda pesanan tidak diubah; peninjauan disimpan terpisah. Dokumen mengikuti aturan versi `AGENTS.md`.

## Review Focus

- Konflik yang sama dikirim ulang: satu bukti, bukan banyak.
- Status dari perangkat yang dicabut: ditolak.
- Kebijakan diubah saat perangkat offline: perangkat memakai kebijakan terakhir yang tersimpan.
- Menandai tinjau dua kali: idempoten.

---

### Task 1: Kontrak dan migrasi

Kontrak `deviceStatus`, `reviewQueue`, `stockPolicy`, `approvalActions` tambah `stock`, payload penjualan `stockApproval?`. Migrasi `sync.device_status`, `sync.conflicts`, `sales.reviews`, `sales.settings.stock_policy`, aksi persetujuan `stock`.

- [ ] Tes kontrak; migrasi naik, turun, naik.

### Task 2: API

`POST /v1/sync/status`, `GET /v1/sales/:outlet/devices`, `GET /v1/sales/:outlet/review`, `POST /v1/sales/reviews`, konflik disimpan di push, `stock_policy` di pengaturan dan state kasir, persetujuan stok diverifikasi saat penjualan.

- [ ] Uji API seperti di rancangan.

### Task 3: Perangkat dan dashboard

`stockDecision(policy, short) → 'block' | 'allow' | 'approve'` (+test); pengiriman status tiap sinkron; alur persetujuan stok; dashboard Perangkat dan Tinjau, pengaturan kebijakan.

- [ ] `pnpm turbo run lint typecheck test build` lulus.

### Task 4: Dokumen, review, PR

- [ ] Domain 05/07, TDD 10/12, roadmap, README, AGENTS. Review akhir independen.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Susun rencana PR 2B. |
