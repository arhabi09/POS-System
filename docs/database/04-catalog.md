# 04 — Produk dan katalog

Draft v0.5 · 29 Desember 2026

Katalog mengelola identitas barang dan menu, varian, satuan, barcode, harga jual dan paket. Gunakan [konvensi database](conventions.md) dan kriteria penerimaan CAT-01 hingga CAT-04, POS-02 serta SaaS-05 di [PRD](../prd.md).

## Implementasi awal

- Katalog memakai tabel kategori, satuan, produk, varian, satuan varian dan barcode. Kombinasi atribut disimpan sebagai nama varian unik per produk. Sistem membuat UUID v7 di PostgreSQL. SKU manual dinormalisasi ke huruf kapital. SKU dan kode internal kosong diisi server. SKU tetap unik selama produk nonaktif.
- Kuota awal menghitung semua produk induk, termasuk produk nonaktif. Paket Starter membatasi 500 produk. Penulisan dikunci per tenant, memeriksa versi produk, lalu menyimpan semua perubahan dalam satu transaksi. Nonaktifkan varian lama tanpa menghapus ID. Saat modul transaksi tersedia, panggil `markVariantUsed` dalam transaksi pertama untuk mengunci jenis produk dan satuan dasar.
- `pricing.product_prices` menyimpan harga dasar per satuan varian dan aturan bertingkat dalam JSONB. Gunakan tanggal lokal usaha dan rentang tanggal inklusif. Utamakan outlet yang cocok, lalu grup pelanggan yang cocok, lalu ambang terbesar yang terpenuhi. Bila tidak ada aturan yang cocok, pakai harga dasar. Tolak periode bertumpuk untuk ambang dan cakupan identik. Perubahan tersimpan di `pricing.product_price_histories` yang hanya bisa ditambah oleh aplikasi. Dashboard pemilik menampilkan 100 perubahan terbaru.
- `GET /v1/catalog` membaca katalog usaha. `POST /v1/catalog/master` menyimpan satuan atau kategori, `POST /v1/catalog/products` menyimpan produk dan `POST /v1/catalog/quote` menghitung harga di server. Pemilik atau Admin dengan izin yang sesuai mengelola data. Harga outlet lain di luar akses pengguna tidak ditampilkan dan produk dengan aturan tersebut tidak boleh ditimpa. Hasil cek harga dibatasi 50 satuan, kecocokan barcode persis didahulukan.
- Impor XLSX hanya membuat produk baru, maksimal 500 produk per permintaan dalam batas body API. Buat kategori dan satuan sebelum impor. Gunakan satu baris per satuan dan tulis satuan dasar lebih dulu. Samakan Grup untuk semua varian satu produk dan nama varian untuk semua satuannya. Barcode pemasok dipisahkan koma. Kolom harga khusus mengikuti JSON hasil ekspor dengan ID outlet usaha asal. Kode ganda, format angka barcode, satuan tak dikenal dan kuota berlebih menghalangi konfirmasi.
- Rancangan 17 tabel di bawah tetap menjadi acuan pengembangan lanjutan. Merek, foto, atribut terpisah, pemasok, komponen paket, resep, stok, HPP dan transaksi belum ditangani oleh formulir ini. Katalog dibaca online. Pengiriman event sinkronisasi belum aktif.

## Identitas dan histori

Untuk CAT-02, simpan kode kemasan sebagai teks pada satuan varian. Pertahankan nol awal. Kode pemasok dan internal berbagi ruang keunikan dalam satu usaha. Periksa ulang di server saat menyimpan, termasuk ketika dua terminal memindai kode yang sama.

Setiap baris `pricing.product_price_histories` memiliki tepat satu pelaku, yaitu `changed_by` untuk akun web atau `changed_member` untuk keanggotaan kasir. Kunci asing gabungan memastikan keanggotaan berasal dari usaha yang sama. Pemicu `audit.price_change` mencatat anggota dan perangkat. Migrasi balik ditolak bila ada baris milik kasir tanpa akun web agar riwayat tidak kehilangan pelaku.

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
| `units` | Kode dan nama satuan, misalnya pcs, dus, g atau ml. `fractional` menandai satuan yang boleh dijual pecahan. Nilai kosong mengikuti kode satuan. |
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
- Izin pecahan ([CAT-02](../prd.md#produk-dan-katalog)) berlaku per satuan. Saat `fractional` kosong, satuan berat, volume dan panjang (KG, G, GR, ONS, L, LTR, ML, M, CM dan variannya) dianggap boleh, sedangkan kode lain tidak. Pilihan pemilik mengalahkan bawaan.
- Dukung daftar retail, grosir, reseller, member dan outlet. Ketersediaan fitur lintas outlet dan membership mengikuti [fase produk](../konsep-produk.md#11-usulan-pembagian-fase). Promo serta diskon transaksi dikelola Sales.
- Ekspor dan impor Excel harus mempertahankan kode sebagai teks. Pratinjau menunjukkan kesalahan per baris, termasuk SKU atau barcode duplikat, satuan tidak valid, perubahan kolom terkunci dan kelebihan kuota induk.

## Batas domain dan uji integrasi

Inventory menyimpan saldo, mutasi, batas minimum dan nilai persediaan. Purchasing mencatat harga beli. F&B mengelola resep, modifier dan produksi. Accounting membukukan jurnal. Katalog tidak menyimpan saldo stok atau HPP aktual.

1. Terima dua dus isi 40 pcs. Jual tiga pack isi lima dan dua pcs. Stok akhir varian adalah 63 pcs.
2. Jual paket sarapan Rp25.000 berisi kopi dengan biaya bahan Rp8.000, dua roti dengan total modal Rp6.000 dan air mineral Rp2.000. Harapkan HPP Rp16.000 dan laba kotor Rp9.000. Pastikan bahan roti tidak terpotong lagi.
3. Ubah harga lalu cetak ulang struk lama. Nominal tidak berubah. Tolak perubahan satuan dasar melalui formulir maupun impor setelah varian dipakai.

## Detail yang masih terbuka

Konfirmasi prioritas harga dan aturan kuota sementara di atas. Tentukan aturan migrasi sisa stok ke produk pengganti.

## Impor stok awal

Untuk SaaS-05, template Excel menambahkan kolom opsional Stok Toko, Stok Gudang dan HPP per unit. Pertahankan SKU dan barcode sebagai teks. Isi kuantitas dan biaya hanya pada baris satuan dasar varian aktif yang stoknya dilacak. Berkas lama tanpa tiga kolom tersebut masih diterima.

Owner mengonfirmasi produk baru dan saldo awal outlet terpilih dalam satu transaksi. Server mencari SKU hanya di produk yang baru dibuat, lalu memakai jalur mutasi `opening` dan jurnal persediaan. Duplikasi SKU, saldo ganda di lokasi yang sama atau kesalahan posting membatalkan transaksi. Pengiriman ulang berkas dengan SKU sama tidak menambah persediaan lagi.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Catat keputusan katalog, rancangan tabel, kuota induk, penguncian histori dan uji integrasi stok. |
| 0.2 | 18 Desember 2026 | Catat skema awal, kuota, prioritas harga, histori dan batas impor. |
| 0.3 | 22 Desember 2026 | Catat impor saldo awal Toko dan Gudang pada produk baru. |
| 0.4 | 24 Desember 2026 | Tambahkan izin jual pecahan pada satuan. |
| 0.5 | 29 Desember 2026 | Catat keunikan kode kemasan dan pelaku harga dari terminal. |
