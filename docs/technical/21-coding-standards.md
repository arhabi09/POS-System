# TDD 21 — Standar kode

Aktif v1.0 · 17 Desember 2026

Keputusan di dokumen ini sudah disepakati. Tooling ESLint, Prettier, Husky dan Commitlint mengacu ke [stack teknologi](../tech-stack.md). Aturan dependensi mengacu ke [TDD 01](01-monorepo.md#aturan-dependensi) dan [TDD 02](02-backend-architecture.md#aturan-dependensi).

## Penamaan

| Objek | Aturan | Contoh |
|---|---|---|
| Berkas | kebab-case dengan sufiks peran | `complete-sale.use-case.ts`, `product.orm-entity.ts` |
| Kelas, tipe dan interface | PascalCase tanpa awalan `I` | `InventoryFacade` |
| Fungsi dan variabel | camelCase | `calculateCartTotal` |
| Konstanta global | UPPER_SNAKE_CASE | `MAX_SYNC_BATCH` |
| Komponen React | PascalCase | `CartItem.tsx` |
| Kode error | UPPER_SNAKE_CASE dengan awalan modul | `INVENTORY_INSUFFICIENT_STOCK` |
| Kode izin dan event | Sesuai [TDD 07](07-authorization.md#kode-izin) dan [TDD 09](09-events.md#nama-dan-format) | `sales.refund` |

Nama domain memakai istilah bahasa Inggris di kode. Teks antarmuka memakai bahasa Indonesia melalui kunci terjemahan.

## TypeScript

- `strict`, `noUncheckedIndexedAccess` dan `exactOptionalPropertyTypes` aktif.
- `any` dilarang. Gunakan `unknown` lalu validasi.
- Non-null assertion `!` dilarang di luar entity TypeORM.
- Ekspor publik paket memiliki tipe kembalian eksplisit.
- Enum TypeScript tidak dipakai. Gunakan union string literal atau objek `as const`.

## Angka dan waktu

- Nominal, kuantitas dan persentase memakai decimal.js. Operasi aritmetika dengan `number` dilarang untuk nilai tersebut. Lint menandai pelanggaran yang dapat dideteksi.
- Nilai desimal melintasi API sebagai string sesuai [TDD 05](05-rest-api.md#format-respons).
- Waktu disimpan dan dikirim dalam UTC. Konversi ke zona waktu outlet memakai date-fns dan `@date-fns/tz`.
- `new Date()` tidak dipanggil langsung di domain dan application. Gunakan port `Clock` dari shared-kernel.

## Error dan log

- Lempar error turunan `AppError` dengan kode stabil. Jangan melempar string atau `Error` biasa dari domain.
- Jangan menelan error. Error yang ditangkap harus ditangani, diterjemahkan atau dilempar ulang dengan konteks.
- Log memakai logger terstruktur, bukan `console`.

## Lint dan format

- typescript-eslint dengan konfigurasi strict dan type-checked.
- dependency-cruiser menegakkan batas paket, lapisan dan modul.
- Prettier dengan lebar baris 100, petik tunggal dan trailing comma.
- Aturan lint tidak dimatikan per baris tanpa komentar alasan.

## Komentar dan dokumentasi

- Komentar menjelaskan alasan, bukan mengulang isi kode.
- Aturan bisnis yang tidak terlihat dari kode diberi rujukan ID kebutuhan, misalnya `// INV-02`.
- `AGENTS.md` modul diperbarui dalam PR yang sama ketika facade, event, izin atau invariant berubah.

## Review kode

- PR dijaga kecil, idealnya di bawah 400 baris perubahan di luar berkas hasil generate.
- Daftar periksa review: kebenaran aturan bisnis, tenant dan izin, idempotensi, transaksi dan lock, uji, kontrak API, log tanpa data sensitif, serta dokumentasi.
- Perubahan pada migrasi, RLS, autentikasi, otorisasi dan akuntansi memerlukan review dari pemilik kode terkait.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan penamaan, aturan TypeScript, angka dan waktu, error, lint, komentar dan review kode. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
