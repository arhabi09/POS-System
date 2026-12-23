# TDD 10 — Protokol sinkronisasi offline

Aktif v1.6 · 23 Desember 2026

Keputusan di dokumen ini sudah disepakati. Perilaku produk mengacu ke [sinkronisasi offline](../sinkronisasi-offline.md). Kebijakan konflik dan tabel sinkronisasi mengacu ke [domain 11](../database/11-audit-sync.md). Pemrosesan per transaksi mengacu ke [TDD 08](08-transactions.md#sinkronisasi-batch). Batas offline 24 jam dan paket verifikasi offline mengacu ke [TDD 06](06-authentication.md#pin-kasir).

## Endpoint

| Endpoint | Fungsi |
|---|---|
| `POST /v1/sync/push` | Mengirim event lokal dari `local_outbox` |
| `GET /v1/sync/pull?scope=…&cursor=…` | Mengambil perubahan server per cakupan |
| `GET /v1/sync/bootstrap` | Mengambil snapshot awal sebagai berkas terkompresi |
| `POST /v1/sync/status` | Melaporkan kondisi perangkat untuk pemantauan domain 11 |

Semua endpoint memakai token perangkat atau kasir. Server mencocokkan tenant, outlet dan perangkat dari token dengan isi event.

## Push

```json
{
  "deviceId": "...",
  "schemaVersion": 3,
  "deviceTime": "2026-12-17T03:00:05Z",
  "events": [
    {
      "eventId": "uuid-v7",
      "deviceSeq": 1042,
      "type": "sales.order.completed",
      "occurredAt": "2026-12-17T02:58:00Z",
      "businessDate": "2026-12-17",
      "dependsOn": ["uuid-v7 event shift.opened"],
      "permissionsVersion": 17,
      "payloadHash": "sha256:…",
      "payload": {}
    }
  ]
}
```

- Satu batch berisi maksimal 100 event atau 1 MB sebelum kompresi. Body dikirim dengan gzip.
- Server memproses event per perangkat berdasarkan `deviceSeq`. Event dengan dependensi yang belum diterima ditunda di batch berikutnya.
- Setiap event diproses dalam transaksi database sendiri. Kunci idempotensinya adalah `(tenant_id, eventId)` di `sync_idempotency_keys`.
- `payloadHash` dihitung dari JSON kanonik. Hash yang berbeda untuk `eventId` yang sama menjadi konflik.

Respons berisi status per event.

| Status | Arti | Tindakan perangkat |
|---|---|---|
| `accepted` | Disimpan dan diposting | Tandai `synced` |
| `duplicate` | Sudah diterima dengan isi sama | Tandai `synced` dengan hasil terdahulu |
| `conflict` | Disimpan sebagai bukti, belum diposting | Tandai `conflict` dan tampilkan ke kasir |
| `rejected` | Ditolak permanen, misalnya perangkat dicabut | Tandai `rejected`; server menyimpan bukti untuk ditinjau |
| `retry` | Gangguan sementara atau dependensi belum tersedia | Kirim ulang dengan jeda eksponensial |

## Implementasi awal

- `POST /v1/sync/push` memakai JWT kasir dan `X-Device-Id`, `schemaVersion` 1, maksimal 100 event. Bagian baris yang minus dari aplikasi lama diterima agar antrean tidak tertahan, lalu [dihitung ulang](../database/07-sales.md). Tipe yang diterima: `shift.opened`, `cash.moved`, `sales.order.completed`, `shift.closed`, `sales.cart.voided`, `shift.handover`. Persetujuan dan refund tidak lewat push karena wajib online. Persetujuan berlaku 10 menit sejak dibuat dan terikat pada kasir dan perangkat pengaju; penjualan berizin yang tersinkron setelah itu tetap diterima dengan tanda `price_review`. Kontraknya di `@pos/contracts`.
- `payloadHash` adalah SHA-256 heksadesimal dari `canonicalJson(payload)` di `@pos/business-logic` (kunci objek terurut). Perangkat menghitungnya lewat modul native `Terminal`.
- `sync.idempotency_keys` menyimpan event yang diterima. Hash sama menjadi `duplicate`, hash beda menjadi `conflict`. Event yang shift atau `dependsOn`-nya belum diterima menjadi `retry`. Kesalahan domain atau izin menjadi `rejected`, pelanggaran unik `conflict`, gangguan lain `retry`. Setiap `rejected` dan `conflict` disimpan di `sync.conflicts` dengan alasan; bila bukti gagal disimpan, event dijawab `retry`. Event yang bergantung pada event tertolak ikut `rejected` dengan bukti, sehingga event sah di belakangnya tetap diproses (NFR-02). Tutup shift yang masih punya tagihan meja terbuka dijawab `retry` dengan pesan sampai tagihan selesai. Setelah satu event `retry`, sisa batch dari perangkat itu ikut `retry` agar urutan terjaga. Push bersamaan untuk event yang sama diserialkan dengan advisory lock per event.
- Perangkat menyimpan event di `local_outbox` SQLCipher dan mengirim setelah setiap transaksi dan saat tombol kirim ditekan. Pull berbasis cursor dan bootstrap belum dibangun. Sebagai gantinya `GET /v1/identity/cashier/snapshot?version=` mengembalikan katalog aktif outlet, harga dan aturan outlet, serta stok tersedia Toko, dengan versi SHA-256 dari `canonicalJson`; versi sama dijawab `unchanged`. Harga modal tidak dikirim. Outbox dan snapshot disegarkan setiap 60 detik, saat aplikasi kembali aktif dan setelah setiap transaksi, memakai token kasir online mana pun. Penjualan dicatat atas nama `payload.cashier` setelah server memastikan kasir aktif dengan akses outlet dan `sales.create`. Perangkat melaporkan `POST /v1/sync/status` (tertunda, gagal, sinkron terakhir, waktu perangkat, versi aplikasi) setelah setiap sinkron; dashboard menandai perangkat yang tidak melapor lebih dari 15 menit dan selisih jam di atas 5 menit. Event dengan ID sama dan isi berbeda disimpan sekali per isi di `sync.conflicts` sebagai bukti tanpa menimpa event pertama ([rancangan PR 2B](../superpowers/specs/2026-12-18-sync-review-design.md)). Jualan offline mengikuti [rancangan PR 2A](../superpowers/specs/2026-12-18-offline-sales-design.md).

## Pull

- Cakupan: `catalog`, `pricing`, `recipes`, `inventory`, `permissions`, `settings` dan `subscription`.
- Setiap perubahan yang relevan untuk perangkat dicatat di `sync.change_log` beserta tenant, outlet, cakupan, ID objek, operasi dan ID transaksi PostgreSQL.
- Cursor memakai watermark snapshot PostgreSQL. Server hanya mengembalikan perubahan dari transaksi yang sudah pasti commit sebelum watermark, sehingga perubahan dari transaksi lama yang commit terlambat tidak terlewat.
- Satu halaman berisi maksimal 500 perubahan. Respons memuat `nextCursor` dan `hasMore`.
- Penghapusan logis dan penonaktifan dikirim sebagai tombstone.
- Perangkat menerapkan satu halaman dan cursor dalam satu transaksi SQLite.
- Field sensitif disaring sesuai izin kasir di perangkat, misalnya harga modal.

## Bootstrap

Perangkat baru atau perangkat dengan cursor kedaluwarsa mengunduh snapshot. Worker membuat snapshot per tenant dan outlet sebagai berkas SQLite atau NDJSON terkompresi. Perangkat mengunduh melalui signed URL, memverifikasi checksum, lalu melanjutkan pull dari cursor snapshot. Unduhan yang terputus dilanjutkan dengan HTTP range. Snapshot 10.000 SKU harus dapat dimuat sesuai NFR-03.

Cursor yang lebih lama dari masa simpan `change_log` selama 30 hari menghasilkan `410 SYNC_CURSOR_EXPIRED`. Perangkat kemudian menjalankan bootstrap ulang tanpa menghapus `local_outbox`.

## Stok di perangkat

Saldo tampil di perangkat dihitung dari saldo server terakhir dikurangi mutasi lokal yang belum tersinkron. Saldo server tidak menimpa transaksi lokal yang masih tertunda.

## Versi skema dan waktu

- Perangkat mengirim `schemaVersion`. Server menerima versi saat ini dan satu versi sebelumnya. Versi lebih lama mendapat 426 dan aplikasi diperbarui sebelum transaksi baru. Antrean lama tetap dapat dikirim dengan endpoint kompatibilitas.
- Server membandingkan `deviceTime` dengan waktu server. Selisih di atas 5 menit dicatat dan ditandai sesuai aturan jam perangkat di domain 11. `occurredAt` asli tetap disimpan.

## Pemicu dan jadwal

Sinkronisasi berjalan saat aplikasi dibuka, koneksi pulih, setelah setiap transaksi selesai, saat kasir menekan tombol sinkronisasi dan setiap 60 detik ketika online. Push selalu berjalan sebelum pull. Status perangkat dikirim setiap 5 menit dan setelah setiap sinkronisasi.

## Verifikasi saat implementasi

- Skenario NFR-02: koneksi diputus setelah commit server, lalu push diulang tiga kali. Hanya satu penjualan, pembayaran, mutasi, jurnal dan audit bisnis terbentuk.
- Skenario NFR-10: ID sama dengan isi berbeda menjadi konflik tanpa menimpa transaksi pertama. Struk periode terkunci menjadi bukti review tanpa jurnal baru.
- Transaksi PostgreSQL yang commit terlambat tetap muncul di pull berikutnya.
- Bootstrap terputus dapat dilanjutkan tanpa mengunduh ulang dari awal.
- Event dengan dependensi yang belum tiba ditunda dan diproses setelah dependensinya diterima.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan endpoint, format push, status per event, cursor pull, bootstrap, versi skema dan jadwal sinkronisasi. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
| 1.1 | 18 Desember 2026 | Catat implementasi awal push untuk event shift, kas dan penjualan. |
| 1.2 | 18 Desember 2026 | Tambahkan event void dan serah terima. |
| 1.3 | 18 Desember 2026 | Catat snapshot berversi sebagai pengganti sementara pull dan pengiriman otomatis. |
| 1.4 | 18 Desember 2026 | Catat status perangkat dan bukti konflik. |
| 1.5 | 22 Desember 2026 | Simpan bukti semua event yang ditolak dan cegah satu penolakan menahan antrean. |
| 1.6 | 23 Desember 2026 | Catat penerimaan pembagian baris dari aplikasi versi lama. |
