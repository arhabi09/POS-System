# 04 — Produk dan katalog

Draft v0.1 · 17 Desember 2026

Katalog mengelola identitas barang dan menu, varian, satuan, barcode, harga jual dan paket. Gunakan [konvensi database](conventions.md) dan kriteria penerimaan CAT-01 hingga CAT-04, POS-02 serta SaaS-05 di [PRD](../prd.md).

## Identitas dan histori

Setiap produk induk memiliki minimal satu varian, termasuk satu varian default untuk produk tanpa pilihan. Baris transaksi selalu mereferensikan `product_variant_id`. Produk dan varian memakai UUID v7. SKU varian dapat dibuat otomatis atau manual dan unik per tenant.

[Kuota langganan](03-subscription.md) dihitung per produk induk. Satu kaos dengan dua warna dan tiga ukuran memakai satu kuota meskipun memiliki enam SKU. Penambahan varian, satuan atau barcode tidak memakai kuota produk tambahan.

Setelah transaksi pertama, kunci tipe produk induk dan satuan dasar varian yang pernah ditransaksikan. Jika perlu perubahan, buat produk pengganti dan nonaktifkan produk lama. Histori dan retur tetap merujuk identitas asli. Simpan nama, satuan, faktor konversi dan harga saat transaksi agar perubahan katalog tidak mengubah struk lama.

## Jenis dan perilaku stok

| Tipe | Contoh | Perlakuan saat penjualan |
|---|---|---|
| `standard` | Air mineral | Kurangi stok varian terjual |
| `raw_material` | Susu UHT | Kurangi stok yang sama saat dijual langsung atau dipakai dalam resep |
| `composite` | Es kopi susu | Uraikan resep dan modifier ke bahan yang digunakan |
| `manufactured` | Roti hasil produksi | Kurangi stok roti. Bahan sudah dikonsumsi saat produksi |
| `service` | Jasa pemasangan | Tanpa mutasi fisik, biaya jasa opsional |
| `bundle` | Paket sarapan | Uraikan komponen sesuai tipe masing-masing, jumlahkan HPP komponen |

Atur fungsi produk melalui `is_sellable`, `is_purchasable`, `is_stock_tracked`, `is_recipe_ingredient` dan `is_active`. Produk dapat memiliki beberapa fungsi. Validasi kombinasi terhadap tipe agar jasa, racikan dan paket tidak memotong stok sendiri sekaligus stok komponen.

## Relasi utama

```mermaid
erDiagram
    CATEGORIES o|--o{ CATEGORIES : induk
    CATEGORIES ||--o{ PRODUCTS : mengelompokkan
    BRANDS o|--o{ PRODUCTS : merek
    PRODUCTS ||--|{ PRODUCT_VARIANTS : memiliki
    PRODUCTS ||--o{ PRODUCT_IMAGES : foto
    PRODUCT_VARIANTS ||--|{ PRODUCT_UNITS : tersedia
    UNITS ||--o{ PRODUCT_UNITS : satuan
    PRODUCT_UNITS ||--o{ PRODUCT_BARCODES : dipindai
    PRODUCT_UNITS ||--o{ PRODUCT_PRICES : harga
    PRICE_LISTS ||--o{ PRODUCT_PRICES : memuat
    PRODUCT_VARIANTS ||--o{ PRODUCT_SUPPLIERS : dipasok
    SUPPLIERS ||--o{ PRODUCT_SUPPLIERS : memasok
    PRODUCT_VARIANTS ||--o{ BUNDLE_ITEMS : paket
    PRODUCT_VARIANTS ||--o{ BUNDLE_ITEMS : komponen
```

## Rancangan 17 tabel

Terapkan batas tenant pada setiap relasi. Riwayat harga bersifat append-only. Kolom standar tidak diulang di sini.

| Tabel | Kolom dan aturan utama |
|---|---|
| `categories` | `name`, `parent_id` opsional untuk kategori bertingkat. Tolak siklus. |
| `brands` | `name`. Merek bersifat opsional pada produk. |
| `products` | `category_id`, `brand_id`, `name VARCHAR(255)`, `description TEXT`, `product_type` dan lima flag fungsi produk |
| `product_variants` | `product_id`, `sku VARCHAR(100)`, `name`, `base_unit_id`, `weight`, `length`, `width`, `height`, `is_default`, `is_active`. Unik pada pasangan tenant dan SKU. |
| `product_images` | Produk, URL, urutan dan penanda foto utama |
| `attributes` | Nama atribut dinamis, misalnya warna, ukuran atau bahan |
| `attribute_values` | Atribut dan pilihan nilainya |
| `product_attributes` | Produk dan atribut yang dipakai |
| `variant_attribute_values` | Varian dan pilihan per atribut. Kombinasi harus unik dalam produk, baik dibuat otomatis maupun manual. |
| `units` | Kode dan nama satuan, misalnya pcs, dus, g atau ml |
| `product_units` | Varian, satuan dan faktor positif ke satuan dasar. Faktor satuan dasar selalu 1. |
| `product_barcodes` | Referensi satuan varian, kode teks dan sumber internal atau supplier. Kode unik per tenant, termasuk nol di depan. |
| `price_lists` | Nama daftar, cakupan outlet atau golongan pelanggan, status |
| `product_prices` | Daftar harga, satuan varian, harga, minimum pembelian, awal dan akhir masa berlaku |
| `product_price_histories` | Harga lama dan baru, pelaku, waktu dan alasan perubahan |
| `product_suppliers` | Relasi banyak supplier per varian. Data supplier dan faktur dikelola Purchasing. |
| `bundle_items` | Varian paket, varian komponen, satuan dan jumlah positif. Tolak referensi melingkar. |

## Satuan, harga dan impor

- Simpan stok dalam satuan dasar per varian. Satu SKU dapat dijual per pcs, pack atau dus dengan harga dan beberapa barcode per satuan. Dukung kode supplier, pembuatan kode internal, cetak label, kamera dan scanner.
- Pilih harga yang berlaku untuk tanggal, satuan, outlet dan golongan pelanggan. Dalam satu daftar gunakan ambang tertinggi yang terpenuhi. Contoh harga satuan Rp20.000 untuk 1–9 pcs dan Rp18.000 mulai 10 pcs. Hitung ulang saat kuantitas turun.
- Dukung daftar retail, grosir, reseller, member dan outlet. Ketersediaan fitur lintas outlet dan membership mengikuti [fase produk](../konsep-produk.md#11-usulan-pembagian-fase). Promo serta diskon transaksi dikelola Sales.
- Ekspor dan impor Excel harus mempertahankan kode sebagai teks. Pratinjau menunjukkan kesalahan per baris, termasuk SKU atau barcode duplikat, satuan tidak valid, perubahan kolom terkunci dan kelebihan kuota induk.

## Batas domain dan uji integrasi

Inventory menyimpan saldo, mutasi, batas minimum dan nilai persediaan. Purchasing mencatat harga beli. F&B mengelola resep, modifier dan produksi. Accounting membukukan jurnal. Katalog tidak menyimpan saldo stok atau HPP aktual.

1. Terima dua dus isi 40 pcs. Jual tiga pack isi lima dan dua pcs. Stok akhir varian adalah 63 pcs.
2. Jual paket sarapan Rp25.000 berisi kopi dengan biaya bahan Rp8.000, dua roti dengan total modal Rp6.000 dan air mineral Rp2.000. Harapkan HPP Rp16.000 dan laba kotor Rp9.000. Pastikan bahan roti tidak terpotong lagi.
3. Ubah harga lalu cetak ulang struk lama. Nominal tidak berubah. Tolak perubahan satuan dasar melalui formulir maupun impor setelah varian dipakai.

## Detail yang masih terbuka

Tentukan prioritas bila harga outlet dan golongan pelanggan sama-sama berlaku, perlakuan produk nonaktif terhadap kuota dan aturan migrasi sisa stok ke produk pengganti.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Catat keputusan katalog, rancangan tabel, kuota induk, penguncian histori dan uji integrasi stok. |
