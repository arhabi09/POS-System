# Desain database POS UMKM

Draft v0.13 · 17 Desember 2026

Gunakan [konvensi database](conventions.md) untuk setiap domain. [PRD](../prd.md) menjadi acuan kebutuhan, sedangkan [arsitektur backend](../architecture.md) menjelaskan isolasi data dan transaksi lintas modul.

## Batas usaha

Satu tenant mewakili satu usaha. Membership menghubungkan pengguna dengan usaha. Langganan, katalog produk, pelanggan, supplier, daftar akun dan periode akuntansi berada dalam lingkup usaha. Outlet menaungi gudang, terminal kasir dan shift.

Skema mendukung beberapa outlet per usaha dan beberapa gudang per outlet. MVP menyediakan satu outlet dengan lokasi Toko dan Gudang dalam satu gudang valuasi. Hindari batas unik pada tenant yang menghalangi penambahan outlet kelak.

## Urutan desain

Seluruh 12 domain memiliki rancangan konseptual. Detail skema fisik akan dibahas dalam desain teknis.

| Urutan | Domain | Fokus |
|---|---|---|
| 01 | [Core, tenant dan pengguna](01-core.md) | Identitas, membership, outlet dan siklus hidup akses |
| 02 | [Autentikasi dan otorisasi](02-auth.md) | Kredensial, sesi, peran dan izin |
| 03 | [Langganan dan penagihan](03-subscription.md) | Paket, tagihan dan masa aktif |
| 04 | [Produk dan katalog](04-catalog.md) | SKU, varian, satuan dan harga |
| 05 | [Inventori dan gudang](05-inventory.md) | Mutasi, opname dan penilaian stok |
| 06 | [Pembelian dan supplier](06-purchasing.md) | Penerimaan, faktur, utang dan retur |
| 07 | [Penjualan dan POS](07-sales.md) | Terminal, shift, struk dan retur |
| 08 | [F&B dan produksi](08-fnb.md) | Resep, modifier dan hasil produksi |
| 09 | [Pembayaran dan kas](09-payments.md) | Alokasi pembayaran, laci dan rekonsiliasi |
| 10 | [Akuntansi dan buku besar](10-accounting.md) | Akun, jurnal dan periode |
| 11 | [Audit dan sinkronisasi offline](11-audit-sync.md) | Riwayat, deduplikasi dan konflik |
| 12 | [Pelaporan](12-reporting.md) | [Katalog 106 laporan](report-catalog.md), KPI dan sumber angka |

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Catat hierarki usaha dan urutan desain 12 domain. |
| 0.2 | 17 Desember 2026 | Tambahkan rancangan core, tenant dan pengguna. |
| 0.3 | 17 Desember 2026 | Tautkan desain autentikasi dan otorisasi. |
| 0.4 | 17 Desember 2026 | Tautkan domain 03. |
| 0.5 | 17 Desember 2026 | Tautkan domain 04. |
| 0.6 | 17 Desember 2026 | Perjelas lokasi stok MVP dan tautkan domain 05. |
| 0.7 | 17 Desember 2026 | Tautkan domain 06. |
| 0.8 | 17 Desember 2026 | Tautkan domain 07. |
| 0.9 | 17 Desember 2026 | Tautkan domain 08. |
| 0.10 | 17 Desember 2026 | Tautkan domain 09. |
| 0.11 | 17 Desember 2026 | Tautkan domain 10. |
| 0.12 | 17 Desember 2026 | Tautkan domain 11. |
| 0.13 | 17 Desember 2026 | Lengkapi indeks 12 domain. |
