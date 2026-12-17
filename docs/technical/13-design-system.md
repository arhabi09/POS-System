# TDD 13 — Sistem desain

Aktif v1.0 · 17 Desember 2026

Keputusan di dokumen ini sudah disepakati. Paket token dan komponen mengacu ke [TDD 01](01-monorepo.md#kepemilikan-kode-bersama). Bahasa dan tema mengikuti NFR-06 di [PRD](../prd.md).

## Token

`@pos/design-tokens` menyimpan token dalam TypeScript dan menghasilkan CSS variable untuk web serta objek tema untuk mobile.

| Kelompok | Contoh |
|---|---|
| Warna semantik | `bg.surface`, `text.primary`, `action.primary`, `status.success`, `status.warning`, `status.danger`, `status.offline` |
| Tipografi | Skala `xs` sampai `3xl`, angka tabular untuk nominal |
| Spasi | Skala kelipatan 4 px |
| Radius dan bayangan | `sm`, `md`, `lg` |
| Gerak | Durasi singkat dan opsi kurangi gerakan |

Komponen hanya memakai token semantik, bukan nilai warna langsung. Setiap token warna memiliki nilai terang dan gelap.

## Tema

Web dan mobile menyediakan tema terang, gelap dan ikuti sistem sejak MVP. Pilihan tema disimpan per pengguna di dashboard dan per perangkat di aplikasi kasir. Grafik, badge status, banner offline dan struk pratinjau memiliki varian gelap. Struk cetak selalu memakai format hitam di atas putih.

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

- Bahasa Indonesia menjadi default dan bahasa Inggris tersedia sejak MVP. Pengguna memilih bahasa di profil dashboard, dan kasir memilih bahasa di perangkat.
- Bahasa struk dan pesan ke pelanggan mengikuti pengaturan usaha, terpisah dari bahasa antarmuka.
- Format angka, mata uang dan tanggal mengikuti bahasa aktif. Nilai Rupiah tetap tanpa desimal di tampilan.
- Tata letak memberi ruang untuk teks bahasa Inggris atau Indonesia yang lebih panjang tanpa terpotong.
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
| 1.0 | 17 Desember 2026 | Setujui dokumen serta tetapkan tema gelap dan bahasa Inggris sejak MVP. |
