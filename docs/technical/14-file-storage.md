# TDD 14 — Penyimpanan berkas

Aktif v1.0 · 17 Desember 2026

Keputusan di dokumen ini sudah disepakati. Modul `file-storage` mengacu ke [TDD 02](02-backend-architecture.md#modul-backend). Prefix tenant mengacu ke [TDD 04](04-multi-tenancy.md#cache-berkas-dan-data-lokal). Penyedia penyimpanan ditentukan di [TDD 19](19-infrastructure.md).

## Jenis berkas

| Jenis | Contoh | Batas ukuran |
|---|---|---|
| Gambar produk dan logo | JPEG, PNG, WebP | 5 MB |
| Bukti transaksi | Foto nota supplier, bukti transfer | 10 MB |
| Dokumen | PDF faktur dan lampiran jurnal | 10 MB |
| Impor | CSV dan XLSX | 20 MB |
| Ekspor dan snapshot sinkronisasi | PDF, XLSX, CSV, berkas snapshot | Dibuat server |

## Penyimpanan

- Object storage kompatibel S3 dengan bucket privat. Tidak ada objek publik.
- Path objek: `tenants/{tenantId}/{modul}/{yyyy}/{mm}/{fileId}`. Nama asli disimpan sebagai metadata.
- Tabel `file_storage.files` menyimpan tenant, pemilik, modul, tipe, ukuran, checksum, status dan referensi objek.

## Alur unggah

```text
1. POST /v1/files/uploads { purpose, contentType, size }
   → server memeriksa izin dan batas, membuat baris status pending, memberi signed URL PUT 5 menit
2. Klien mengunggah langsung ke storage
3. POST /v1/files/{id}/complete
   → worker memeriksa ukuran, checksum dan tipe dari magic bytes
   → status ready atau rejected
4. Modul pemilik menautkan fileId ke data bisnis
```

Berkas tidak melewati API. Berkas `pending` yang tidak selesai dalam 24 jam dan berkas `ready` yang tidak pernah ditautkan dalam 7 hari dihapus oleh job pembersihan.

## Alur unduh

Klien meminta `GET /v1/files/{id}/download`. Server memeriksa izin melalui modul pemilik data, lalu mengembalikan signed URL GET 5 menit. Berkas sensitif seperti bukti transfer memakai izin modul terkait.

## Pemrosesan gambar

Worker membuat versi WebP 128, 512 dan 1024 px untuk gambar produk serta menghapus metadata EXIF. Perangkat kasir mengunduh versi 128 px untuk katalog.

## Retensi

| Data | Retensi |
|---|---|
| Lampiran transaksi dan pembukuan | Mengikuti retensi data keuangan di [TDD 16](16-security.md#retensi-data) |
| Ekspor laporan | 7 hari |
| Snapshot sinkronisasi | 7 hari |
| Gambar produk | Selama produk ada, dan dihapus 30 hari setelah produk dihapus permanen |

## Verifikasi saat implementasi

- Signed URL tenant A tidak dapat dibuat untuk berkas tenant B.
- Berkas dengan ekstensi gambar tetapi berisi executable ditolak.
- Signed URL kedaluwarsa tidak dapat dipakai.
- Job pembersihan tidak menghapus berkas yang sudah ditautkan.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan jenis berkas, struktur penyimpanan, alur unggah dan unduh, pemrosesan gambar serta retensi. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
