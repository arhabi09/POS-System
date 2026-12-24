# TDD 19 — Infrastruktur dan deployment

Aktif v1.2 · 24 Desember 2026

Tahap development sudah disepakati. Rencana deployment setelah development ditunda dan dibahas ulang sebelum pilot. Penyedia cloud masih menjadi pilihan terbuka di [stack teknologi](../tech-stack.md#pilihan-yang-masih-terbuka). Lingkungan local, test, staging dan production mengacu ke [TDD 01](01-monorepo.md#konfigurasi-dan-verifikasi).

## Tahap development

Keputusan: selama tahap development, seluruh sistem berjalan di mesin pengembang tanpa layanan berbayar. Layanan eksternal diganti adapter simulasi sesuai [TDD 02](02-backend-architecture.md#adapter-layanan-eksternal).

| Kebutuhan | Pengganti lokal |
|---|---|
| PostgreSQL 18 | Container `postgres:18` |
| Redis | Container `redis` |
| Object storage | Container SeaweedFS dengan API S3. MinIO tidak lagi menyediakan image publik. |
| Email | Container Mailpit untuk menangkap email |
| Observabilitas | Log pino di terminal. Container `grafana/otel-lgtm` opsional untuk melihat trace dan metrik. |
| WhatsApp, SMS dan OTP | Adapter simulasi yang menulis pesan dan kode ke log |
| Push notification | Adapter simulasi yang menulis notifikasi ke log |
| Payment gateway | `FakePaymentGateway` |
| Build Android | `npx expo run:android` atau `eas build --local` |
| Uji di HP | HP dan laptop di jaringan yang sama |

`pnpm infra:up` menjalankan semua container di atas melalui Docker Compose. Bagian setelah ini adalah rencana deployment setelah tahap development dan belum dibahas.

## Penyedia cloud

Usulan setelah tahap development: AWS region Jakarta (`ap-southeast-3`). Region Jakarta menjaga latensi rendah bagi kasir di Indonesia dan menyimpan data di dalam negeri. Ketersediaan PostgreSQL 18 di layanan terkelola perlu diverifikasi saat penyiapan.

| Komponen | Layanan |
|---|---|
| API dan worker | Container di ECS Fargate |
| PostgreSQL | Amazon RDS for PostgreSQL Multi-AZ |
| Redis | Amazon ElastiCache |
| Object storage | Amazon S3 |
| Dashboard web | S3 dan CloudFront |
| Rahasia dan kunci | AWS Secrets Manager dan AWS KMS |
| Email | Amazon SES |
| Load balancer | Application Load Balancer dengan idle timeout lebih dari interval heartbeat SSE |

WhatsApp memakai penyedia WhatsApp Business API yang dipilih terpisah.

## Topologi

```text
Internet → CloudFront (web statis)
        → ALB → API (≥2 task, autoscaling CPU dan koneksi)
                   ↘ RDS PostgreSQL Multi-AZ
                   ↘ ElastiCache Redis
                   ↘ S3
Worker (≥1 task, autoscaling berdasarkan umur job) → RDS, Redis, S3, penyedia eksternal
```

- API stateless dan dapat diskalakan horizontal. SSE memakai Redis pub/sub untuk menjangkau semua instance.
- Database dan Redis berada di subnet privat. Hanya ALB dan CloudFront yang publik.
- Koneksi database memakai connection pool di aplikasi. RDS Proxy dipakai jika jumlah koneksi mendekati batas.

## Lingkungan

| Lingkungan | Ukuran | Data |
|---|---|---|
| Local | Docker Compose: PostgreSQL 18, Redis, SeaweedFS dan Mailpit | Seed demo |
| Test | Testcontainers di CI | Fixture |
| Staging | Versi kecil dari production, satu AZ | Seed demo dan data sintetis |
| Production | Multi-AZ | Data pelanggan |

Data production tidak disalin ke staging. Uji pemulihan memakai lingkungan terisolasi sesuai [TDD 16](16-security.md#cadangan-dan-pemulihan).

## Infrastructure as Code

- Semua sumber daya cloud dikelola dengan OpenTofu di `infrastructure/deployment/`.
- State disimpan di backend terenkripsi dengan locking.
- Perubahan infrastruktur melalui PR dan ditinjau dari hasil `plan`.

## Deployment aplikasi

- Image container dibangun sekali dan dipromosikan dari staging ke production dengan digest yang sama.
- Migrasi database berjalan sebagai task terpisah sebelum versi aplikasi baru aktif, mengikuti pola expand–contract di [TDD 03](03-database.md#migrasi).
- API memakai rolling deployment dengan health check. Deployment gagal otomatis kembali ke versi sebelumnya.
- Dashboard web diunggah ke S3 dengan berkas berhash, lalu cache CloudFront untuk `index.html` diinvalidasi.

## Biaya

Lingkungan staging dimatikan di luar jam kerja jika memungkinkan. Anggaran dan peringatan biaya diaktifkan per lingkungan.

## Perlu diputuskan sebelum deployment

| Hal | Usulan | Alasan |
|---|---|---|
| Repositori GitHub masih publik dan `main` tidak dilindungi | Jadikan privat dan wajibkan CI hijau sebelum merge | Kode produk dan rincian keamanannya dapat dibaca siapa pun |
| Domain | Siapkan satu domain dengan alamat terpisah untuk dashboard, API dan `admin` | HTTPS, cookie dan konsol memerlukan alamat tetap |
| Akun Play Store | Tentukan akun pribadi atau organisasi | Syarat uji tertutup dan verifikasinya berbeda |
| Skala pilot | Tentukan jumlah toko pilot dan ada tidaknya usaha F&B | Menentukan ukuran server dan urutan pengujian |
| Pemantau dari luar | Pakai layanan yang memeriksa `/v1/health` tiap beberapa menit | Konsol ikut mati bila server mati |

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan AWS Jakarta, topologi, lingkungan, Infrastructure as Code dan alur deployment. |
| 0.2 | 17 Desember 2026 | Tetapkan tahap development lokal tanpa layanan berbayar dan tunda pilihan cloud. |
| 1.0 | 17 Desember 2026 | Setujui tahap development dan tunda rencana deployment. |
| 1.1 | 17 Desember 2026 | Ganti MinIO dengan SeaweedFS untuk object storage lokal. |
| 1.2 | 24 Desember 2026 | Catat keputusan yang diperlukan sebelum deployment. |
