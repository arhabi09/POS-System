# TDD 01 — Struktur monorepo

Aktif v1.2 · 24 Desember 2026

Keputusan struktur sudah disepakati. Pohon direktori dan perintah di bawah adalah target implementasi. Repositori saat ini masih dalam tahap dokumentasi. Lihat [indeks TDD](README.md), [stack teknologi](../tech-stack.md) dan [TDD 02](02-backend-architecture.md) untuk daftar modul backend.

Backend (`apps/api`, `apps/worker` dan `packages/backend/*`) memakai ESM (`"type": "module"`, `NodeNext`, impor berakhiran `.js`) dengan preset `@pos/typescript-config/nest.json`, karena NestJS 12 dan pg-boss 12 hanya tersedia sebagai ESM. Versi library ada di [stack teknologi](../tech-stack.md).

## Struktur target

```text
apps/
  api/                     # REST dan komposisi backend
  worker/                  # Proses NestJS standalone
  web/                     # Dashboard React
  admin/                   # Konsol pemantauan platform
  mobile/                  # Kasir React Native
packages/
  backend/                 # Direktori pengelompokan modul server
    core/
    catalog/
    inventory/
    sales/
    accounting/
    ...                    # 23 modul dirinci di TDD 02
  contracts/
  validators/
  constants/
  api-client/
  business-logic/
  design-tokens/
  ui-web/
  ui-mobile/
  testing/
tooling/
  eslint/
  typescript/
  prettier/
infrastructure/
  docker/
  scripts/
  deployment/
docs/
  database/
  technical/
.github/workflows/
.env.example
.gitignore
.npmrc
package.json
pnpm-workspace.yaml
pnpm-lock.yaml
turbo.json
README.md
```

Setiap aplikasi dan paket memiliki package.json sendiri dengan namespace `@pos/*`. Dependensi internal dideklarasikan dengan `workspace:*`. Gunakan satu lockfile di root. Daftarkan `apps/*`, `packages/*`, `packages/backend/*` dan `tooling/*` di workspace. Direktori pengelompokan backend tidak memiliki manifest sendiri. Contoh nama modul adalah `@pos/backend-sales`. Gunakan nama berbeda dari paket lintas platform.

## Batas aplikasi

API dan worker memakai modul yang sama dari `packages/backend/` melalui ekspor publiknya. Masing-masing merangkai dependensi saat startup. Aplikasi tidak saling mengimpor. Web, konsol dan mobile hanya mengakses server melalui kontrak API.

API menangani permintaan dan finalisasi transaksi. Worker menjalankan laporan terjadwal, ekspor, pengiriman pesan, impor, pemrosesan gambar, notifikasi, rekonsiliasi dan kalkulasi ulang HPP historis. PostgreSQL menyimpan pekerjaan persisten. Redis hanya digunakan untuk cache. Pembersihan cache tidak boleh menghilangkan pekerjaan. Rincian penguncian, retry dan deduplikasi dibahas di TDD 15.

## Kepemilikan kode bersama

| Paket | Isi dan batas |
|---|---|
| `@pos/contracts` | Skema Zod dan tipe request serta response per domain. Hindari ekspor entity database. |
| `@pos/validators` | Validasi dasar seperti telepon, SKU, nominal dan kuantitas yang dipakai kontrak |
| `@pos/constants` | Konstanta lintas aplikasi tanpa konfigurasi rahasia atau aturan tenant |
| `@pos/api-client` | HTTP, header autentikasi, timeout, error, koordinasi refresh token, ID korelasi dan idempotensi |
| `@pos/business-logic` | Fungsi murni untuk harga, diskon, pajak, pembulatan, konversi, resep dan kembalian. Input tarif, versi dan biaya diberikan pemanggil. Server memvalidasi hasil sebelum posting. |
| `@pos/design-tokens` | Warna semantik, tipografi, spasi, radius dan bayangan |
| `@pos/ui-web`, `@pos/ui-mobile` | Komponen khusus platform yang memakai token bersama |
| `@pos/testing` | Fixture dan utilitas uji. Hanya untuk pengembangan dan pengujian. |

## Aturan dependensi

- Paket tidak mengimpor aplikasi. Gunakan ekspor publik dan hindari akses langsung ke direktori internal paket lain.
- Klien tidak mengimpor paket backend. Paket bersama tidak membawa NestJS, TypeORM atau rahasia server ke bundel klien.
- Domain dan application mengikuti [Clean Architecture](../architecture.md#batas-dependensi). Fungsi perhitungan bersama bebas framework, database dan I/O.
- Tolak dependensi melingkar. Contoh arah yang diizinkan adalah mobile → api-client → contracts → validators. Web dan mobile tidak saling mengimpor komponen.
- Turborepo menjalankan tugas sesuai dependensi paket. Konfigurasi lint dan CI harus menangkap pelanggaran arah impor, termasuk ketika Git hooks lokal dilewati.

## Perintah root yang ditargetkan

| Perintah | Hasil |
|---|---|
| `pnpm install` | Pasang seluruh dependensi workspace |
| `pnpm infra:up`, `pnpm infra:down` | Mulai atau hentikan layanan Docker Compose lokal |
| `pnpm dev` | Jalankan empat aplikasi dalam mode pengembangan |
| `pnpm dev:api`, `pnpm dev:worker`, `pnpm dev:web`, `pnpm dev:admin`, `pnpm dev:mobile` | Jalankan aplikasi pilihan |
| `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` | Periksa kualitas, tipe, pengujian dan build |
| `pnpm db:migrate`, `pnpm db:rollback`, `pnpm db:seed` | Kelola migrasi dan data awal pada lingkungan tujuan |

## Konfigurasi dan verifikasi

Gunakan lingkungan local, test, staging dan production. Setiap aplikasi memiliki .env.example berisi contoh tanpa rahasia. Contoh root hanya untuk kebutuhan workspace dan infrastruktur lokal. Hanya konfigurasi publik yang boleh masuk bundel klien. Kelola versi paket bersama lewat Changesets, terpisah dari versi dokumen.

Saat implementasi, uji instalasi bersih dari lockfile, startup masing-masing aplikasi, kompilasi TypeScript strict dan kesetaraan hasil perhitungan web, mobile dan backend dengan fixture yang sama. Uji bahwa impor terlarang gagal di CI dan pekerjaan tertunda tetap ada setelah worker dimulai ulang.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan empat aplikasi, modul backend bersama, kontrak paket, lingkungan dan alur kerja monorepo. |
| 0.2 | 17 Desember 2026 | Tautkan rincian modul backend di TDD 02. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
| 1.1 | 17 Desember 2026 | Catat backend ESM. |
| 1.2 | 24 Desember 2026 | Tambahkan aplikasi konsol platform dan modul ke-23. |
