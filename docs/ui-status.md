# Status UI terhadap desain

Draft v0.35 · 30 Desember 2026

Dokumen ini memetakan setiap layar di berkas desain `POS.pen` (lihat [sumber desain UI](../AGENTS.md#sumber-desain-ui)) ke status fiturnya di kode per `main` 18 Desember 2026, setelah PR #17. Kebutuhan tetap di [PRD](prd.md) dan urutan modul di [roadmap](roadmap.md).

**Temuan utama:** hingga PR #17, layar web dan kasir dibangun tanpa mengikuti frame desain. Hanya token warna, radius dan font yang diambil dari `POS.pen`. Dashboard web berupa satu halaman kartu tanpa Sidebar, TopBar maupun rute per menu. Kasir Android berupa satu layar bergulir tanpa katalog grid, Cart Bar, sheet keranjang, keypad PIN maupun menu ☰. Semua layar yang fiturnya sudah ada perlu dirombak sebelum modul berikutnya.

Keterangan kolom **Fitur**: ✅ sudah ada di backend dan dapat dipakai, 🟡 sebagian, ❌ belum dibangun. Kolom **UI**: ✅ sesuai frame, ⚠️ ada tetapi belum sesuai desain, ❌ belum ada layar.

## HP pemilik

Halaman **POS Pemilik · HP** di POS.pen berisi rancangan terang dan gelap. Angka dan nama adalah contoh. Alur Android ada di `apps/mobile/src/owner/`, `app/index.tsx` dan layar kasir bersama. Gunakan [HP-01–09](prd.md#dashboard-usaha-di-android) untuk perilaku dan [peta fitur](aplikasi-hp-pemilik.md#pemetaan-fitur-dashboard-ke-hp) untuk urutan rilis.

| Frame | Cakupan | Kebutuhan |
|---|---|---|
| 00 | Selamat datang. Kelola usaha menuju 25, Siapkan kasir menuju Daftar perangkat 1–3 di POS Kasir · Ponsel, Daftar menuju pendaftaran | HP-01, SaaS-01 |
| 01–06 | Beranda, produk, laporan, untung rugi, arus kas dan Lainnya | HP-03–04, HP-08–09 |
| 07–12 | Transaksi, struk, jatuh tempo, stok, penjualan per jam dan berbagi | REP-01–05 |
| 13–18 | Offline dengan data, data sementara, usaha baru, memuat, gagal dan offline tanpa data | HP-05 |
| 19–24 | Pemberian akses, staf khusus stok, pencabutan, kunci bersama, buka kembali dan filter | HP-01–04 |
| 25–30 | Masuk, jenis usaha, paket, retail, makanan dan minuman, Jual dari dashboard langsung ke katalog | SaaS-01, SaaS-06–07, HP-03, HP-06 |
| 31–36 | Kasir Lite dan Starter offline, tutup hari, hitungan tertunda, status langganan dan staf pertama | NFR-01, HP-07, HP-09 |
| 37–42 | Akses awal staf, usaha campuran, ganti jenis usaha, pembayaran tersimpan, peralihan Lite dan produk terlaris | HP-02, HP-04, HP-06, SaaS-07, NFR-01 |
| 43 | Kuota perangkat penuh saat pembayaran pertama, keranjang dipertahankan | SaaS-07 |

### Hasil pemeriksaan Android

- Pada emulator Android, pemilik mendaftar lewat OTP, membuat toko Lite, menambah produk dan menjualnya dari Beranda. Katalog langsung terbuka. Setelah satu transaksi, pemakaian menjadi satu perangkat dan nol staf.
- Saat API tidak tersedia, Lite mempertahankan keranjang dan menonaktifkan pembayaran. Ketika API kembali, pesan hilang dan pembayaran aktif kembali. Beranda bisa menampilkan hasil terakhir selama sesi masih terbuka.
- Pemilik menutup hari tanpa menghitung, lalu mencatat kas lewat Lainnya. Setelah jenis usaha berubah ke F&B, menu, meja dan tiket muncul. Transaksi retail dan meja masuk ke laporan outlet yang sama.
- Dibanding frame 00, 01, 25–31 dan 33–35, katalog memakai komponen kasir bersama. Beranda menampilkan nominal pembanding. Sebagian kartu detail, formulir pengelolaan, grafik, ikon dan kondisi kuota penuh masih berbeda dari rancangan. Kuota penuh tampil sebagai pesan saat checkout. Tombol Google masih nonaktif.
- Uji integrasi mencakup pembatasan Admin dan kasir, pencabutan akses, ekspor, serta reservasi kuota dua HP. Simulasi tiga tanggal terpisah di PostgreSQL menghasilkan tiga shift belum dihitung. Shift hari berjalan dan shift usaha dengan staf aktif tetap terbuka. Uji operasi seminggu, penggunaan offline 24 jam, biometrik pada HP fisik, printer dan penyelesaian QRIS nyata masih perlu dilakukan.

## Dashboard web

Pada 12 frame autentikasi desktop di halaman **POS UMKM · Web Dashboard**, teks manfaat kini berbunyi “Kasir offline mulai paket Starter”. Teks di halaman masuk web sudah mengikuti NFR-01 dalam dua bahasa.

Pada frame Katalog · Produk dan Form produk, toko retail mendapat tombol **Pindai barcode**. Dialog memakai komponen bersama untuk kamera, input USB/manual, hasil cocok dan stok masuk. Form menampilkan kode per satuan dan stok awal opsional. Kontrol tambahan ini belum punya frame khusus di Pencil.

| Halaman desain | Frame | Fitur | UI | Catatan dan acuan kode |
|---|---|---|---|---|
| Web Dashboard | Shell: Sidebar, Sidebar Collapsed, TopBar, Mobile TopBar, Bottom Nav | — | ✅ | `apps/web/src/app/Shell.tsx`, rute per menu di `main.tsx`; pemilih tanggal statis "Hari ini", lonceng membuka pusat notifikasi |
| Web Dashboard | Auth — Masuk, Verifikasi OTP, Pilih Usaha, Undangan Staf | ✅ | ✅ | `apps/web/src/auth/pages.tsx`; OTP lewat email (bukan WhatsApp), Google segera hadir, `/lupa-sandi` memakai tata letak yang sama karena belum punya frame, undangan memakai kode dari email |
| Web Dashboard | Auth — MFA TOTP, Kode Pemulihan | ✅ | ✅ | `apps/web/src/auth/recovery.tsx`; tautan Bantuan menunggu halaman dukungan |
| Web Dashboard | Onboarding 1 Profil usaha, 2 Outlet & zona waktu | 🟡 | ✅ | `apps/web/src/onboarding/Wizard.tsx`; nomor HP dan email usaha segera hadir, zona waktu tetap WIB |
| Web Dashboard | Onboarding 3 Pajak | 🟡 | ✅ | Menyimpan tarif pajak dan layanan outlet; NPWP segera hadir |
| Web Dashboard | Onboarding 4 Bagan akun, 5 Saldo awal | 🟡 | ⚠️ | Langkah tampil sebagai segera hadir dan bisa dilewati; modul 5 |
| Web Dashboard | Onboarding 6 Impor produk | ✅ | ✅ | Mengarah ke impor Excel di Katalog dengan stok awal opsional untuk Owner |
| Web Dashboard | Onboarding 7 Undang staf, 8 Perangkat kasir | ✅ | ✅ | Undang per email dan peran; perangkat didaftarkan dari aplikasi kasir, kode pairing segera hadir |
| Web Dashboard | Beranda (desktop, mobile, memuat, kosong, offline, Admin), Sheet Lainnya | 🟡 | ✅ | `apps/web/src/app/home.tsx`; penjualan, transaksi, rata-rata, stok menipis, tren per jam dan metode bayar dari data yang ada; laba kotor, gross margin dan produk terlaris dari ringkasan server; laba bersih, piutang dan utang segera hadir |
| Web Dashboard | Executive Dashboard, Pusat notifikasi | ✅ | ⚠️ | `apps/web/src/reports/Reports.tsx`, grafik batang perbandingan dan notifikasi di halaman tersendiri |
| Penjualan | Daftar transaksi | ✅ | ✅ | `apps/web/src/sales/Sales.tsx`; tab Menunggu verifikasi, Tempo dan Direfund segera hadir; kolom pelanggan menunggu modul 3; shift, tutup paksa dan persetujuan selisih kas di halaman yang sama (belum ada di frame) |
| Penjualan | Detail transaksi | ✅ | ✅ | Halaman `/penjualan/:id` (`apps/web/src/sales/Detail.tsx`); kartu Stok dan Jurnal belum ada, Kirim WhatsApp dan Cetak ulang segera hadir, Refund dari aplikasi kasir |
| Penjualan | Refund 1–3 | 🟡 | ❌ | Retur dari kasir. Refund nontunai di Kas & Bank memakai formulir ringkas dengan persetujuan supervisor untuk ganti rekening. |
| Penjualan | Verifikasi pembayaran, Piutang tempo | 🟡 | ⚠️ | Owner dapat melaporkan penerimaan setelah keranjang batal. Antrean memuat tinjauan QRIS dan pilihan refund atau deposit. Verifikasi mutasi tetap manual. |
| Pelanggan | Daftar, detail, jatuh tempo, duplikat | 🟡 | ⚠️ | Pencarian, profil, limit, setoran deposit, alokasi ke faktur dan riwayat tersedia di web. Owner dapat mengekspor dan menganonimkan profil. Pelunasan tunai melalui API. |
| Pengaturan | Daftarkan, ganti dan nonaktifkan QRIS | 🟡 | ⚠️ | Unggah atau pindai, PIN Owner, rekening lewat isian teks. |
| Katalog | Produk, Form produk, Kategori, Daftar harga, Cetak label barcode | ✅ | ⚠️ | Di dalam shell dengan gaya desain (`apps/web/src/legacy.css`): judul, kartu metrik, tab bergaris bawah, kontrol 40 px; tata letak tabel per frame belum dibangun ulang; centang "Boleh dijual pecahan" di tab Satuan belum ada di frame |
| Katalog | Promosi | 🟡 | ⚠️ | Owner mengatur beli X gratis Y per varian dan satuan, periode tanggal dan kombinasi diskon. |
| Katalog | Editor paket | ✅ | ⚠️ | Komponen diatur lewat F&B → Menu & Resep setelah varian dibuat di Katalog. |
| F&B | Menu & resep, Order produksi, Produksi multi-hasil, Editor denah meja, Status meja, Analisis menu | ✅ | ⚠️ | Tab resep, produksi, meja dan analisis. Formulir produksi langsung dan denah berbasis kartu. |
| Persediaan | Ringkasan stok, Kartu stok, Transfer internal, Penyesuaian stok | ✅ | ⚠️ | Di dalam shell dengan gaya desain; outlet mengikuti TopBar; tabel per frame belum dibangun ulang |
| Persediaan | Opname 1–3 | 🟡 | ⚠️ | Hitung dan setujui ada; hitung buta belum menyembunyikan saldo |
| Persediaan | Pusat konflik stok | 🟡 | ❌ | Antrean tinjau `stock_short` ada di layar Penjualan (PR #17) |
| Pembelian | Penerimaan, Pemasok, Detail pemasok, Utang usaha, Retur, Bandingkan harga, Saran restock | 🟡 | ⚠️ | Tujuh tampilan di `/pembelian`. Form penerimaan bertahap, histori harga berupa tabel, retur per baris, target restock dari aturan stok outlet. Kartu stok menampilkan jenis mutasi, ID jurnal dan koreksi HPP. Kolom Tanggal terima beserta peringatannya belum ada di frame `Pembelian · Penerimaan barang — Desktop`. |
| Kas & Bank | Akun keuangan, Kas masuk/keluar, Transfer & setoran, Rekonsiliasi bank, Tutup hari | 🟡 | ⚠️ | Desktop dengan data uji. Riwayat menampilkan pengajuan kas. Transfer terbatas ke brankas. Pencocokan manual, pencairan dan refund metode asal di Rekonsiliasi. Ekspor PDF dan Excel memakai rekap yang sama. |
| Pembukuan | Semua 13 frame | ✅ | ⚠️ | Modul 5 memakai tab ringkas, tabel responsif dan pembanding otomatis. Jadwal dijalankan lewat Periode. |
| Laporan | Katalog, Penampil, Laporan terjadwal | 🟡 | ⚠️ | Kartu responsif dan tabel bergulir horizontal di HP. Laporan terjadwal nonaktif sampai fase 2 |
| Aktivitas & Audit | Log aktivitas, Aturan peringatan, Tinjau peringatan | 🟡 | ⚠️ | Log harga, refund dan privasi, ambang refund serta tinjauan Owner. Detail di bawah tabel. Aturan lain segera hadir |
| Perangkat | Daftar perangkat | ✅ | ✅ | `apps/web/src/devices/Devices.tsx`; versi aplikasi dari status perangkat; cabut perangkat dengan dialog konfirmasi |
| Perangkat | Detail perangkat | 🟡 | ❌ | |
| Perangkat | Selesaikan konflik | 🟡 | ✅ | Antrean tinjau di halaman Perangkat dengan alasan penolakan, nomor struk dan nominal; catatan lewat dialog |
| Staf & Akses | Anggota, Detail anggota | ✅ | ✅ | `apps/web/src/app/team.tsx`; undang, kasir lokal dan detail akses lewat dialog; email atau label kasir lokal di bawah nama; pemilik mengisi sendiri PIN baru kasir karena PIN sementara lewat WhatsApp belum ada; login terakhir dan daftar undangan menunggu data API |
| Staf & Akses | Matriks peran & izin | 🟡 | ❌ | Peran bawaan dan izin individual ada |
| Staf & Akses | Editor peran kustom | ❌ | ❌ | |
| Pengaturan | Profil usaha & outlet | 🟡 | ✅ | `apps/web/src/app/pages.tsx`; owner mengubah nama usaha, jenis usaha dan nama outlet, tambah outlet; keterangan di bawah jenis usaha belum ada di frame; logo, NPWP, No. HP, alamat dan navigasi samping Pengaturan segera hadir |
| Pengaturan | Pajak & pembayaran, Kebijakan & persetujuan | 🟡 | ⚠️ | Dipindah ke Pengaturan (`apps/web/src/settings/Checkout.tsx`); dirombak penuh di tahap Pengaturan |
| Pengaturan | Tampilan | ✅ | ✅ | Kartu Tampilan dengan pengalih bahasa dan tema; `/preferences` dialihkan ke Pengaturan |
| Pengaturan | Profil & keamanan | ✅ | ✅ | `apps/web/src/settings/Security.tsx`; satu bagian di halaman Pengaturan karena navigasi samping belum ada. Verifikasi dua langkah disarankan, bukan wajib. Kata sandi minimal 12 karakter. Pengaktifan meminta kata sandi dulu. Kartu PIN pemilik belum ada di frame |
| Pengaturan | Template struk, Ambang notifikasi | ❌ | ❌ | |
| Langganan | Langganan | ✅ | ⚠️ | Frame Langganan desktop terang dan gelap memakai empat kartu paket publik sesuai persetujuan, kuota penyimpanan, siklus, voucher, add-on dan PDF. Saat Free aktif, tampilkan status dan riwayat tanpa kontrol penagihan. Onboarding 2 hanya menawarkan paket publik. Kartu bertumpuk di HP. Konfirmasi platform terpisah, pembayaran online belum tersedia. |
| Konfirmasi aksi sensitif | Web · Cabut perangkat, Keluar dari semua perangkat | ✅ | ✅ | Cabut perangkat dan tutup paksa memakai dialog `Confirm`; keluar dari semua perangkat memakai konfirmasi peramban |

## Kasir Android

Pada Jual — Katalog + cart bar (ponsel), pemindai kamera dan kolom pencarian menerima barcode. Sheet tambahan untuk kode asing dan tambah produk retail memakai komponen kasir yang ada. Desain tablet masih memakai tata letak bersama. Uji kamera dan pemindai USB fisik masih diperlukan.

Desain memiliki varian ponsel (360×800) dan tablet. Aplikasi saat ini hanya punya satu tata letak untuk semua ukuran. Kasir tidak memakai bottom nav; navigasi layar lain lewat ikon menu ☰ di Top bar. Desain tidak menggambar isi menu ☰ untuk ponsel, sehingga panel kanan berisi layar Lainnya, shift dan pengaturan (`apps/mobile/src/ui/overlays.tsx`).

| Halaman desain | Frame | Fitur | UI | Catatan dan acuan kode |
|---|---|---|---|---|
| POS Kasir · Ponsel/Tablet | Daftar perangkat 1 Masuk, 2 Outlet & terminal, 3 Berhasil | ✅ | ✅ ponsel | `apps/mobile/src/device/Register.tsx`; Masuk dengan Google "segera hadir", kode T-xx diturunkan dari urutan terminal; langkah kedua mengikuti teks frame Auth web karena belum punya frame kasir |
| POS Kasir · Ponsel/Tablet | Login kasir, Terkunci, EN | ✅ | ✅ ponsel | `apps/mobile/src/device/PinLogin.tsx`; "Minta Owner membuka kunci" segera hadir |
| POS Kasir · Ponsel/Tablet | Kunci masa berlaku offline | ✅ | ✅ ponsel | `apps/mobile/src/device/OfflineLock.tsx` |
| POS Kasir · Ponsel/Tablet | Buka shift, Serah terima shift, Tutup shift, Kas masuk & keluar | ✅ | ✅ ponsel | `apps/mobile/src/shift`; pemberitahuan shift yang ditutup dari dashboard belum ada di frame; alasan selisih tersimpan di server, foto nota segera hadir, kas seharusnya tampil setelah hitungan disimpan, sedangkan frame hanya menggambarkan langkah hasil; Hitung ulang, Void, Refund dan Kasbon ditambahkan sesuai POS-01 |
| Jual (Ponsel) / Jual (Tablet) | Katalog + cart bar / Layar utama | ✅ | ✅ ponsel | `apps/mobile/src/sell/SellScreen.tsx`; grid dari katalog lokal, ikon produk generik karena katalog belum menyimpan gambar |
| Jual | Sheet keranjang | ✅ | ✅ ponsel | `apps/mobile/src/sell/CartSheet.tsx`; jenis pesanan dan catatan segera hadir; isian jumlah dan nominal (`QuantityForm.tsx`) belum ada di frame |
| Jual (Tablet) | Pilih varian & satuan | ✅ | ⚠️ | Satuan dipilih dari hasil pencarian |
| Jual | Modifier / Modifier F&B | ✅ | ⚠️ | Pilihan modifier di panel pesanan F&B dengan perhitungan kapasitas. |
| Jual | Persetujuan supervisor / Stok habis, butuh persetujuan | ✅ | ✅ ponsel | `apps/mobile/src/sales/Approval.tsx`; supervisor mengetik kode karena daftar penyetuju belum tersedia di perangkat |
| Jual (Tablet) | Stok Toko menipis, minta dari Gudang | ✅ | ⚠️ | PR #13, #15 |
| Jual (Tablet) | Harga manual & item bebas | 🟡 | ⚠️ | Ubah harga berizin dan jasa insidental tanpa stok melalui panel Jasa & penyerahan. |
| Jual (Tablet) | Diskon transaksi & pelanggan | 🟡 | ❌ | Diskon transaksi ada di logika tanpa layar; pelanggan belum |
| Jual (Tablet) | Parkir keranjang | ✅ | ⚠️ | PR #15 |
| Jual | F&B — Denah meja, Jenis pesanan, Bill terbuka, Pisah bill | ✅ | ⚠️ | Panel bawah pada ponsel dan tablet, disembunyikan untuk usaha retail. Meja online, pembayaran tunai dan cetak melalui Android. |
| Jual | Bayar — Tunai | ✅ | ✅ ponsel | `apps/mobile/src/sell/PayScreen.tsx`; EDC belum tersedia di kasir |
| Jual | Bayar — QRIS merchant, Campuran, Tempo, Kasbon, Transfer & uang muka | 🟡 | ⚠️ | Campuran tunai dan transfer atau QRIS. QRIS diuji pada emulator ponsel dan tablet. Prabayar tunai penuh dan penyerahan bertahap melalui panel kasir saat online. |
| Jual dan Pengaturan | Insentif langsung | 🟡 | ⚠️ | Aturan di web. Panel kasir untuk insentif tunai atau transfer pada penjualan tunai dengan bukti dan persetujuan sesuai aturan. |
| Jual | Bayar — Berhasil (printer gagal) | 🟡 | ✅ ponsel | Bagikan, cetak dan ulangi pengiriman dari antrean |
| Jual (Tablet) | Pratinjau struk 58 & 80 mm | 🟡 | ⚠️ | Ukuran dipilih bergantian dalam satu panel |
| Lainnya | Riwayat transaksi shift | 🟡 | ✅ ponsel | `apps/mobile/src/more/History.tsx`; status kirim dari outbox lokal, bagikan ulang menggantikan cetak ulang |
| Lainnya | Refund & tukar | 🟡 | ✅ ponsel | `apps/mobile/src/more/RefundScreen.tsx`; Pengganti dari keranjang aktif, persetujuan supervisor dan selisih tunai online; pilihan kondisi per baris (layak jual, rusak, dikonsumsi, belum dibuat) dan pengatur jumlah belum ada di frame |
| Lainnya | Refund — Offline | ✅ | ✅ ponsel | Coba lagi mengarahkan kasir masuk ulang online |
| Lainnya | Stok — Cek & minta, Terima transfer | ✅ | ✅ ponsel | `apps/mobile/src/more/Stock.tsx`; daftar dari katalog lokal, detail Toko/Gudang, minta dan terima per barang di sheet |
| Lainnya | Barang masuk | ✅ | Tanpa frame | `apps/mobile/src/more/Receive.tsx`; isi dari `Pembelian · Penerimaan barang — Desktop`, susunan dari `Stok — Terima transfer — Ponsel`. Faktur tanpa barang, pencocokan dokumen, utang dan retur tetap di dashboard |
| Lainnya | Pusat sinkron | 🟡 | ✅ ponsel | `apps/mobile/src/more/SyncCenter.tsx`; cadangan terenkripsi dan pulihkan segera hadir |
| Lainnya | Pengaturan — Umum | 🟡 | ✅ ponsel | `apps/mobile/src/shell/Settings.tsx`; pilih ukuran struk dan printer |
| Lainnya | Pengaturan — Printer, laci & pemindai | 🟡 | ⚠️ | Bluetooth, USB, tes laci dan barcode di satu panel. Uji perangkat fisik tertunda |
| Lainnya | Update wajib | ❌ | ❌ | |
| Konfirmasi aksi sensitif | Kasir · Void transaksi, Persetujuan refund & tukar | ✅ | ⚠️ | |
| Konfirmasi aksi sensitif | Kasir · Kosongkan keranjang | 🟡 | ❌ | Hapus baris ada, tanpa dialog |

## Konsol platform

`POS.pen` belum memiliki frame untuk konsol. Layar memakai komponen dashboard yang sudah ada dan perlu dicocokkan ulang bila frame-nya dibuat.

| Layar | Fitur | UI | Acuan kode dan komponen |
|---|---|---|---|
| Masuk, pasang autentikator dan verifikasi | ✅ | Tanpa frame | `apps/admin/src/SignIn.tsx`; mengikuti frame Auth tanpa panel merek |
| Ringkasan | ✅ | Tanpa frame | `apps/admin/src/pages/Overview.tsx`; kartu angka dan pil status halaman Perangkat |
| Toko dan detail toko | ✅ | Tanpa frame | `apps/admin/src/pages/Shops.tsx`; komponen tabel dashboard dan dialog konfirmasi Free khusus pemilik platform |
| Perangkat | ✅ | Tanpa frame | `apps/admin/src/pages/Devices.tsx`; mengikuti frame Perangkat · Daftar perangkat |
| Server | ✅ | Tanpa frame | `apps/admin/src/pages/Server.tsx` |
| Pengguna, staf, akses dan penyimpanan | ✅ | Tanpa frame | `apps/admin/src/pages/Operations.tsx` mengikuti tabel dan dialog Staf · Anggota |
| Langganan, tagihan, promo dan indikator SaaS | ✅ | Tanpa frame | Kartu dan isian Langganan dengan grafik toko baru dan konfirmasi pemilik |
| Aktivitas, keamanan, audit, request, error, job, sinkronisasi dan riwayat server | ✅ | Tanpa frame | Saringan dan tabel Audit · Log aktivitas dengan kolom teknis terbatas |
| Pengaturan platform | ✅ | Tanpa frame | Formulir Pengaturan, retensi dan penerimaan laporan. Menu ponsel membuka daftar halaman tambahan. |

Kerangkanya memakai ukuran Sidebar, TopBar dan Bottom Nav. Tabel digeser mendatar di HP, sama seperti dashboard. Bahasa Inggris tidak disediakan.

## Lintas layar

| Halaman desain | Isi | Status |
|---|---|---|
| Design System | Token, komponen dasar | Token ✅ lewat `extract-pen.ts`; komponen web (`packages/ui-web`) dan mobile (`packages/ui-mobile`) belum mengikuti komponen desain |
| State data | Panel kosong, memuat, galat, offline per modul | ❌ belum dipakai di layar mana pun |
| English QA | Varian EN | 🟡 teks dua bahasa ada di layar yang dibangun; tata letak belum sesuai |

## Urutan perombakan

1. Kasir Android: kerangka Top bar dan menu ☰, daftar perangkat, login PIN, shift, Jual dengan katalog, Cart Bar dan sheet, bayar tunai dan berhasil, lalu layar Lainnya. Varian tablet menyusul.
2. Dashboard web: kerangka Sidebar, TopBar, Bottom Nav dan rute, lalu Auth dan onboarding, Beranda, Penjualan, Katalog, Persediaan, Perangkat, Staf & Akses dan Pengaturan.
3. Komponen State data dan dialog konfirmasi aksi sensitif dipakai di layar yang dirombak.

Perbarui kolom UI menjadi ✅ setiap kali layar dicocokkan dengan frame-nya sesuai aturan di `AGENTS.md`.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Petakan semua frame POS.pen ke status fitur dan UI setelah PR #17. |
| 0.2 | 18 Desember 2026 | Kerangka kasir, daftar perangkat, login PIN, kunci offline, layar shift dan pengaturan ponsel sesuai frame. |
| 0.3 | 18 Desember 2026 | Layar Jual, sheet keranjang, persetujuan supervisor, bayar tunai dan berhasil ponsel sesuai frame. |
| 0.4 | 18 Desember 2026 | Riwayat, refund, stok dan pusat sinkron ponsel sesuai frame. |
| 0.5 | 18 Desember 2026 | Kerangka dashboard web, Auth dan onboarding sesuai frame; menu modul berikutnya tampil sebagai segera hadir. |
| 0.6 | 18 Desember 2026 | Beranda web sesuai frame dengan KPI dari data penjualan, stok dan perangkat. |
| 0.7 | 18 Desember 2026 | Transaksi, shift, perangkat dan antrean tinjau web sesuai frame; pengaturan kasir pindah ke Pengaturan. |
| 0.8 | 18 Desember 2026 | Katalog dan Persediaan memakai gaya desain di dalam shell. |
| 0.9 | 18 Desember 2026 | Staf & Akses, Tampilan dan dialog konfirmasi web sesuai frame. |
| 0.10 | 19 Desember 2026 | Detail transaksi, laba kotor, produk terlaris dan versi aplikasi perangkat tersambung ke API. |
| 0.11 | 19 Desember 2026 | Alasan selisih shift, ubah nama usaha dan outlet, serta email anggota tersambung ke API. |
| 0.12 | 21 Desember 2026 | Catat cakupan UI pembayaran dan pelanggan. |
| 0.13 | 21 Desember 2026 | Hubungkan lima tampilan Kas & Bank, promosi, tukar barang, QRIS campuran dan tinjauan kelebihan bayar. |
| 0.14 | 21 Desember 2026 | Catat alur jasa, prabayar, insentif, deposit, QRIS setelah batal dan persetujuan refund. |
| 0.15 | 22 Desember 2026 | Catat tujuh layar pembelian dan tautan jurnal di kartu stok. |
| 0.16 | 22 Desember 2026 | Catat layar pembukuan dan selisih dari desain. |
| 0.17 | 22 Desember 2026 | Catat layar web dan kasir Modul 6 beserta perbedaan tampilan. |
| 0.18 | 22 Desember 2026 | Catat dashboard, notifikasi, katalog dan penampil laporan modul 7. |
| 0.19 | 22 Desember 2026 | Catat halaman Langganan dan pratinjau stok awal Excel. |
| 0.20 | 22 Desember 2026 | Perbarui status audit, privasi profil dan printer. |
| 0.21 | 22 Desember 2026 | Catat persetujuan selisih kas, alasan penolakan event dan pemberitahuan shift yang ditutup dari dashboard. |
| 0.22 | 23 Desember 2026 | Perbarui tutup shift dan serah terima: hitungan buta dan rekap per metode. |
| 0.23 | 23 Desember 2026 | Catat pilihan kondisi retur di layar Refund & tukar. |
| 0.24 | 23 Desember 2026 | Catat tanggal terima di form penerimaan dan koreksi HPP di kartu stok. |
| 0.25 | 24 Desember 2026 | Catat isian jumlah pecahan di kasir dan centang satuan di Katalog. |
| 0.26 | 24 Desember 2026 | Catat pilihan jenis usaha di Pengaturan dan F&B yang disembunyikan untuk retail. |
| 0.27 | 24 Desember 2026 | Catat layar verifikasi dua langkah, lupa kata sandi, Profil & keamanan dan reset PIN. |
| 0.28 | 24 Desember 2026 | Catat layar konsol platform yang belum memiliki frame. |
| 0.29 | 29 Desember 2026 | Catat pilihan paket publik, tampilan Free dan konfirmasi CMS. |
| 0.30 | 29 Desember 2026 | Petakan halaman operasi CMS ke komponen dashboard dan navigasi ponsel. |
| 0.31 | 29 Desember 2026 | Catat tambahan kontrol pemindai retail dan status kode belum dikenal. |
| 0.32 | 29 Desember 2026 | Catat layar Barang masuk di kasir yang belum memiliki frame. |
| 0.33 | 30 Desember 2026 | Petakan desain HP pemilik dan bedakan dari implementasi Android. |
| 0.34 | 30 Desember 2026 | Tambahkan Selamat datang, ganti aktivasi dengan katalog dan tampilkan kondisi kuota penuh. |
| 0.35 | 30 Desember 2026 | Catat alur Android yang sudah diuji, batas pengujian dan teks paket di web. |
