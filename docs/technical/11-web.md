# TDD 11 — Arsitektur web

Aktif v1.0 · 17 Desember 2026

Keputusan di dokumen ini sudah disepakati. Dashboard web memakai React dan Vite sesuai [stack teknologi](../tech-stack.md). Paket bersama mengacu ke [TDD 01](01-monorepo.md#kepemilikan-kode-bersama). Kontrak API mengacu ke [TDD 05](05-rest-api.md). Realtime mengacu ke [TDD 09](09-events.md#realtime-dashboard-dengan-sse).

## Pustaka

| Kebutuhan | Pilihan | Alasan |
|---|---|---|
| Routing | TanStack Router | Route dan parameter bertipe, loader dan pemisahan bundel per route |
| Server state | TanStack Query | Cache, retry, invalidasi dan sinkronisasi dengan petunjuk SSE |
| Client state | Zustand | Hanya untuk state UI lintas halaman, seperti outlet aktif dan preferensi tampilan |
| Form | React Hook Form + resolver Zod | Memakai skema dari `@pos/contracts` |
| Tabel | TanStack Table | Tabel besar, sort, filter dan pemilihan kolom |
| Grafik | Apache ECharts | Grafik dashboard dan laporan dengan performa baik di HP |
| Teks UI | i18next | Bahasa Indonesia sebagai default dan bahasa Inggris tersedia |
| Tanggal | date-fns dan `@date-fns/tz` | Zona waktu outlet dan tanggal bisnis |

## Struktur aplikasi

```text
apps/web/src/
  app/              # Bootstrap, provider, router
  routes/           # Halaman per route
  features/         # Satu folder per domain: sales, inventory, accounting, reporting, ...
    <domain>/
      api/          # Query dan mutation TanStack Query
      components/
      hooks/
  shared/           # Utilitas web lintas fitur
  realtime/         # Klien SSE dan pemetaan topik ke query key
```

Fitur tidak saling mengimpor folder internal. Komponen dasar diambil dari `@pos/ui-web`.

## Data dan state

- Semua data server diakses melalui `@pos/api-client` dan TanStack Query. Data server tidak disalin ke Zustand.
- Query key mengikuti format `[modul, resource, params]`. Petunjuk SSE dipetakan ke query key yang perlu dimuat ulang.
- Mutasi memakai `Idempotency-Key` dari api-client. Update optimistis hanya dipakai untuk data master, tidak untuk transaksi keuangan.
- Filter laporan disimpan di URL agar dapat dibagikan dan dibuka ulang.

## Autentikasi di browser

- Access token disimpan di memori. Refresh token berada di cookie `HttpOnly` sesuai [TDD 06](06-authentication.md#jenis-sesi).
- Saat halaman dimuat ulang, aplikasi memanggil refresh untuk mendapatkan access token baru.
- Pergantian usaha meminta token baru, menghapus cache TanStack Query dan menutup koneksi SSE lama.
- Menu dan tombol mengikuti `GET /v1/me/permissions`. Server tetap menjadi penentu akses.

## Tata letak dan perangkat

- Dashboard Owner dirancang mobile-first karena Owner sering memantau dari HP.
- Halaman back-office seperti katalog, pembelian dan pembukuan dioptimalkan untuk desktop dan tetap dapat dibuka di tablet.
- Indikator kelengkapan data dan waktu pembaruan terakhir tampil di dashboard sesuai NFR-11.

## Performa

| Target | Nilai |
|---|---|
| Ukuran JavaScript awal terkompresi | Di bawah 250 KB |
| Largest Contentful Paint dashboard di 4G | Di bawah 2,5 detik |
| Daftar lebih dari 200 baris | Virtualisasi |

Route dimuat terpisah. Pustaka grafik dimuat hanya di halaman yang memakainya.

## Keamanan

- Content Security Policy tanpa `unsafe-inline` untuk script.
- Konfigurasi publik saja yang masuk bundel. Variabel lingkungan memakai prefix `VITE_PUBLIC_`.
- HTML dari pengguna tidak dirender tanpa sanitasi.

## Verifikasi saat implementasi

- Pergantian usaha tidak menampilkan data cache usaha sebelumnya.
- Petunjuk SSE memuat ulang kartu dashboard terkait tanpa memuat ulang halaman.
- Halaman tetap berfungsi dengan polling saat SSE diblokir jaringan.
- Uji E2E alur utama Owner berjalan di Playwright sesuai [TDD 18](18-testing.md).

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan pustaka web, struktur fitur, pengelolaan data, autentikasi browser, tata letak, performa dan keamanan. |
| 1.0 | 17 Desember 2026 | Setujui dokumen dan sediakan bahasa Inggris sejak MVP. |
