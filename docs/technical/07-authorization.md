# TDD 07 — Otorisasi

Aktif v1.1 · 18 Desember 2026

Keputusan di dokumen ini sudah disepakati. Aturan peran, izin individual, prioritas izin dan persetujuan mengacu ke [domain 02](../database/02-auth.md#izin-per-membership). Cakupan outlet dijaga aplikasi sesuai [TDD 04](04-multi-tenancy.md#pembagian-penjagaan). Cache izin dan approval token mengacu ke [TDD 06](06-authentication.md).

## Implementasi dashboard saat ini

Pemilik utama membuat usaha dengan `POST /v1/workspaces`. Pengulangan dengan `requestId` yang sama untuk akun yang sama mengembalikan usaha yang sudah dibuat. Undangan staf berlaku tiga hari, sekali pakai dan terikat email serta outlet. Pengiriman email berlangsung setelah commit. Jika pengiriman gagal, undang kembali.

Katalog awal berada di [modul authorization](../../packages/backend/authorization/src/permissions.ts). Seed menyelaraskan kode izin. Peran bawaan dan pengecualian disimpan sebagai array per keanggotaan. Penolakan mengalahkan izin individual dan peran. Hak khusus pemilik tidak dapat diberikan ke staf. API memeriksa ulang sesi, keanggotaan, status paket, izin dan cakupan outlet melalui PostgreSQL dalam transaksi dengan RLS. Cek hasil melalui `GET /v1/me/permissions`. Cache izin, peran kustom, pengalihan pemilik dan persetujuan transaksi belum tersedia. Kode izin untuk fitur bisnis berikutnya belum menyediakan operasi bisnis tersebut.

## Kode izin

Kode izin memakai format `<modul>.<aksi>[.<kualifikasi>]`, misalnya `sales.create`, `sales.refund`, `sales.refund.approve`, `products.view_cost` dan `accounting.period.reopen`.

- Setiap modul mendeklarasikan izinnya di `src/permissions.ts`. File ini menjadi satu-satunya sumber.
- Seed sistem menyinkronkan deklarasi ke tabel `permissions`. CI gagal jika kode dan database berbeda.
- Status Owner dan Primary Owner bukan izin. Status tersebut diperiksa sebagai pembatasan sistem.

## Urutan evaluasi

```text
can(ctx, action, resource?)
  1. Fitur tersedia di paket langganan?       tidak → 403 SUBSCRIPTION_FEATURE_UNAVAILABLE
  2. Pembatasan sistem terpenuhi?             tidak → 403
  3. Outlet tujuan dalam cakupan membership?  tidak → 403 OUTLET_OUT_OF_SCOPE
  4. Ada penolakan individual?                ya → 403
  5. Ada pemberian individual?                ya → izinkan
  6. Salah satu peran memiliki izin?          ya → izinkan
  7. Default                                  → 403
  Setelah diizinkan, jalankan kebijakan objek.
```

Langkah 2 sampai 7 mengikuti prioritas di domain 02. Langkah 1 menerapkan fitur paket dari [domain 03](../database/03-subscription.md).

## Kebijakan objek

| Contoh | Kebijakan |
|---|---|
| Menutup shift | Kasir pemilik shift, atau membership dengan `shifts.close_others` |
| Persetujuan PO | Ambang nominal dibaca dari pengaturan tenant |
| Laporan kasir | Filter dipaksa ke shift milik kasir |
| Jurnal di periode terkunci | Ditolak oleh domain akuntansi, bukan oleh otorisasi |

Kebijakan ditulis sebagai kelas di `domain/policies/` modul pemilik dan diuji tanpa database.

## Titik penegakan

| Lapisan | Peran |
|---|---|
| Controller dengan `@RequirePermission(...)` | Penolakan awal dan dokumentasi OpenAPI |
| Use case dengan `authorizer.assert(...)` | Pemeriksa utama, karena use case juga dipanggil worker dan sinkronisasi |
| Repository dengan `scopeToOutlets(ctx)` | Membatasi query daftar ke outlet dalam cakupan |
| Presenter | Menghapus field sensitif dari respons |

Tes arsitektur membuat CI gagal jika ada use case tanpa deklarasi izin. Use case publik ditandai eksplisit dengan `@Public()`.

## Field sensitif

- Harga modal, margin, HPP dan saldo bank dihapus oleh presenter jika pemanggil tidak memiliki izin terkait. Field tidak dikirim, bukan sekadar disembunyikan di UI.
- Aturan yang sama berlaku untuk laporan, ekspor, pencarian dan payload sinkronisasi. Perangkat kasir tidak menyimpan harga modal tanpa izin.
- Skema respons di `@pos/contracts` menandai field tersebut sebagai opsional.

## Persetujuan

- Izin meminta dan izin menyetujui dipisah, misalnya `sales.refund` dan `sales.refund.approve`.
- Persetujuan memakai approval token TDD 06 yang terikat ke satu aksi, satu objek dan satu penyetuju.
- Persetujuan atas aksi sendiri hanya diizinkan untuk Owner sesuai domain 02. Owner memasukkan ulang PIN, dan persetujuan dicatat dengan penanda `self_approved`. Membership lain memerlukan penyetuju berbeda.

## Cache dan invalidasi

- Izin efektif disimpan di Redis dengan key `t:{tid}:perm:{mid}`. Isinya izin, cakupan outlet dan `permissionsVersion`.
- Perubahan peran, izin individual, cakupan outlet atau paket langganan menaikkan `memberships.permissions_version` dan menghapus cache terkait.
- Jika Redis tidak tersedia, izin dihitung ulang dari database. Kegagalan cache tidak pernah meloloskan akses.

## Klien dan offline

- `GET /v1/me/permissions` mengembalikan izin efektif dan cakupan outlet. Web dan mobile memakainya untuk menampilkan menu dan tombol. Server tetap menjadi penentu.
- Paket offline TDD 06 membawa izin dan `permissionsVersion`. Setiap transaksi offline mencatat versi izin yang dipakai.
- Saat sinkronisasi, server memeriksa transaksi terhadap izin pada waktu transaksi dibuat dalam batas 24 jam. Transaksi yang dibuat setelah izin dicabut masuk antrean konflik sesuai [domain 11](../database/11-audit-sync.md).

## Audit

- Perubahan peran, izin, cakupan outlet dan persetujuan dicatat di `security_logs`.
- Penolakan untuk aksi sensitif, seperti refund, void, pembukaan periode dan ekspor keuangan, juga dicatat. Penolakan berulang dapat memicu peringatan.

## Verifikasi saat implementasi

- Matriks peran dan izin dari domain 02 menjadi fixture. Tes dibuat untuk setiap kombinasi.
- Penolakan individual mengalahkan peran, dan outlet di luar cakupan mengalahkan pemberian individual.
- Respons, ekspor dan payload sinkronisasi untuk Kasir tidak memuat harga modal.
- Pencabutan izin berlaku pada request berikutnya.
- Non-Owner tidak dapat menyetujui aksi sendiri. Persetujuan Owner atas aksi sendiri tercatat `self_approved`.
- Use case tanpa deklarasi izin membuat CI gagal.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan kode izin, urutan evaluasi, kebijakan objek, titik penegakan, field sensitif, persetujuan, cache izin dan pemeriksaan offline. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
| 1.1 | 18 Desember 2026 | Bedakan cakupan dashboard awal dan rancangan lanjutan. |
