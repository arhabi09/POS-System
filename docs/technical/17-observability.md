# TDD 17 — Observabilitas

Aktif v1.2 · 29 Desember 2026

Keputusan di dokumen ini sudah disepakati. Request context dan ID korelasi mengacu ke [TDD 02](02-backend-architecture.md#request-context). Pemantauan perangkat untuk Owner mengacu ke [domain 11](../database/11-audit-sync.md#riwayat-aktivitas-dan-pemantauan). Dokumen ini membahas observabilitas teknis untuk tim pengembang.

## Komponen

| Kebutuhan | Pilihan |
|---|---|
| Instrumentasi | OpenTelemetry SDK untuk trace dan metrik di API dan worker |
| Log | Log JSON terstruktur dengan pino melalui nestjs-pino |
| Penyimpanan dan dashboard | Grafana Cloud untuk log, metrik dan trace setelah tahap development |
| Error tracking | Sentry untuk API, worker, web dan mobile setelah tahap development |

Selama tahap development, log dan trace dilihat secara lokal sesuai [TDD 19](19-infrastructure.md#tahap-development). Instrumentasi memakai standar OpenTelemetry agar penyedia penyimpanan dapat diganti tanpa mengubah kode aplikasi.

Sebelum layanan terkelola dipasang, [konsol platform](23-platform-console.md) menampilkan kondisi layanan, server, error 5xx dan job gagal dari database sendiri.

## Log

- Setiap baris log memuat `requestId`, `correlationId`, `tenantId`, `membershipId`, `deviceId` jika ada, modul dan level.
- Logger menghapus otomatis field kata sandi, PIN, token, OTP, kode MFA, private key dan nomor rekening sesuai [TDD 06](06-authentication.md#data-yang-tidak-boleh-dicatat).
- Body request dan respons tidak dicatat secara default.
- Level `debug` tidak aktif di production.

## Trace

- Trace mencakup request HTTP, query database, panggilan Redis, job dan pemanggilan layanan eksternal.
- `correlationId` diteruskan dari klien ke API, outbox, job dan consumer agar satu penjualan dapat ditelusuri dari kasir sampai notifikasi.
- Sampling 10% untuk request biasa dan 100% untuk request yang error atau lambat.

## Metrik dan SLO

| Indikator | Target awal |
|---|---|
| Ketersediaan API | 99,5% per bulan |
| Latensi p95 endpoint transaksi dan sinkronisasi | Di bawah 500 ms |
| Latensi p95 endpoint laporan | Di bawah 3 detik |
| Lag relay outbox | Di bawah 1 menit pada kondisi normal |
| Petunjuk SSE setelah commit | Di bawah 5 detik |
| Tingkat error 5xx | Di bawah 0,5% |

Metrik bisnis teknis meliputi jumlah event sinkronisasi per status, konflik baru, job `dead`, koneksi SSE aktif dan perangkat yang belum sinkron lebih dari 24 jam.

## Peringatan

| Kondisi | Tingkat |
|---|---|
| API tidak tersedia atau 5xx di atas 5% selama 5 menit | Kritis |
| Lag outbox di atas 5 menit | Tinggi |
| Job `dead` baru | Sedang |
| Kegagalan cadangan harian | Tinggi |
| Lonjakan login gagal untuk satu tenant | Sedang |

Peringatan kritis dikirim ke kanal on-call. Peringatan lain dikirim ke kanal tim. Setiap peringatan memiliki runbook.

## Telemetri klien

- Dashboard dan CMS mengirim kategori error JavaScript, React dan promise. Kasir mengirim jenis error JavaScript dan menunda laporan fatal sampai dibuka kembali. Pada Android 11 ke atas, riwayat keluar proses dapat melaporkan crash atau ANR.
- `POST /v1/telemetry` hanya menerima sumber dan jenis dari daftar tetap. Tolak kolom tambahan. Jangan kirim URL, stack, pesan, isi formulir atau identitas. Pengirim tidak diautentikasi sehingga laporan dapat keliru atau berulang. Penerimaan bisa dimatikan di Pengaturan platform.
- Lihat [retensi dan kelengkapan](23-platform-console.md#retensi-dan-kelengkapan). Integrasi Sentry masih rencana.
- Aplikasi kasir mengirim status perangkat melalui `POST /v1/sync/status` sesuai [TDD 10](10-offline-sync.md#endpoint).
- Data pribadi pelanggan tidak dikirim ke layanan telemetri.

## Verifikasi saat implementasi

- Satu penjualan dapat ditelusuri dari kasir sampai notifikasi dengan satu `correlationId`.
- Uji log memastikan PIN dan token tidak muncul di output.
- Peringatan uji untuk setiap aturan kritis sampai ke kanal on-call.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan OpenTelemetry, log terstruktur, trace, SLO, peringatan dan telemetri klien. |
| 1.0 | 17 Desember 2026 | Setujui dokumen dan tunda layanan observabilitas terkelola sampai setelah tahap development. |
| 1.1 | 24 Desember 2026 | Catat konsol platform sebagai pemantauan awal. |
| 1.2 | 29 Desember 2026 | Jelaskan laporan kategori klien, retensi dan keterbatasan pencatatan. |
