# TDD 08 — Transaksi dan konkurensi

Aktif v1.0 · 17 Desember 2026

Keputusan di dokumen ini sudah disepakati. Unit of Work mengacu ke [TDD 02](02-backend-architecture.md#transaksi-lintas-modul). Optimistic locking data master mengacu ke [konvensi database](../database/conventions.md). Idempotency key mengacu ke [TDD 05](05-rest-api.md#idempotensi-dan-konkurensi). Moving Average dan kebijakan stok minus mengacu ke [domain 05](../database/05-inventory.md#valuasi-dan-konflik).

## Isolation level

Transaksi memakai READ COMMITTED dengan lock eksplisit pada baris yang sering diperebutkan. SERIALIZABLE tidak menjadi default karena menambah retry yang sulit diprediksi di kasir yang ramai.

## Strategi per jenis data

| Data | Strategi |
|---|---|
| Data master | Optimistic `version`. Versi yang tidak cocok dijawab 409. |
| Saldo stok dan biaya rata-rata | `SELECT … FOR UPDATE` pada baris varian dan gudang |
| Nomor dokumen | `UPDATE … RETURNING` sesuai [TDD 03](03-database.md#penomoran-dokumen) |
| Shift dan laci kas | `FOR UPDATE` pada baris shift |
| Saldo akun kas dan bank | `FOR UPDATE` pada baris saldo |
| Status periode akuntansi | Posting memakai `FOR SHARE`. Penutupan memakai `FOR UPDATE`. |
| Idempotency key | Unique insert di PostgreSQL |

Dengan kebijakan `block`, dua penjualan online untuk unit terakhir diproses bergantian. Penjualan kedua membaca stok terbaru dan ditolak dengan 422 `INVENTORY_INSUFFICIENT_STOCK`. Penjualan offline mengikuti aturan konflik domain 05.

## Pencegahan deadlock

1. Baris diurutkan sebelum dikunci. Saldo stok dikunci berdasarkan urutan `(warehouse_id, variant_id)`.
2. Urutan modul di dalam Unit of Work tetap: sales, inventory, payment dan cash, accounting, audit, lalu outbox.
3. Setiap transaksi menetapkan `lock_timeout` 5 detik dan `statement_timeout` 15 detik.
4. Use case diulang otomatis maksimal 3 kali dengan jitter untuk error `40P01`, `40001` dan `55P03`. Retry aman karena operasi tulis memakai idempotensi.

## Aturan di dalam transaksi

- Unit of Work tidak melakukan I/O eksternal, seperti payment gateway, WhatsApp, penyimpanan berkas atau HTTP. Pekerjaan tersebut dicatat ke outbox atau dijalankan di luar transaksi.
- Validasi dan pembacaan tanpa lock dilakukan lebih dulu. Lock diambil sedekat mungkin dengan penulisan.
- Use case bersarang bergabung dengan transaksi yang sedang berjalan.
- Transaksi terpisah hanya dipakai untuk log penolakan keamanan, agar log tetap tersimpan saat transaksi utama dibatalkan.

## Idempotensi

```text
BEGIN
  INSERT INTO idempotency_keys (tenant_id, key, request_hash, status)
  VALUES (..., 'processing')
  ON CONFLICT DO NOTHING
  Jika insert berhasil: jalankan use case, simpan respons di baris yang sama, COMMIT.
  Jika konflik: baca baris.
    Hash berbeda: 409.
    Status selesai: kirim respons tersimpan.
```

Unique index membuat request duplikat yang datang bersamaan menunggu transaksi pertama. Jika transaksi pertama commit, duplikat menerima respons yang sama. Jika transaksi pertama rollback, duplikat diproses sebagai request baru. Pendekatan ini tidak memerlukan lock Redis.

## Sinkronisasi batch

- Setiap transaksi offline diproses dalam transaksi database sendiri. Kegagalan satu struk tidak membatalkan struk lain di batch yang sama.
- Transaksi dari satu perangkat diproses berurutan berdasarkan nomor urut lokal. Perangkat berbeda dapat diproses paralel.
- Struk offline yang membuat stok minus tetap disimpan dan ditandai konflik sesuai domain 05. Lock tetap dipakai agar HPP dihitung dari saldo terkini.
- Protokol sinkronisasi dirinci di TDD 10.

## Hitung ulang HPP

- Worker mengambil `pg_advisory_xact_lock` untuk kombinasi tenant, varian dan gudang agar hitung ulang tidak berjalan ganda.
- Hitung ulang diproses per chunk dengan checkpoint sehingga dapat dilanjutkan setelah worker dimulai ulang.
- Penjualan baru tetap berjalan. Penjualan dan hitung ulang bergantian mengunci baris saldo yang sama.

## Penutupan periode

```text
Penutupan: FOR UPDATE baris periode → cek penghambat ACC-07 → status locked → COMMIT
Posting:   FOR SHARE baris periode → cek status open → posting
```

Posting yang sudah berjalan selesai sebelum penutupan mengunci periode. Posting berikutnya membaca status `locked` dan ditolak.

## Operasi panjang

Impor produk, impor saldo awal dan ekspor besar dibagi menjadi transaksi berisi sekitar 500 baris. Proses menyimpan checkpoint dan laporan kegagalan per baris.

## Verifikasi saat implementasi

Uji berikut berjalan dengan PostgreSQL asli.

- Dua penjualan bersamaan untuk unit terakhir dengan kebijakan `block`: satu berhasil, satu ditolak 422 dan stok tidak minus.
- Dua keranjang dengan urutan item terbalik yang dijalankan berulang tidak menghasilkan deadlock.
- Request duplikat bersamaan dengan key yang sama hanya menyimpan satu penjualan dan mengembalikan respons yang sama.
- Posting yang bersamaan dengan penutupan periode tidak masuk ke periode terkunci.
- 50 penjualan paralel untuk produk yang sama menghasilkan saldo dan HPP yang sama dengan eksekusi berurutan.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan isolation level, strategi lock, pencegahan deadlock, idempotensi, sinkronisasi batch, hitung ulang HPP, penutupan periode dan uji konkurensi. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
