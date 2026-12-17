# TDD 22 — Alur pengembangan

Aktif v1.0 · 17 Desember 2026

Keputusan di dokumen ini sudah disepakati. Pipeline dan rilis mengacu ke [TDD 20](20-ci-cd.md). Aturan dokumen mengacu ke [pedoman proyek](../../AGENTS.md).

## Branch

- Trunk-based development dengan `main` sebagai satu-satunya branch jangka panjang.
- Branch kerja berumur pendek dengan prefix `feat/`, `fix/`, `docs/`, `chore/` atau `refactor/`.
- Fitur besar dipecah menjadi beberapa PR kecil. Fitur yang belum siap disembunyikan dengan feature flag per tenant.
- `main` dilindungi. Push langsung dan force push dilarang.

## Commit dan PR

- Pesan commit mengikuti Conventional Commits, misalnya `feat(sales): add refund approval token`.
- PR memakai template berisi ringkasan, ID kebutuhan PRD atau TDD, cara uji dan dampak migrasi.
- Merge memakai squash merge setelah semua pemeriksaan lulus dan minimal satu persetujuan.
- CODEOWNERS menetapkan pemilik migrasi, RLS, autentikasi, otorisasi, akuntansi dan infrastruktur.

## Definition of Done

- Kriteria penerimaan terkait di PRD terpenuhi dan diuji.
- Uji sesuai [TDD 18](18-testing.md) ditambahkan atau diperbarui.
- Kontrak API, katalog event dan izin diperbarui jika berubah.
- Dokumen terkait dan `AGENTS.md` modul diperbarui sesuai aturan versi.
- Fitur berjalan di staging.

## Dokumen dan kode

Perubahan keputusan teknis diperbarui di TDD terkait dalam PR yang sama dengan kode. Keputusan baru yang belum tercakup TDD dibahas dulu lalu dicatat sebelum implementasi.

## Penyiapan lokal

```bash
pnpm install
pnpm infra:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

README root memuat prasyarat versi Node.js, pnpm dan Docker. Penyiapan dari clone bersih harus selesai tanpa langkah manual lain.

## Bekerja dengan AI agent

- Agent membaca `AGENTS.md` root dan `AGENTS.md` modul yang sedang dikerjakan sebelum mengubah kode.
- Agent menjalankan lint, typecheck dan uji paket terdampak sebelum menyatakan pekerjaan selesai.
- Perubahan dari agent melewati review dan pipeline yang sama dengan perubahan manusia.
- Agent tidak mengubah migrasi yang sudah dirilis, kebijakan RLS atau konfigurasi keamanan tanpa permintaan eksplisit.

## Ritme rilis

- Staging diperbarui setiap merge ke `main`.
- Production dirilis mingguan selama pilot, ditambah hotfix bila diperlukan.
- Aplikasi kasir dirilis maksimal dua minggu sekali kecuali perbaikan kritis, agar perangkat pelanggan tidak terlalu sering diperbarui.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan alur branch, commit, PR, Definition of Done, penyiapan lokal, aturan AI agent dan ritme rilis. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
