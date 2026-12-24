# TDD 04 — Multi-tenancy dan RLS

Aktif v1.2 · 24 Desember 2026

Keputusan di dokumen ini sudah disepakati. Dokumen ini menjabarkan [isolasi tenant](../architecture.md#keputusan-sistem) untuk memenuhi SaaS-02 di [PRD](../prd.md). Aturan akun dan superadmin mengacu ke [core](../database/01-core.md) dan [autentikasi](../database/02-auth.md). Role database mengacu ke [TDD 03](03-database.md#role-database).

## Penetapan tenant per request

```text
Request → verifikasi sesi
        → ambil tenant dari sesi atau token
        → cek membership aktif dan status langganan
        → RequestContext.tenantId
        → Unit of Work: BEGIN
            SELECT set_config('app.tenant_id', $1, true)
            ...
          COMMIT
```

- Tenant berasal dari sesi atau token yang sudah diverifikasi. Header, body dan query tidak menentukan tenant.
- Dashboard yang berpindah usaha meminta token baru untuk usaha tujuan.
- Perangkat POS terikat ke satu tenant, outlet dan terminal sejak didaftarkan. Tenant diambil dari token perangkat.
- `set_config(..., true)` berlaku sampai transaksi selesai. Koneksi pool yang dipakai ulang tidak membawa tenant sebelumnya.

## Kebijakan RLS

Setiap tabel yang memiliki `tenant_id` memakai pola berikut melalui fungsi migrasi `shared_kernel.enable_tenant_rls('<schema>.<tabel>')`.

```sql
ALTER TABLE sales.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.orders FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON sales.orders
  USING      (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
```

Setelah transaksi selesai, PostgreSQL dapat mengembalikan string kosong untuk pengaturan lokal. `NULLIF` mengubahnya menjadi NULL sebelum konversi UUID. Tanpa `app.tenant_id`, query mengembalikan nol baris dan penulisan ditolak. CI memeriksa bahwa setiap tabel dengan `tenant_id` mengaktifkan dan memaksa RLS serta memiliki kebijakan `tenant_isolation`.

## Pembagian penjagaan

| Lapisan | Yang dijaga |
|---|---|
| RLS di database | Batas tenant sebagai pengaman terakhir |
| Application | Cakupan outlet, peran dan izin. Dirinci di TDD 07. |

Cakupan outlet tidak dimasukkan ke RLS. Aturannya bergantung pada peran, dan laporan Owner sering lintas outlet. Repository dan query menerapkan cakupan outlet dari `RequestContext`.

## Tabel global

| Contoh | Akses `pos_app` |
|---|---|
| Pengguna dan kredensial | Hanya melalui modul identity dengan fungsi terbatas |
| Katalog paket, daftar izin sistem dan template daftar akun | Baca saja |
| `core.tenants` | Baris tenant aktif melalui kebijakan `id = app.tenant_id` |

Migrasi menandai tabel global dengan komentar `-- global`. Pemeriksaan RLS di CI memakai daftar tabel global tersebut sebagai pengecualian.

## Operasi lintas tenant

- Worker memakai `pos_app`. Setiap tenant diproses dalam transaksi terpisah dengan tenant context sendiri.
- Daftar tenant diambil dari `core.tenants` atau dari job yang menyimpan `tenant_id`.
- Pekerjaan pemeliharaan yang harus melewati RLS, seperti pembuatan partisi, memakai role `pos_maintenance`. Role ini hanya dapat menjalankan fungsi `SECURITY DEFINER` tertentu dan tidak dapat membaca tabel secara bebas.

## Akses superadmin

Sesuai CORE-08, superadmin tidak dapat membuka data operasional tenant. Konsol platform hanya menampilkan metadata seperti status langganan, kuota dan kesehatan sinkronisasi. Pembacaannya lewat fungsi `SECURITY DEFINER` yang memeriksa sesi pengelola, dijelaskan di [TDD 23](23-platform-console.md#membaca-lintas-toko).

Akses support direncanakan untuk fase 2. Owner memberi izin sementara yang bersifat baca saja, misalnya 24 jam. Setiap akses tercatat di audit dan terlihat oleh Owner.

## Cache, berkas dan data lokal

| Area | Aturan |
|---|---|
| Redis | Key data bisnis diawali `t:{tenantId}:` |
| Penyimpanan berkas | Path diawali `tenants/{tenantId}/`. Unduhan memakai signed URL setelah pemeriksaan izin. |
| Ekspor laporan | Disimpan bersama tenant dan pembuatnya. Tautan memiliki masa berlaku. |
| Outbox dan job | Setiap event membawa `tenant_id`. Handler menetapkan tenant context sebelum memproses. |
| SQLite perangkat | Satu database per tenant. Pergantian akun atau tenant tidak membuka database tenant lain. |

## Pengujian isolasi

Suite integrasi wajib di CI memakai tenant A dan B dengan SKU yang sama.

- B tidak dapat membaca, mengubah atau menghapus data A melalui ID langsung, pencarian, laporan, ekspor maupun signed URL.
- Query tanpa tenant context mengembalikan nol baris dan penulisan gagal.
- Koneksi pool yang dipakai A lalu B tidak membawa tenant A.
- Penulisan dengan `tenant_id` tenant lain ditolak `WITH CHECK`.
- Tabel baru dengan `tenant_id` tanpa RLS membuat CI gagal.
- Key cache dan path berkas tanpa prefix tenant ditolak oleh adapter.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan penetapan tenant per transaksi, pola RLS, tabel global, operasi lintas tenant, akses superadmin, prefix tenant dan suite uji isolasi. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
| 1.1 | 18 Desember 2026 | Tangani nilai tenant kosong setelah koneksi pool dipakai kembali. |
| 1.2 | 24 Desember 2026 | Catat fungsi baca lintas usaha untuk konsol platform. |
