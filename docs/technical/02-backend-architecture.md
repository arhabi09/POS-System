# TDD 02 — Arsitektur backend

Aktif v1.5 · 24 Desember 2026

Keputusan di dokumen ini sudah disepakati. Struktur dan contoh kode di bawah adalah target implementasi. Prinsip lapisan dan contoh alur penjualan ada di [arsitektur backend](../architecture.md). Lokasi paket ada di [TDD 01](01-monorepo.md). Aturan bisnis tiap domain ada di [desain database](../database/README.md).

`apps/api` memakai Fastify sebagai HTTP adapter NestJS. Backend berformat ESM sesuai [TDD 01](01-monorepo.md).

## Alur eksekusi

```mermaid
flowchart TD
    W[Dashboard web] --> API[REST API]
    M[Kasir mobile] --> API
    API --> P[Presentation]
    P --> A[Application]
    A --> D[Domain]
    A --> I[Adapter infrastructure]
    WK[Worker] --> A
    I --> PG[(PostgreSQL)]
    I --> R[(Redis)]
    I --> X[Layanan eksternal]
```

Diagram menunjukkan arah pemanggilan saat runtime. Arah dependensi kode tetap ke dalam: application mendefinisikan port, dan infrastructure mengimplementasikannya.

## Modul backend

Backend terdiri atas 22 paket di `packages/backend/`. Nama paket mengikuti pola `@pos/backend-<modul>`.

| Modul | Pemilik data dan tanggung jawab | Domain data |
|---|---|---|
| `shared-kernel` | Abstraksi teknis dan primitive bersama. Tanpa aturan bisnis. | — |
| `core` | Tenant, membership, outlet, gudang dan terminal kasir | [01](../database/01-core.md) |
| `identity` | Login, kredensial, sesi, MFA dan perangkat | [02](../database/02-auth.md) |
| `authorization` | Peran, izin, kebijakan dan cakupan outlet | [02](../database/02-auth.md) |
| `subscription` | Paket, kuota dan penagihan platform | [03](../database/03-subscription.md) |
| `catalog` | Produk, varian, barcode dan satuan | [04](../database/04-catalog.md) |
| `pricing` | Daftar harga, promo dan mesin diskon | [04](../database/04-catalog.md), [07](../database/07-sales.md) |
| `inventory` | Ledger stok, saldo, HPP, perpindahan dan opname | [05](../database/05-inventory.md) |
| `purchasing` | Supplier, pembelian, penerimaan, utang dan retur | [06](../database/06-purchasing.md) |
| `sales` | Keranjang, pesanan, pemenuhan, retur penjualan dan shift | [07](../database/07-sales.md) |
| `fnb` | Resep, modifier, meja dan dapur | [08](../database/08-fnb.md) |
| `production` | Order produksi, hasil dan waste | [08](../database/08-fnb.md) |
| `payment` | Pembayaran, refund dan settlement | [09](../database/09-payments.md) |
| `cash-management` | Akun keuangan dan mutasi kas | [09](../database/09-payments.md) |
| `accounting` | Daftar akun, jurnal, buku besar dan penutupan periode | [10](../database/10-accounting.md) |
| `fixed-assets` | Aset tetap dan penyusutan | [10](../database/10-accounting.md) |
| `customer` | Master pelanggan, profil dan kebijakan kredit | [07](../database/07-sales.md), [09](../database/09-payments.md) |
| `audit` | Jejak audit dan pemantauan aktivitas | [11](../database/11-audit-sync.md) |
| `sync` | Sinkronisasi offline dan resolusi konflik | [11](../database/11-audit-sync.md) |
| `reporting` | Query laporan, agregasi dan ekspor | [12](../database/12-reporting.md) |
| `notification` | Email, WhatsApp dan push notification | [12](../database/12-reporting.md) |
| `file-storage` | Lampiran, faktur dan gambar | — |
| `platform` | Akun pengelola platform, sesi konsol dan catatan kondisi layanan | [03](../database/03-subscription.md) |

`customer` memiliki master data pelanggan. Transaksi, piutang dan saldo tetap dimiliki `sales`, `payment` dan `accounting`.

## Struktur modul

Setiap modul memakai template berikut. Buat folder hanya ketika dibutuhkan.

```text
packages/backend/inventory/
  AGENTS.md
  package.json
  tsconfig.json
  src/
    domain/
      entities/            # InventoryBalance, StockMovement
      value-objects/       # Quantity, UnitCost
      events/
      policies/
      services/
      errors/
      repositories/        # Kontrak repository
    application/
      commands/
      queries/
      use-cases/
      ports/
      dto/
      mappers/
    infrastructure/
      persistence/
        entities/          # Entity TypeORM
        repositories/
        mappers/
      adapters/
    presentation/
      controllers/
      dto/
      presenters/
    inventory.module.ts
    index.ts               # Satu-satunya ekspor publik
  tests/
    unit/
    integration/
```

| Lapisan | Isi | Larangan |
|---|---|---|
| Domain | Invariant bisnis, seperti stok tidak negatif tanpa izin, jurnal seimbang, refund tidak melebihi pembayaran dan periode terkunci menolak jurnal | Mengimpor NestJS, TypeORM, HTTP, Redis atau klien database |
| Application | Urutan use case, pemeriksaan izin, port dan pemanggilan facade modul lain | Mengimpor implementasi infrastructure |
| Infrastructure | Repository TypeORM, transaksi PostgreSQL, cache Redis dan adapter eksternal | Menyimpan aturan bisnis |
| Presentation | Controller REST, validasi request, serialisasi respons dan pemetaan status HTTP | Memuat aturan bisnis atau memanggil repository langsung |

## Entity domain dan entity ORM

Entity domain dan entity TypeORM dipisah. Repository memakai pola Data Mapper dan mapper persistence menerjemahkan keduanya.

```typescript
// domain/entities/inventory-balance.ts
export class InventoryBalance {
  constructor(private quantity: Decimal) {}

  deduct(amount: Decimal): void {
    if (amount.lte(0)) throw new InvalidQuantityError();
    if (this.quantity.lt(amount)) throw new InsufficientStockError();
    this.quantity = this.quantity.minus(amount);
  }
}

// infrastructure/persistence/entities/product.orm-entity.ts
@Entity('products')
export class ProductOrmEntity {
  @PrimaryColumn('uuid') id!: string;
  @Column('uuid') tenantId!: string;
  @Column('varchar') name!: string;
}
```

Konsekuensinya ada kode mapper tambahan. Imbalannya, domain bisa diuji tanpa database.

## Komunikasi antarmodul

| Mekanisme | Kapan dipakai | Contoh |
|---|---|---|
| Facade sinkron | Operasi harus berhasil dalam transaksi yang sama | Penjualan memotong stok, mencatat pembayaran, memposting jurnal dan menulis audit wajib |
| Event domain | Reaksi di dalam proses dan transaksi yang sama | Perubahan saldo memicu pemeriksaan stok minimum |
| Transactional outbox | Pekerjaan asinkron yang harus tetap ada setelah commit | Agregasi laporan, struk WhatsApp, notifikasi stok menipis, invalidasi cache |

Modul lain hanya boleh mengimpor ekspor publik dari `index.ts`, yaitu token facade, tipe input dan output, serta event.

```typescript
// Ditolak
import { InventoryOrmEntity } from '@pos/backend-inventory/internal';

// Diizinkan
import { INVENTORY_FACADE, type InventoryFacade } from '@pos/backend-inventory';

export interface InventoryFacade {
  reserve(input: ReserveStockInput): Promise<void>;
  consume(input: ConsumeStockInput): Promise<void>;
  release(input: ReleaseStockInput): Promise<void>;
}
```

Hanya modul pemilik yang boleh menulis datanya. `reporting` boleh membaca lintas modul melalui read model yang disetujui dan tetap tunduk pada RLS. Mekanisme event dan outbox dirinci di TDD 09.

## Transaksi lintas modul

Operasi yang menyentuh beberapa modul berjalan dalam satu Unit of Work.

```text
BEGIN
  set tenant context
  cek idempotency key
  simpan penjualan, pembayaran, mutasi stok, jurnal dan audit
  simpan event outbox
COMMIT
```

- `AsyncLocalStorage` membawa konteks transaksi. `EntityManager` tidak perlu dioper ke setiap method.
- Repository wajib memakai `EntityManager` dari konteks aktif. Repository global tidak boleh dipakai saat transaksi wajib aktif.
- Use case bersarang bergabung dengan transaksi berjalan jika kontraknya mensyaratkan.
- Konteks transaksi tidak dibawa ke worker. Worker membuka transaksi baru dengan tenant context yang sudah divalidasi.

Konkurensi, penguncian dan idempotensi dirinci di TDD 08.

## Shared kernel

Ekspor utama `@pos/backend-shared-kernel` hanya berisi abstraksi berikut. Helper atau aturan bisnis yang belum jelas pemiliknya tidak masuk ke sini.

```text
shared-kernel/
  domain/          entity, aggregate-root, value-object, domain-event, domain-error
  application/     unit-of-work, event-bus, clock, id-generator
  infrastructure/  transaction-context, request-context
```

API dan worker mendaftarkan `DatabaseModule` dari `@pos/backend-shared-kernel/database` di modul akar masing-masing. Jalur impor terpisah ini memuat adapter TypeORM, `TenantUnitOfWork` dan migrasi fondasi. Health check dan transaksi berbagi pool dalam satu proses. Koneksi dibuka pada penggunaan pertama.

## Request context

```typescript
interface RequestContext {
  requestId: string;
  correlationId: string;
  tenantId: string;
  outletId?: string;
  userId?: string;
  membershipId?: string;
  deviceId?: string;
  sessionId?: string;
  actorType: 'user' | 'employee' | 'system';
  timezone: string;
  businessDate: string;
}
```

Konteks dipakai untuk isolasi tenant, izin, audit, tracing, tanggal bisnis dan sinkronisasi. Identitas dan membership diambil dari sesi yang sudah diverifikasi, tidak dari body request.

## CQRS ringan

Create, update, delete, approve dan complete dimodelkan sebagai command. Detail, daftar, laporan dan dashboard dimodelkan sebagai query. Keduanya berada di aplikasi dan database yang sama. MVP tidak memakai framework CQRS khusus, event sourcing atau database baca terpisah.

## Penanganan error

```text
AppError
  DomainError
  ValidationError
  AuthorizationError
  NotFoundError
  ConflictError
  InfrastructureError
  ExternalServiceError
```

Setiap error memiliki kode stabil. Web dan mobile menentukan tindakan berdasarkan `error.code`, bukan teks pesan. Format respons dan pemetaan status HTTP dirinci di [TDD 05](05-rest-api.md).

```json
{
  "error": {
    "code": "INVENTORY_INSUFFICIENT_STOCK",
    "message": "Stok toko tidak mencukupi.",
    "details": { "requested": 10, "available": 5 }
  },
  "requestId": "uuid"
}
```

## Waktu dan tanggal bisnis

| Kolom | Arti |
|---|---|
| `created_at` | Waktu server mencatat data |
| `occurred_at` | Waktu kejadian di perangkat atau dunia nyata |
| `business_date` | Tanggal operasional untuk laporan dan shift |
| `posted_at` | Waktu posting ke buku besar |
| `synced_at` | Waktu data offline diterima server |

Contohnya, transaksi pukul 23.58 yang baru tersinkron keesokan harinya tetap masuk laporan pada `business_date` asalnya.

## Adapter layanan eksternal

Setiap layanan eksternal diakses melalui port di application modul pemiliknya. Infrastructure menyediakan adapter simulasi untuk development dan uji, serta adapter penyedia nyata saat dibutuhkan. Pemilihan adapter dilakukan lewat konfigurasi saat startup.

| Port | Modul | Adapter development |
|---|---|---|
| `PaymentGatewayPort` | `payment` | `FakePaymentGateway` |
| `MessagingPort` untuk WhatsApp dan SMS | `notification` | Menulis pesan ke log |
| `EmailPort` | `notification` | SMTP ke Mailpit |
| `PushPort` | `notification` | Menulis notifikasi ke log |
| `ObjectStoragePort` | `file-storage` | SeaweedFS dengan API S3 |

```typescript
export interface PaymentGatewayPort {
  createCharge(input: CreateChargeInput): Promise<ChargeResult>;
  getStatus(providerRef: string): Promise<ChargeStatus>;
  refund(input: GatewayRefundInput): Promise<RefundResult>;
  verifyWebhook(headers: Record<string, string>, rawBody: string): boolean;
  parseWebhook(rawBody: string): GatewayEvent;
}
```

- `FakePaymentGateway` membuat QR simulasi dan menyediakan endpoint khusus development untuk menandai pembayaran berhasil, gagal atau kedaluwarsa. Webhook simulasi dikirim melalui job agar alur pending, paid dan jurnal dapat diuji penuh.
- Webhook penyedia diterima di `POST /v1/payment/webhooks/{provider}`. Server memverifikasi tanda tangan dan memakai ID event penyedia sebagai kunci idempotensi.
- Tunai, QRIS merchant dan transfer dengan verifikasi manual sesuai [domain 09](../database/09-payments.md) tidak memerlukan payment gateway.
- Adapter penyedia nyata ditambahkan kemudian tanpa mengubah use case. Endpoint khusus development tidak terdaftar di lingkungan selain local dan test.

## Aturan dependensi

| Arah | Status |
|---|---|
| Domain → framework, ORM atau application | Ditolak |
| Application → infrastructure | Ditolak |
| Controller → repository | Ditolak |
| Modul → internal modul lain | Ditolak |
| Modul → ekspor publik modul lain | Diizinkan |
| Infrastructure → domain | Diizinkan |
| Reporting → read model yang disetujui | Diizinkan |
| Dependensi melingkar | Ditolak |

ESLint dan tes arsitektur di CI menegakkan aturan ini.

## AGENTS.md per modul

Setiap modul memiliki `AGENTS.md` yang dibuat saat scaffold modul. Isinya:

- Data yang dimiliki modul dan tautan ke dokumen domain terkait.
- Invariant bisnis yang wajib dijaga.
- Facade publik dan event yang diterbitkan atau dikonsumsi.
- Modul yang boleh dan tidak boleh diimpor.
- Perintah uji modul.

Dokumen ini merangkum dan menautkan sumber. Aturan yang sama tidak disalin dari dokumen domain. File tersebut mengikuti [aturan versi dokumen](../../AGENTS.md).

## Verifikasi saat implementasi

- Domain diuji dengan data di memori, tanpa NestJS dan database.
- Impor ke `internal` modul lain dan dependensi melingkar harus gagal di CI.
- Kegagalan di tengah Unit of Work membatalkan seluruh penulisan, termasuk event outbox.
- Repository yang dipanggil tanpa transaksi aktif pada operasi wajib harus ditolak.
- Setiap error API memiliki `error.code` yang terdaftar.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan 22 modul backend, struktur lapisan, komunikasi antarmodul, Unit of Work, request context, error, tanggal bisnis dan AGENTS.md per modul. |
| 0.2 | 17 Desember 2026 | Hapus field success dari contoh error sesuai TDD 05. |
| 0.3 | 17 Desember 2026 | Tambahkan port layanan eksternal dan adapter simulasi untuk development, termasuk payment gateway. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
| 1.1 | 17 Desember 2026 | Ganti adapter object storage development dari MinIO ke SeaweedFS karena MinIO tidak lagi menyediakan image publik. |
| 1.2 | 17 Desember 2026 | Catat Fastify sebagai HTTP adapter dan backend ESM. |
| 1.3 | 18 Desember 2026 | Pisahkan adapter database bersama dari ekspor utama shared kernel. |
| 1.4 | 21 Desember 2026 | Selaraskan istilah QRIS merchant dengan PAY-08. |
| 1.5 | 24 Desember 2026 | Tambahkan modul platform. |
