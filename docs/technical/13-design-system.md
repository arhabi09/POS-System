# TDD 13 — Sistem desain

Draft v0.1 · 17 Desember 2026

Dokumen ini berisi usulan yang menunggu persetujuan. Paket token dan komponen mengacu ke [TDD 01](01-monorepo.md#kepemilikan-kode-bersama). Antarmuka berbahasa Indonesia sesuai NFR-06 di [PRD](../prd.md).

## Token

`@pos/design-tokens` menyimpan token dalam TypeScript dan menghasilkan CSS variable untuk web serta objek tema untuk mobile.

| Kelompok | Contoh |
|---|---|
| Warna semantik | `bg.surface`, `text.primary`, `action.primary`, `status.success`, `status.warning`, `status.danger`, `status.offline` |
| Tipografi | Skala `xs` sampai `3xl`, angka tabular untuk nominal |
| Spasi | Skala kelipatan 4 px |
| Radius dan bayangan | `sm`, `md`, `lg` |
| Gerak | Durasi singkat dan opsi kurangi gerakan |

Komponen hanya memakai token semantik, bukan nilai warna langsung. Tema gelap disiapkan melalui token yang sama.

## Implementasi per platform

| Platform | Pendekatan |
|---|---|
| Web (`@pos/ui-web`) | Tailwind CSS yang membaca CSS variable token dan primitive Radix UI untuk aksesibilitas |
| Mobile (`@pos/ui-mobile`) | StyleSheet React Native dengan objek tema dari token |

## Komponen inti

| Web | Mobile |
|---|---|
| Button, Input, Select, DatePicker, Form, Table, Modal, Toast, Tabs, EmptyState | Button, Input, NumericKeypad, ProductCard, CartItem, PaymentButton, ShiftBadge, SyncStatusBar |
| MoneyText, QuantityText, StatusBadge, DataFreshness | MoneyText, QuantityText, StatusBadge, OfflineBanner |

`MoneyText` dan `QuantityText` menerima string desimal dan memformatnya dengan locale `id-ID`, misalnya `Rp12.500`. Komponen tidak mengubah nilai menjadi number.

## Prinsip antarmuka kasir

- Target sentuh minimal 48 dp.
- Total dan tombol bayar selalu terlihat di layar keranjang.
- Status offline dan jumlah transaksi tertunda selalu tampil sesuai NFR-09.
- Aksi berisiko seperti void dan refund memakai konfirmasi dan alasan.
- Kontras teks memenuhi WCAG 2.2 AA.

## Penulisan teks

- Semua teks melalui kunci terjemahan. Teks tidak ditulis langsung di komponen.
- Bahasa Indonesia baku yang ringkas. Istilah akuntansi disertai penjelasan sederhana di mode tampilan pemilik usaha.
- Pesan error dari server ditampilkan berdasarkan `error.code`.

## Dokumentasi komponen

Komponen web didokumentasikan dengan Storybook beserta pemeriksaan aksesibilitas otomatis. Komponen mobile memakai halaman katalog komponen di build development.

## Verifikasi saat implementasi

- Pemeriksaan kontras token warna berjalan di CI.
- `MoneyText` menampilkan nilai yang sama untuk string desimal di web dan mobile.
- Storybook tidak memiliki pelanggaran aksesibilitas kritis.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Usulkan token semantik, implementasi per platform, komponen inti, prinsip kasir dan dokumentasi komponen. |
