# TDD 15 — Pekerjaan latar belakang

Aktif v1.1 · 22 Desember 2026

Keputusan di dokumen ini sudah disepakati. Worker sebagai proses NestJS terpisah dan PostgreSQL sebagai penyimpanan job mengacu ke [TDD 01](01-monorepo.md#batas-aplikasi). Pengiriman event ke consumer mengacu ke [TDD 09](09-events.md#relay).

## Pustaka

Sistem job memakai pg-boss di atas PostgreSQL. Job tersimpan di schema `jobs` dan tidak hilang saat Redis dikosongkan atau worker dimulai ulang. pg-boss menyediakan retry, backoff, jadwal cron, singleton key, dead letter dan `SKIP LOCKED`.

## Jenis job

| Antrean | Contoh | Konkurensi awal |
|---|---|---|
| `events.<consumer>` | Consumer integration event | 10 per consumer |
| `reports.scheduled` | Laporan terjadwal | 4 |
| `reports.export` | Ekspor PDF, XLSX dan CSV | 4 |
| `notifications` | Email, WhatsApp dan push | 20 |
| `imports` | Impor produk dan saldo awal | 2 |
| `files` | Pemrosesan gambar dan pemeriksaan berkas | 4 |
| `inventory.recalculate` | Hitung ulang HPP | 2 |
| `sync.snapshot` | Snapshot bootstrap perangkat | 2 |
| `billing.daily` | Pengingat dan perpanjangan paket per usaha | 1 |
| `maintenance` | Partisi, retensi dan pembersihan | 1 |

## Aturan job

- Payload berisi `tenantId`, ID objek dan `correlationId`. Payload tidak memuat data sensitif atau data besar.
- Handler menetapkan tenant context dan membuka transaksi baru sesuai [TDD 04](04-multi-tenancy.md#operasi-lintas-tenant).
- Handler wajib idempotent. Job yang diulang tidak boleh menggandakan efek.
- Job yang harus tunggal per objek memakai singleton key, misalnya `recalc:{tenant}:{variant}:{warehouse}`.
- Job yang berjalan lebih dari 30 detik menyimpan checkpoint dan membagi pekerjaan per chunk sesuai [TDD 08](08-transactions.md#operasi-panjang).

## Jadwal

| Job | Jadwal |
|---|---|
| Laporan terjadwal tenant | Cron per tenant dalam zona waktu outlet |
| Pembuatan partisi | Harian, membuat partisi 3 bulan ke depan |
| Retensi outbox, ekspor dan berkas sementara | Harian di luar jam sibuk |
| Pemeriksaan langganan dan kuota | Worker menjadwalkan per tenant saat mulai dan tiap jam. Pengingat H-7, H-3 dan H-1 unik per periode dan hari. |
| Penyusutan aset tetap dan jurnal berulang | Sesuai jadwal domain 10 |

Jadwal per tenant disimpan di tabel modul pemiliknya. Scheduler membaca tabel tersebut dan membuat job dengan kunci jadwal dan tanggal agar eksekusi ulang aman.

## Retry dan kegagalan

- Retry default 5 kali dengan backoff eksponensial. Consumer event mengikuti jadwal retry TDD 09.
- Job yang gagal permanen masuk dead letter, memicu peringatan dan dapat dijalankan ulang dari konsol teknis.
- Error validasi atau error domain tidak diulang. Job langsung ditandai gagal dengan alasan.

## Operasi worker

- Worker berhenti dengan graceful shutdown. Worker berhenti mengambil job baru, menunggu job berjalan selesai sampai 30 detik, lalu mengembalikan job yang belum selesai ke antrean.
- Worker dapat dijalankan lebih dari satu instance. Pembagian job memakai `SKIP LOCKED`.
- Metrik per antrean meliputi job menunggu, berjalan, gagal, umur job tertua dan durasi.

## Verifikasi saat implementasi

- Worker yang dimatikan saat job berjalan tidak menghilangkan job.
- Dua worker tidak menjalankan job singleton yang sama bersamaan.
- Laporan terjadwal pukul 07.00 WIB tidak terkirim dua kali setelah worker dimulai ulang.
- Job tanpa `tenantId` ditolak saat dibuat.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan pg-boss, daftar antrean, aturan job, jadwal, retry dan operasi worker. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
| 1.1 | 22 Desember 2026 | Catat penjadwalan pengingat dan pembaruan langganan. |
