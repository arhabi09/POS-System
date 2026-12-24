# Indeks Technical Design Document — POS UMKM

Aktif v1.1 · 24 Desember 2026

Setiap TDD memiliki versi sendiri. Gunakan [PRD](../prd.md) untuk kebutuhan produk, [12 domain data](../database/README.md) untuk aturan bisnis, [arsitektur](../architecture.md) untuk batas dependensi dan [stack](../tech-stack.md) untuk pilihan teknologi. Kolom status menunjukkan apakah keputusan sudah disepakati atau masih berupa usulan.

| TDD | Topik | Hasil yang diharapkan | Status |
|---|---|---|---|
| 01 | [Struktur monorepo](01-monorepo.md) | Aplikasi, paket, dependensi dan perintah | Disepakati |
| 02 | [Arsitektur backend](02-backend-architecture.md) | Pemilik data, kontrak modul dan alur lintas modul | Disepakati |
| 03 | [Database](03-database.md) | Skema fisik, migrasi dan indeks | Disepakati |
| 04 | [Multi-tenancy](04-multi-tenancy.md) | Isolasi tenant dan RLS | Disepakati |
| 05 | [REST API](05-rest-api.md) | Kontrak, pagination dan error | Disepakati |
| 06 | [Autentikasi](06-authentication.md) | Kredensial, sesi dan perangkat | Disepakati |
| 07 | [Otorisasi](07-authorization.md) | Peran, izin dan cakupan outlet | Disepakati |
| 08 | [Transaksi](08-transactions.md) | Unit of Work, konkurensi dan idempotensi | Disepakati |
| 09 | [Event](09-events.md) | Event domain, outbox server dan realtime dashboard | Disepakati |
| 10 | [Sinkronisasi offline](10-offline-sync.md) | Protokol dan pemulihan konflik | Disepakati |
| 11 | [Web](11-web.md) | Routing dan state | Disepakati |
| 12 | [Mobile](12-mobile.md) | Expo, SQLite dan perangkat | Disepakati |
| 13 | [Sistem desain](13-design-system.md) | Token dan komponen | Disepakati |
| 14 | [Penyimpanan berkas](14-file-storage.md) | Lampiran dan hak akses | Disepakati |
| 15 | [Pekerjaan latar belakang](15-background-jobs.md) | Penjadwalan, retry dan pemulihan | Disepakati |
| 16 | [Keamanan](16-security.md) | Rahasia, enkripsi dan perlindungan data | Disepakati |
| 17 | [Observabilitas](17-observability.md) | Log, metrik dan pelacakan | Disepakati |
| 18 | [Pengujian](18-testing.md) | Unit, integrasi dan E2E | Disepakati |
| 19 | [Infrastruktur](19-infrastructure.md) | Docker, cloud dan deployment | Disepakati. Deployment ditunda. |
| 20 | [CI/CD](20-ci-cd.md) | Pipeline dan rilis | Disepakati |
| 21 | [Standar kode](21-coding-standards.md) | Penamaan, lint dan review | Disepakati |
| 22 | [Alur pengembangan](22-development-workflow.md) | Branch, commit dan kontribusi | Disepakati |
| 23 | [Konsol platform](23-platform-console.md) | Akses, data dan API pemantauan | Draft |

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan urutan 22 topik dan tautkan TDD 01. |
| 0.2 | 17 Desember 2026 | Tautkan TDD 02. |
| 0.3 | 17 Desember 2026 | Tautkan TDD 03. |
| 0.4 | 17 Desember 2026 | Tautkan TDD 04. |
| 0.5 | 17 Desember 2026 | Tautkan TDD 05. |
| 0.6 | 17 Desember 2026 | Tautkan TDD 06. |
| 0.7 | 17 Desember 2026 | Tautkan TDD 07. |
| 0.8 | 17 Desember 2026 | Tautkan TDD 08. |
| 0.9 | 17 Desember 2026 | Tautkan TDD 09 sampai 22 dan tambahkan kolom status. |
| 1.0 | 17 Desember 2026 | Setujui seluruh 22 TDD. |
| 1.1 | 24 Desember 2026 | Tautkan TDD 23. |
