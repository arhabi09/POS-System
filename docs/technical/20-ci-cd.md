# TDD 20 — CI/CD dan rilis

Aktif v1.0 · 17 Desember 2026

Keputusan di dokumen ini sudah disepakati. CI/CD memakai GitHub Actions sesuai [stack teknologi](../tech-stack.md). Jenis uji mengacu ke [TDD 18](18-testing.md). Deployment mengacu ke [TDD 19](19-infrastructure.md#deployment-aplikasi).

## Pipeline PR

| Tahap | Isi |
|---|---|
| Persiapan | pnpm dengan cache dan `--frozen-lockfile`, Turborepo remote cache |
| Kualitas | Lint, format, typecheck dan commitlint |
| Uji | Unit, integrasi, kontrak, arsitektur dan konkurensi untuk paket yang terdampak |
| Database | Migrasi dari kosong dan dari rilis sebelumnya, pemeriksaan drift dan pemeriksaan RLS |
| Kontrak | Perbandingan OpenAPI dan katalog event dengan `main` |
| Keamanan | Pemindaian rahasia, audit dependensi dan CodeQL |
| Build | Build aplikasi yang terdampak |

Semua tahap wajib lulus sebelum merge. Turborepo menjalankan tugas hanya untuk paket yang berubah dan paket yang bergantung padanya.

## Setelah merge ke `main`

1. Build image API dan worker, pindai image, lalu simpan di registry dengan tag commit.
2. Jalankan migrasi staging.
3. Deploy API, worker dan web ke staging.
4. Jalankan E2E web dan smoke test di staging.

## Rilis production

- Rilis dibuat dari tag `vX.Y.Z` di `main`.
- Deploy production memerlukan persetujuan manual di GitHub Environments.
- Urutan: migrasi, worker, API, lalu web.
- Smoke test berjalan setelah deploy. Kegagalan memicu rollback aplikasi. Migrasi tidak di-rollback dan diperbaiki dengan migrasi maju.

## Rilis mobile

| Jenis perubahan | Jalur |
|---|---|
| Native atau dependensi native | EAS Build, lalu Google Play internal testing, closed testing, kemudian production bertahap |
| JavaScript yang kompatibel | EAS Update ke channel staging, lalu production setelah uji |

Rollout production mobile dimulai dari sebagian kecil perangkat. Server mendukung versi aplikasi saat ini dan satu versi sebelumnya sesuai [TDD 10](10-offline-sync.md#versi-skema-dan-waktu).

## Versi

- Aplikasi memakai semantic versioning dari tag rilis.
- Paket bersama memakai Changesets sesuai [TDD 01](01-monorepo.md#konfigurasi-dan-verifikasi).
- Catatan rilis dibuat dari Conventional Commits.

## Hotfix

Hotfix dibuat dari `main` dengan branch `fix/…`, melewati pipeline yang sama, lalu dirilis dengan versi patch. Tahap pipeline tidak dilewati untuk hotfix.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan pipeline PR, deploy staging, rilis production, rilis mobile, versi dan hotfix. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
