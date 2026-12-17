# TDD 05 — REST API

Aktif v1.0 · 17 Desember 2026

Keputusan di dokumen ini sudah disepakati. Dokumen ini menetapkan konvensi API REST yang dipakai dashboard dan kasir. Hierarki error mengacu ke [TDD 02](02-backend-architecture.md#penanganan-error). Penetapan tenant mengacu ke [TDD 04](04-multi-tenancy.md). Format angka dan waktu mengikuti [konvensi database](../database/conventions.md#presisi-dan-waktu).

## URL dan versi

```text
https://api.<domain>/v1/<modul>/<resource>
```

| Contoh | Arti |
|---|---|
| `GET /v1/catalog/products` | Daftar produk |
| `GET /v1/catalog/products/{id}` | Detail produk |
| `POST /v1/sales/orders` | Membuat penjualan |
| `POST /v1/sales/orders/{id}/void` | Menjalankan aksi bisnis |
| `POST /v1/sync/push`, `GET /v1/sync/pull` | Sinkronisasi offline, dirinci di TDD 10 |

- Versi mayor berada di path. Versi naik hanya untuk perubahan yang tidak kompatibel. Penambahan field tidak menaikkan versi.
- Resource memakai kata benda jamak dalam kebab-case, misalnya `/purchase-orders`.
- Aksi bisnis memakai `POST` pada sub-resource, misalnya `/approve`, `/void`, `/close` dan `/post`. Status tidak diubah melalui `PATCH`, sehingga setiap aksi memiliki izin, validasi dan audit sendiri.
- Tenant tidak ditulis di URL. Outlet ditulis di path atau filter jika relevan.

## Metode HTTP

| Metode | Penggunaan |
|---|---|
| `GET` | Membaca tanpa efek samping |
| `POST` | Membuat data atau menjalankan aksi |
| `PATCH` | Mengubah sebagian data master dengan `version` |
| `DELETE` | Soft delete data master |

`PUT` tidak dipakai di MVP. Transaksi immutable tidak menerima `PATCH` atau `DELETE`. Koreksi memakai aksi seperti `/void` atau `/reverse`.

## Format respons

```json
{ "data": { "id": "..." }, "requestId": "..." }

{ "data": [], "page": { "nextCursor": "...", "hasMore": true }, "requestId": "..." }

{ "error": { "code": "INVENTORY_INSUFFICIENT_STOCK", "message": "...", "details": {} }, "requestId": "..." }
```

Respons tidak memakai field `success`. Status HTTP dan keberadaan `error` sudah menjadi penanda.

| Data | Format |
|---|---|
| Nama field JSON | camelCase. Mapper menerjemahkan dari snake_case database. |
| Uang dan kuantitas | String desimal, misalnya `"15000.0000"` |
| Waktu | ISO 8601 UTC, misalnya `2026-12-17T03:00:00Z` |
| Tanggal bisnis | `YYYY-MM-DD` |
| ID | String UUID v7 |
| Nilai kosong | `null`. Field tetap dikirim. |

## Status HTTP

| Status | Error | Contoh |
|---|---|---|
| 200, 201 | — | Berhasil atau data dibuat |
| 202 | — | Job asinkron diterima |
| 204 | — | Soft delete berhasil |
| 400 | `ValidationError` | Format request salah |
| 401 | — | Sesi tidak valid atau kedaluwarsa |
| 403 | `AuthorizationError` | Tanpa izin atau di luar cakupan outlet |
| 404 | `NotFoundError` | Data tidak ada, termasuk data milik tenant lain |
| 409 | `ConflictError` | Versi tidak cocok atau idempotency key dipakai dengan isi berbeda |
| 422 | `DomainError` | Aturan bisnis menolak, misalnya stok kurang atau periode terkunci |
| 426 | — | Versi aplikasi di bawah versi minimum |
| 429 | — | Melewati rate limit |
| 502, 503 | `ExternalServiceError`, `InfrastructureError` | Gangguan layanan eksternal atau sistem |

Data milik tenant lain dijawab 404 agar keberadaannya tidak terungkap.

## Pagination, filter dan sort

- Daftar memakai pagination berbasis cursor: `?limit=50&cursor=...`. Nilai default 50 dan maksimum 200. Offset tidak dipakai.
- Filter memakai query parameter eksplisit, misalnya `?status=completed&outletId=...&businessDateFrom=...&businessDateTo=...`.
- Sort memakai daftar kolom yang diizinkan per endpoint, misalnya `?sort=-createdAt,name`.
- Pencarian memakai `?q=` pada endpoint yang mendukungnya.
- Ekspor dan laporan besar berjalan asinkron. `POST /v1/reporting/exports` menjawab 202 dengan ID job. Pemrosesan job dirinci di TDD 15.

## Idempotensi dan konkurensi

- Setiap `POST` yang membuat data atau menjalankan aksi wajib menyertakan `Idempotency-Key` berformat UUID. `@pos/api-client` membuat key secara otomatis dan memakainya ulang saat retry.
- Server menyimpan key per tenant bersama sidik isi request dan respons pertama. Key dan isi yang sama mendapat respons pertama. Key sama dengan isi berbeda dijawab 409.
- Key request online disimpan 7 hari. Transaksi offline memakai ID transaksi sebagai kunci permanen sesuai [domain 11](../database/11-audit-sync.md).
- `PATCH` wajib menyertakan `version`. Versi yang tidak cocok dijawab 409 bersama data terbaru.
- Penguncian dan konkurensi lain dirinci di TDD 08.

## Header standar

| Header | Arah | Fungsi |
|---|---|---|
| `Authorization: Bearer` | Request | Token akses |
| `Idempotency-Key` | Request | Wajib pada `POST` yang mengubah data |
| `X-Correlation-Id` | Request dan respons | Pelacakan lintas layanan |
| `X-Request-Id` | Respons | ID request dari server |
| `X-Client-Version`, `X-Client-Platform` | Request | Pemeriksaan versi minimum |
| `X-Device-Id` | Request dari POS | Dicocokkan dengan perangkat di token |
| `Accept-Language` | Request | `id` sebagai default, `en` tersedia |

## Kontrak dan dokumentasi

- Kontrak ditulis lebih dulu di `@pos/contracts` sebagai skema Zod request dan respons.
- Backend memvalidasi request dengan skema yang sama. OpenAPI 3.1 dihasilkan dari skema tersebut.
- Swagger UI tersedia di local dan staging saja.
- `@pos/api-client` dibuat dari kontrak sehingga web dan mobile memakai tipe yang sama.
- CI membandingkan OpenAPI dengan `main`. Perubahan yang tidak kompatibel ditolak kecuali berada di versi API baru.

## Batas request

| Item | Nilai awal |
|---|---|
| Rate limit | Per token dan per IP melalui Redis. Login dan OTP memakai batas lebih ketat. |
| Ukuran body | Maksimum 1 MB. Batas batch sinkronisasi dirinci di TDD 10. |
| Unggah berkas | Signed URL langsung ke penyimpanan, dirinci di TDD 14 |
| Timeout | 30 detik. Operasi lebih lama dijadikan job asinkron. |

## Verifikasi saat implementasi

- Request ulang dengan `Idempotency-Key` yang sama tidak membuat data ganda dan mengembalikan respons pertama.
- Key yang sama dengan isi berbeda menghasilkan 409.
- ID milik tenant lain menghasilkan 404 pada detail, aksi dan ekspor.
- `PATCH` dengan versi lama menghasilkan 409.
- Klien di bawah versi minimum menerima 426.
- Setiap respons error memiliki `error.code` yang terdaftar dan `requestId`.
- Perubahan kontrak yang tidak kompatibel membuat CI gagal.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan URL, versi, metode, format respons, status HTTP, pagination, idempotensi, header, kontrak dan batas request. |
| 1.0 | 17 Desember 2026 | Setujui dokumen dan sediakan bahasa Inggris sejak MVP. |
