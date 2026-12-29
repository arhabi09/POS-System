# TDD 09 — Event, outbox dan realtime

Aktif v1.10 · 29 Desember 2026

Keputusan di dokumen ini sudah disepakati. Tiga mekanisme komunikasi antarmodul mengacu ke [TDD 02](02-backend-architecture.md#komunikasi-antarmodul). Larangan I/O eksternal di dalam transaksi mengacu ke [TDD 08](08-transactions.md#aturan-di-dalam-transaksi). Outbox di perangkat kasir dibahas di [sinkronisasi offline](../sinkronisasi-offline.md). Dokumen ini membahas event di server dan pembaruan realtime dashboard.

## Jenis event

| Jenis | Waktu proses | Contoh | Batas |
|---|---|---|---|
| Domain event | Di dalam transaksi yang sama, sebelum commit | `inventory.balance.changed` memicu pemeriksaan stok minimum | Handler hanya menulis ke database dalam transaksi yang sama. Tanpa I/O eksternal. |
| Integration event | Setelah commit melalui outbox dan worker | `sales.order.completed` memperbarui agregasi laporan dan mengirim struk WhatsApp | Consumer wajib idempotent |

Kegagalan handler domain event membatalkan transaksi. Kegagalan consumer integration event tidak membatalkan transaksi asal dan diulang oleh sistem job.

## Nama dan format

Nama event memakai format `<modul>.<entity>.<kejadian-lampau>`, misalnya `sales.order.completed` dan `purchasing.receipt.posted`.

```json
{
  "eventId": "uuid-v7",
  "type": "sales.order.completed",
  "version": 1,
  "tenantId": "...",
  "aggregateType": "sales_order",
  "aggregateId": "...",
  "occurredAt": "2026-12-17T03:00:00Z",
  "correlationId": "...",
  "causationId": "...",
  "actor": { "type": "user", "membershipId": "..." },
  "payload": { "orderId": "...", "outletId": "...", "businessDate": "2026-12-17", "total": "125000.0000" }
}
```

- Payload hanya berisi ID dan field yang paling sering dibutuhkan. Consumer membaca detail melalui facade modul pemilik.
- Payload tidak memuat data pribadi seperti nama atau nomor HP pelanggan.
- Setiap versi event memiliki skema Zod yang diekspor modul penerbit.
- Perubahan yang tidak kompatibel menerbitkan versi baru. Versi lama tetap diterbitkan selama masa transisi.

## Outbox

`messaging.outbox_events` menyimpan event dari semua modul dan dipartisi bulanan sesuai [TDD 03](03-database.md#partisi). `EventBus` dari shared-kernel menulis baris outbox di dalam Unit of Work yang sama dengan perubahan bisnis.

| Kolom | Isi |
|---|---|
| `id`, `tenant_id`, `type`, `version` | Identitas event |
| `aggregate_type`, `aggregate_id` | Kunci pengurutan per objek |
| `payload`, `metadata` | JSONB |
| `occurred_at`, `created_at` | Waktu kejadian dan pencatatan |
| `published_at` | Kosong sampai relay meneruskan event |

## Relay

```text
SELECT … FROM messaging.outbox_events
WHERE published_at IS NULL
ORDER BY id
LIMIT 100
FOR UPDATE SKIP LOCKED
→ buat satu job per consumer yang berlangganan
→ isi published_at
COMMIT
```

- Commit yang menulis outbox mengirim `NOTIFY`. Relay di worker memakai `LISTEN` dan polling setiap 1 detik sebagai cadangan.
- Satu event menghasilkan satu job per consumer. Kegagalan satu consumer tidak menahan consumer lain.
- Retry, backoff, dead letter dan antrean memakai sistem job [TDD 15](15-background-jobs.md).
- MVP tidak memakai Kafka, RabbitMQ atau antrean Redis.

## Consumer idempotent

```text
BEGIN
  INSERT INTO messaging.processed_events (consumer, event_id) ON CONFLICT DO NOTHING
  Jika baris sudah ada: lewati.
  Jika baris baru: tetapkan tenant context, jalankan efek.
COMMIT
```

Untuk efek eksternal, `eventId` dikirim sebagai idempotency key jika penyedia mendukungnya. Jika tidak, consumer mencatat status pengiriman sebelum memanggil penyedia.

## Urutan

- Urutan global tidak dijamin.
- Consumer yang memerlukan urutan per objek dideklarasikan `ordered: true`. Job consumer tersebut diproses berurutan per `(tenant_id, aggregate_id)`.
- Consumer mengabaikan event yang lebih lama dari data yang sudah dimilikinya berdasarkan `occurredAt` atau versi objek.

## Kegagalan dan pemulihan

| Kondisi | Penanganan |
|---|---|
| Consumer gagal | Retry dengan jeda 1 menit, 5 menit, 30 menit, 2 jam, lalu 6 jam. Maksimal 10 percobaan. |
| Tetap gagal | Status `dead`, peringatan dan tampilan di konsol teknis |
| Replay | Admin teknis menjalankan ulang job `dead` atau memutar ulang event dalam rentang waktu untuk satu consumer |
| Consumer baru | Backfill dari event yang masih tersimpan atau dari data sumber |

Event yang sudah diteruskan dan `processed_events` disimpan 30 hari. Job `dead` disimpan sampai diselesaikan.

## Katalog event

Untuk POS-02, `GET identity/cashier/sales` menyertakan penanda opsional `retail` dan `canCreateRetailItem`. Klien lama atau snapshot tanpa penanda tetap bisa menjual produk yang dikenal. [Pembuatan produk retail](05-rest-api.md) berjalan langsung saat online, di luar antrean transaksi. Simpan produk, harga dan [riwayat pelaku](../database/04-catalog.md#identitas-dan-histori) dalam satu transaksi. Kasir memuat ulang snapshot sesudah penyimpanan. Tidak ada event integrasi baru.

Baris penjualan dapat menyertakan ID versi `promotion` atau deskripsi `incidental`. Server memeriksa promo menurut tanggal bisnis shift, varian dan satuan. Promo lama ditandai untuk tinjauan. Untuk QRIS campuran, bagian digital sama dengan total dikurangi tunai diterima ditambah kembalian.

Pada modul 3, outbox kasir memperluas [sales.order.completed](../../packages/contracts/src/sales.ts) dengan objek opsional `credit`. Nilai `tempo` dan `kasbon` membawa pelanggan dan tanggal jatuh tempo. Nilai `digital` membawa satu laporan QRIS atau transfer. `payment` tetap mewakili bagian tunai. Penjualan, piutang, laporan, jurnal dan kunci sinkronisasi disimpan bersama. Modul customer, payment, cash-management dan file-storage memakai kontrak langsung tanpa event integrasi baru.

Setiap modul mendeklarasikan event yang diterbitkan dan dikonsumsi di `src/events.ts` serta merangkumnya di `AGENTS.md`. CI membuat katalog dari deklarasi tersebut dan menolak consumer untuk event yang tidak ada serta perubahan skema yang tidak kompatibel tanpa versi baru.

| Event | Penerbit | Consumer awal |
|---|---|---|
| `sales.order.completed` | sales | reporting, notification, customer, realtime |
| `sales.order.refunded` | sales | reporting, notification, realtime |
| `inventory.stock.low` | inventory | notification, realtime |
| `inventory.cost.recalculated` | inventory | reporting, accounting |
| `purchasing.receipt.posted` | purchasing | reporting |
| `accounting.period.locked` | accounting | reporting, sync |
| `catalog.product.changed` | catalog | sync, invalidasi cache |
| `identity.session.revoked` | identity | sync, authorization, realtime |
| `sync.device.status_changed` | sync | realtime |

Modul 4 memposting stok, utang dan jurnal secara sinkron dalam transaksi pembelian. Event `purchasing.receipt.posted` masih direncanakan untuk pelaporan. Jangan mengulangi posting dari consumer.

## Realtime dashboard dengan SSE

Dashboard web menerima pembaruan realtime melalui Server-Sent Events. Perangkat POS tetap memakai sinkronisasi [TDD 10](10-offline-sync.md).

```text
Outbox → consumer realtime (worker) → Redis pub/sub channel t:{tenantId}
       → semua instance API → koneksi SSE dashboard yang berhak
```

- Endpoint: `GET /v1/realtime/stream`. `EventSource` tidak dapat mengirim header `Authorization`, sehingga klien meminta tiket sekali pakai melalui `POST /v1/realtime/tickets`. Tiket berlaku 60 detik dan terikat ke sesi, tenant dan membership.
- Pesan SSE berupa petunjuk perubahan, misalnya `{ "topic": "sales.summary", "outletId": "...", "businessDate": "..." }`. Klien memakai petunjuk tersebut untuk memuat ulang query terkait. Angka laporan tetap dibaca dari endpoint REST yang memeriksa izin.
- API menyaring pesan per koneksi berdasarkan cakupan outlet dan izin topik. Pesan untuk topik keuangan hanya dikirim kepada membership dengan izin laporan terkait.
- Server mengirim heartbeat setiap 25 detik. Load balancer memakai idle timeout lebih lama dari interval tersebut.
- Redis pub/sub hanya membawa petunjuk sementara. Pesan yang hilang tidak menghilangkan data. Setelah tersambung ulang, klien memuat ulang query yang sedang tampil.
- Jika SSE tidak tersedia, dashboard memakai polling setiap 60 detik.
- Pencabutan sesi atau izin menutup koneksi SSE terkait.
- Jumlah koneksi dibatasi per membership dan per tenant.

| Topik awal | Sumber event | Pembaruan di dashboard |
|---|---|---|
| `sales.summary` | Penjualan dan refund | Kartu penjualan, laba dan tren |
| `inventory.alerts` | Stok menipis | Panel stok menipis |
| `devices.status` | Status perangkat | Peringatan perangkat belum sinkron |
| `session.revoked` | Pencabutan sesi | Logout paksa |

## Observabilitas

- Metrik utama adalah umur event tertua yang belum diteruskan serta jumlah job menunggu dan `dead` per consumer.
- Peringatan dikirim jika lag relay melebihi 5 menit atau muncul job `dead` baru.
- Jumlah koneksi SSE aktif dan waktu dari commit sampai pesan SSE terkirim dipantau sesuai [TDD 17](17-observability.md).

## Verifikasi saat implementasi

- Rollback transaksi bisnis tidak meninggalkan baris outbox.
- Event yang dikirim dua kali hanya menghasilkan satu efek per consumer.
- Kegagalan consumer notifikasi tidak menahan consumer laporan.
- Relay yang dimatikan lalu dinyalakan meneruskan semua event tertunda.
- Penjualan baru muncul di dashboard Owner kurang dari 5 detik setelah commit dalam kondisi normal.
- Membership tanpa izin laporan keuangan tidak menerima topik keuangan. Membership di outlet lain tidak menerima petunjuk outlet tersebut.

## Pembukuan

Posting jurnal berlangsung dalam transaksi sumber melalui `postEventJournal` atau `postStockJournal`. Pertahankan referensi asal, outlet dan versi aturan ketika sumber dikirim ulang. Saat periode tertutup, simpan payload `sales.order.completed` yang terlambat sebagai konflik beserta ID peristiwa tanpa menerapkan penjualan, stok atau jurnal. Lihat [kontrol periode](../database/10-accounting.md#pembukuan-modul-5).

## Modul 6 · F&B

Perintah meja dan produksi diproses secara sinkron. Kunci transaksi per outlet mengurutkan perubahan dan versi tagihan mencegah tindakan atas data lama. Pengiriman tambahan menghasilkan satu tiket baru per stasiun untuk item tambahan saja. Pembayaran terakhir menggunakan jalur penjualan yang sama dengan kasir biasa. Mutasi resep yang sudah dibuat oleh dapur tidak diulang oleh penjualan. Lihat [penyimpanan F&B](../database/08-fnb.md#modul-6--fb).

## Modul 8 · Langganan

Konfirmasi platform memakai [API internal](05-rest-api.md#langganan-modul-8). Layanan mengunci langganan dan menyimpan ID event, referensi pembayaran serta perubahan hak akses dalam satu transaksi. Konfirmasi gagal tidak mengaktifkan paket. Pengulangan event yang cocok atau event baru dengan referensi pembayaran sama untuk invoice yang sudah lunas tidak menambah periode. Untuk OPS-07, `subscription.events` menyimpan tindakan dan ID pengelola. `identity.security_logs` mencatat `platform.free_granted` atau `platform.free_revoked` dalam transaksi yang sama. Modul tidak menerbitkan event penjualan atau jurnal merchant.

## Audit sinkron

Trigger PostgreSQL menambahkan [audit harga dan refund](../database/11-audit-sync.md#implementasi-pilot) di transaksi asal. Kegagalan pencatatan membatalkan transaksi. Dashboard membaca peringatan ketika membuka atau memuat ulang tab audit. Tidak ada pengiriman melalui outbox, surel atau push untuk aturan ini.

## Operasi konsol

[Perintah pemilik](23-platform-console.md#operasi-pemilik) menulis `platform.<aksi>` di log keamanan beserta ringkasan perubahan. Konfirmasi pembayaran memakai mekanisme langganan yang sama dengan ID peristiwa `manual:<referensi>`. Pengiriman ulang yang cocok tidak memperpanjang periode dua kali. Log operasional tidak menerbitkan event bisnis baru.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan domain event, integration event, outbox, relay, consumer idempotent, katalog event dan SSE untuk dashboard. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
| 1.1 | 21 Desember 2026 | Catat perluasan payload kasir modul 3. |
| 1.2 | 21 Desember 2026 | Catat kontrak promo, jasa insidental dan pembayaran campuran. |
| 1.3 | 22 Desember 2026 | Jelaskan batas transaksi pembelian dan event pelaporan. |
| 1.4 | 22 Desember 2026 | Jelaskan posting sinkron dan struk terlambat. |
| 1.5 | 22 Desember 2026 | Jelaskan transaksi sinkron dapur, produksi dan konsumsi resep. |
| 1.6 | 22 Desember 2026 | Catat idempotensi konfirmasi tagihan platform. |
| 1.7 | 22 Desember 2026 | Catat batas transaksi audit dan peringatan pilot. |
| 1.8 | 29 Desember 2026 | Catat audit perubahan Free tanpa event integrasi. |
| 1.9 | 29 Desember 2026 | Catat audit perintah konsol dan idempotensi konfirmasi manual. |
| 1.10 | 29 Desember 2026 | Jelaskan sinkronisasi produk retail dan pencatatan pelaku harga. |
