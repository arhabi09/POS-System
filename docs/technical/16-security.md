# TDD 16 — Keamanan dan perlindungan data

Aktif v1.3 · 24 Desember 2026

Keputusan di dokumen ini sudah disepakati. Autentikasi mengacu ke [TDD 06](06-authentication.md), otorisasi ke [TDD 07](07-authorization.md) dan isolasi tenant ke [TDD 04](04-multi-tenancy.md). Persyaratan enkripsi, cadangan dan penghapusan data mengacu ke NFR-04 di [PRD](../prd.md).

## Standar acuan

Target verifikasi adalah OWASP ASVS level 2 untuk API dan web, serta OWASP MASVS untuk aplikasi kasir. Uji penetrasi independen dilakukan sebelum peluncuran publik.

## Enkripsi

| Area | Pendekatan |
|---|---|
| Transport | TLS 1.2 atau lebih baru dan HSTS. Tidak ada endpoint HTTP tanpa TLS. |
| Database dan storage | Enkripsi at-rest dari layanan terkelola |
| Field sangat sensitif | Envelope encryption dengan kunci dari KMS untuk rahasia TOTP, token penyedia pembayaran dan nomor rekening. Tahap awal memakai kunci dari environment, dirinci di [TDD 06](06-authentication.md#kata-sandi-dan-verifikasi-dua-langkah). |
| Perangkat kasir | SQLCipher dengan kunci di Keystore sesuai [TDD 12](12-mobile.md#data-lokal) |
| Cadangan | Terenkripsi dan disimpan terpisah dari lingkungan utama |

## Rahasia

- Rahasia disimpan di secret manager penyedia cloud dan dibaca saat startup.
- Rahasia tidak masuk repositori, image container, log atau bundel klien.
- CI menjalankan pemindaian rahasia pada setiap PR.
- Kunci penandatanganan JWT dan kunci enkripsi memiliki jadwal rotasi.

## Keamanan aplikasi

- Validasi input dengan skema Zod di semua endpoint.
- Query melalui ORM atau parameter. SQL dinamis dari input pengguna dilarang.
- Header keamanan web: CSP, `X-Content-Type-Options`, `Referrer-Policy` dan `frame-ancestors 'none'`. API memasangnya pada setiap respons bersama `Cache-Control: no-store`. HSTS dikirim di production. Build dashboard menyisipkan CSP sebagai meta. Karena `frame-ancestors` tidak berlaku di meta, server dashboard wajib mengirim header tersebut saat deploy.
- CORS hanya untuk domain dashboard yang terdaftar.
- Rate limit sesuai [TDD 05](05-rest-api.md#batas-request).
- Impor CSV dan XLSX menetralkan formula untuk mencegah formula injection.
- `ADMIN_ALLOWED_IPS` membatasi alamat yang dapat membuka konsol platform. Isi di production sesuai [TDD 23](23-platform-console.md#masuk-dan-sesi).
- API membuka berkas XLSX dengan batas 10 MB setelah diekstrak dan 200 isi. Ukuran dihitung dari data yang benar-benar terbuka, bukan dari angka di berkas.

## Rantai pasok

- Renovate memperbarui dependensi secara terjadwal.
- CI menjalankan audit dependensi, CodeQL dan pemindaian image container.
- Lockfile wajib dan instalasi CI memakai `--frozen-lockfile`.
- Image dasar container memakai versi minimal dan dipindai sebelum deploy.

## Perlindungan data pribadi

Penanganan data pribadi mengikuti UU Nomor 27 Tahun 2022 tentang Pelindungan Data Pribadi. Rincian kewajiban perlu ditinjau oleh penasihat hukum sebelum peluncuran.

- Data pelanggan yang dikumpulkan dibatasi pada kebutuhan transaksi, piutang dan loyalitas.
- Owner dapat mengekspor, memperbaiki dan menghapus atau menganonimkan profil pelanggan tanpa merusak jurnal sesuai NFR-04.
- Akses ke data pribadi dicatat sesuai [domain 11](../database/11-audit-sync.md).
- Prosedur respons insiden mencakup penilaian, penahanan, pemberitahuan kepada pihak terdampak dan lembaga berwenang dalam batas waktu yang diatur undang-undang, serta evaluasi pascainsiden.

## Retensi data

| Data | Retensi usulan |
|---|---|
| Transaksi, jurnal dan lampiran pembukuan | 10 tahun, mengikuti kewajiban penyimpanan dokumen perpajakan. Perlu konfirmasi hukum. |
| Log audit bisnis | Sama dengan transaksi terkait |
| Log keamanan | 2 tahun |
| Log teknis | 30 hari |
| Data tenant setelah langganan berakhir | Dapat diekspor Owner selama masa tenggang. Setelah itu dihapus kecuali data yang wajib disimpan. |

## Cadangan dan pemulihan

- Cadangan otomatis harian dan point-in-time recovery 7 hari untuk PostgreSQL.
- Salinan cadangan disimpan di region lain atau akun terpisah.
- Uji pemulihan ke lingkungan terisolasi dilakukan sebelum pilot dan setiap kuartal sesuai NFR-04.
- Target awal: RPO 15 menit dan RTO 4 jam.

## Verifikasi saat implementasi

- Pemindaian rahasia, audit dependensi dan CodeQL wajib lulus sebelum merge.
- Uji pemulihan cadangan menghasilkan data yang cocok dengan laporan sebelum pemulihan.
- Anonimisasi pelanggan tidak mengubah jurnal dan laporan keuangan.
- Hasil uji penetrasi tingkat tinggi dan kritis diselesaikan sebelum peluncuran.

## Operasi pilot

Di produksi API dan worker memerlukan `DATABASE_URL` dengan `sslmode=verify-full`. API juga memerlukan `REDIS_URL` dengan skema `rediss`. Sediakan CA yang dipercaya dan verifikasi TLS di ingress serta enkripsi volume PostgreSQL, Redis, bukti dan cadangan sebelum go-live. Gunakan [kontrol profil](05-rest-api.md#audit-pilot) sesuai permintaan Owner. Sinkronisasi menghapus profil terarsip dari direktori lokal. Struk historis, salinan ekspor dan cadangan mengikuti retensi terpisah.

### Cadangan dan latihan pemulihan

1. Sediakan PostgreSQL 18 client, age, akun khusus yang dapat membaca seluruh basis data termasuk tabel RLS dan direktori di penyimpanan terpisah. Atur `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSFILE`, `BACKUP_DIR` dan kunci publik `BACKUP_RECIPIENT` di berkas konfigurasi terlindungi. Simpan kunci privat di lokasi pemulihan terpisah.
2. Jalankan [backup.sh](../../infrastructure/scripts/backup.sh). Dump mengalir langsung ke age dan dipublikasikan hanya jika seluruh pipeline berhasil. Sesuaikan [contoh cron](../../infrastructure/scripts/backup.cron) dengan lokasi instalasi untuk eksekusi tiap hari pukul 02.15 waktu server. Pantau kegagalan dan umur berkas terakhir. Jadwalkan cadangan objek privat, konfigurasi dan kunci secara terpisah.
3. Di host latihan sementara yang terisolasi dengan disk terenkripsi, jalankan sebagai pengguna biasa. Atur `PG_BINDIR` ke direktori biner server 18 dan `BACKUP_IDENTITY` ke berkas kunci privat. Jalankan [restore-drill.sh](../../infrastructure/scripts/restore-drill.sh) dengan path arsip terpercaya sebagai argumen tunggal. Skrip membuat cluster sementara dengan socket privat tanpa TCP dan membersihkannya saat keluar.
4. Bandingkan hasil dengan [kontrol sumber](../../infrastructure/scripts/restore-check.sql) pada data yang sama tanpa penulisan selama pengambilan. Selisih membatalkan kelulusan. Latihan ini memeriksa isi dump logis. Untuk pemulihan layanan, siapkan kembali kepemilikan, hak akses, rahasia, objek eksternal dan konfigurasi pemulihan titik waktu.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan standar keamanan, enkripsi, pengelolaan rahasia, keamanan aplikasi, rantai pasok, perlindungan data pribadi, retensi dan cadangan. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
| 1.1 | 22 Desember 2026 | Tetapkan pemeriksaan koneksi dan prosedur cadangan pilot. |
| 1.2 | 24 Desember 2026 | Catat header API dan web, batas berkas XLSX dan penyimpanan kunci autentikator. |
| 1.3 | 24 Desember 2026 | Catat pembatasan alamat untuk konsol platform. |
