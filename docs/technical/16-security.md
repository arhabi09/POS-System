# TDD 16 — Keamanan dan perlindungan data

Aktif v1.0 · 17 Desember 2026

Keputusan di dokumen ini sudah disepakati. Autentikasi mengacu ke [TDD 06](06-authentication.md), otorisasi ke [TDD 07](07-authorization.md) dan isolasi tenant ke [TDD 04](04-multi-tenancy.md). Persyaratan enkripsi, cadangan dan penghapusan data mengacu ke NFR-04 di [PRD](../prd.md).

## Standar acuan

Target verifikasi adalah OWASP ASVS level 2 untuk API dan web, serta OWASP MASVS untuk aplikasi kasir. Uji penetrasi independen dilakukan sebelum peluncuran publik.

## Enkripsi

| Area | Pendekatan |
|---|---|
| Transport | TLS 1.2 atau lebih baru dan HSTS. Tidak ada endpoint HTTP tanpa TLS. |
| Database dan storage | Enkripsi at-rest dari layanan terkelola |
| Field sangat sensitif | Envelope encryption dengan kunci dari KMS untuk rahasia TOTP, token penyedia pembayaran dan nomor rekening |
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
- Header keamanan web: CSP, `X-Content-Type-Options`, `Referrer-Policy` dan `frame-ancestors 'none'`.
- CORS hanya untuk domain dashboard yang terdaftar.
- Rate limit sesuai [TDD 05](05-rest-api.md#batas-request).
- Impor CSV dan XLSX menetralkan formula untuk mencegah formula injection.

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

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan standar keamanan, enkripsi, pengelolaan rahasia, keamanan aplikasi, rantai pasok, perlindungan data pribadi, retensi dan cadangan. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
