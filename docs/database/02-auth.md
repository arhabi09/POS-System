# 02 — Autentikasi dan otorisasi

Draft v0.12 · 30 Desember 2026

Dokumen ini melanjutkan [identitas dan membership](01-core.md). Desain mendukung peran kustom. Jadwal peluncurannya tetap mengikuti [fase produk](../konsep-produk.md#11-usulan-pembagian-fase).

## Target identitas HP

Ikat PIN pemilik pada keanggotaannya tanpa menambah staf atau mengubah peran. Pisahkan sesi pemantauan dari identitas terminal sesuai [TDD 06](../technical/06-authentication.md#target-autentikasi-hp-pemilik). Simpan pemberian akses HP per keanggotaan beserta bagian yang dipilih. Ketiadaan pemberian berarti tidak ada akses staf, termasuk Admin. Terapkan irisan dengan cakupan outlet dan izin operasi pada setiap permintaan termasuk ekspor. Catat pemberi, perubahan dan pencabutan di audit.

## Identitas dan login

| Kanal | Cara masuk | Batas akses |
|---|---|---|
| Dashboard | Email atau HP dengan kata sandi, atau Google Sign-In | Pilih usaha dan periksa membership aktif. MFA opsional bagi pengguna usaha, termasuk Owner. |
| POS | Akun global dengan metode yang sama saat online, atau kode karyawan dan PIN enam digit pada perangkat terdaftar | Perangkat terikat ke satu usaha, outlet dan terminal. Kasir lokal tidak memerlukan akun global. |
| Superadmin platform | Email, kata sandi dan MFA wajib | Identitas dan sesi terpisah dari pengguna usaha. Tidak mewarisi akses operasional tenant. |

Owner atau Admin berizin mendaftarkan perangkat secara online dan menetapkan usaha, outlet serta terminal. Setelah itu kasir masuk dengan identitas sendiri untuk membuka shift. Pergantian kasir mengakhiri akses kasir sebelumnya tanpa menghapus data yang belum terkirim.

Wajibkan autentikasi ulang untuk transfer kepemilikan, perubahan email dan reset MFA. Validasi kembali izin untuk tindakan tersebut. Login Google tidak menggantikan pemeriksaan membership.

## Sesi dan perangkat

- Gunakan Argon2id untuk hash kata sandi. Access token berupa JWT berlaku 15 menit. Refresh token opaque berlaku 30 hari dan dirotasi setiap kali digunakan.
- Dukung beberapa perangkat, daftar sesi, pencabutan per perangkat dan logout semua perangkat. Bedakan sesi akun, registrasi perangkat dan sesi kasir.
- Izin offline hanya berlaku untuk identitas dan izin yang sudah diverifikasi, maksimal 24 jam sejak validasi online terakhir. PIN lokal tidak memperpanjang batas tersebut. Sesudah batas, hentikan transaksi baru sampai validasi online berhasil.
- Saat tersambung kembali, periksa status perangkat, membership, izin dan langganan sebelum menerima transaksi baru. Pertahankan [antrean lama](../sinkronisasi-offline.md) untuk rekonsiliasi jika akses dicabut. Batas offline terpisah dari masa berlaku JWT untuk permintaan server.
- Catat login berhasil dan gagal, registrasi, pencabutan sesi, perubahan izin, autentikasi ulang dan persetujuan. Jangan menyimpan PIN, kata sandi, token mentah atau kode MFA dalam log.

## Izin per membership

Backend mengecek setiap permintaan terhadap usaha, outlet, tindakan dan objek tujuan. Gabungkan izin beberapa peran pada membership aktif. Owner dapat membuat peran kustom serta memberi atau mencabut izin individual per membership. Tolak akses yang tidak diberikan. Status Primary Owner dan Owner berasal dari domain 01 dan tidak dapat diperoleh melalui peran kustom.

| Peran | Izin operasional bawaan |
|---|---|
| Owner | Seluruh tindakan di bawah, pengelolaan staf dan langganan, posting jurnal dan penutupan periode. Transfer kepemilikan mengikuti aturan Primary Owner. |
| Admin | Membuat penjualan, membaca dan membuat produk, melihat modal, menyesuaikan stok, membuat pembelian, menjalankan void dan refund sesuai persetujuan. |
| Kasir | Membaca produk, membuat penjualan dan mengajukan koreksi. Harga modal disembunyikan. |
| Gudang | Membaca produk dan modal, menyesuaikan stok serta membuat pembelian. |
| Akuntan | Membaca produk, modal, pembukuan dan laporan laba. Posting dan rekonsiliasi memerlukan izin tambahan. |

Pisahkan izin menjalankan refund atau void dari persetujuan supervisor. Sesuai [POS-06](../prd.md), Owner atau supervisor berizin memasukkan PIN sendiri. Simpan pengaju, penyetuju, alasan, outlet dan referensi transaksi. Peran Admin saja tidak memberikan izin persetujuan. Hanya Owner yang boleh menyetujui aksinya sendiri dengan memasukkan ulang PIN. Catat persetujuan tersebut sebagai persetujuan sendiri. Penerapan teknis ada di [TDD 07](../technical/07-authorization.md).

Contoh peran kustom Supervisor Outlet mencakup `sales.create`, `sales.refund`, `sales.void`, `inventory.read`, `inventory.adjust`, `reports.sales` dan `shifts.close_others`. Akses terbatas ke outlet yang ditugaskan.

### Penjualan dan POS

Pisahkan izin membuat item insidental, mengubah harga, menyetujui perubahan harga, memberi insentif dan menutup paksa shift. Perubahan harga manual dan pelampauan limit kredit memerlukan persetujuan. Hanya Owner atau Admin berizin dapat menutup paksa shift. Persetujuan supervisor untuk insentif bersifat opsional. Persetujuan organisasi yang diwakili pembeli tetap wajib sesuai [aturan insentif](07-sales.md#insentif-pelanggan-langsung).

### Perpindahan internal Toko dan Gudang

Dalam cakupan outlet yang diizinkan, Owner, Admin, Kasir dan Gudang dapat melihat saldo kedua lokasi dan meminta barang. Owner dan Admin dapat mengirim, menerima dan menyesuaikan stok. Staf Gudang dapat mengirim dari Gudang, menerima pembelian dari supplier dan melakukan penyesuaian. Kasir dapat menerima kiriman di Toko tanpa izin mengirim dari Gudang, melihat modal atau menyesuaikan stok. Penerimaan di Toko memerlukan konfirmasi pihak Toko. Lihat [domain 05](05-inventory.md).

### Pembayaran dan kas

Owner, Admin dan Kasir dapat menerima pembayaran, mencatat kas masuk atau keluar dan melakukan setoran ke brankas. Kasir terbatas pada laci dan shift yang ditugaskan. Izin menerima pembayaran tidak otomatis memberi izin verifikasi. Terapkan [aturan per metode](09-payments.md#metode-akun-dan-verifikasi).

Owner dan Akuntan dapat melihat seluruh saldo bank. Admin memerlukan izin khusus. Owner dapat mendelegasikan transfer, rekonsiliasi, pencairan dan penyesuaian kepada Admin atau Akuntan serta penutupan harian kepada Admin. Staf Gudang tidak memperoleh izin pembayaran.

### Pembukuan

Mode tampilan tidak mengubah izin. Akuntan dapat membaca dan mengekspor laporan. Owner mengatur izin jurnal manual, penyesuaian, rekonsiliasi dan persetujuan. Transaksi rutin yang sah diposting otomatis. Hanya Owner dapat mengunci dan membuka kembali periode. Catat alasan, pelaku dan waktu pembukaan sesuai [domain 10](10-accounting.md).

### Pembelian dan supplier

Owner, Admin, Gudang dan Akuntan dapat melihat supplier dan harga modal. Owner, Admin dan Gudang dapat membuat pembelian serta menerima barang supplier. Hanya Owner yang secara bawaan dapat membayar supplier atau menyetujui PO dan retur. Owner dapat mendelegasikan pembayaran kepada Admin atau Akuntan serta persetujuan PO dan retur kepada Admin. Terapkan ambang nominal yang dikonfigurasi. Kasir tidak memperoleh izin pembelian dari hak menerima kiriman internal. Izin individual `purchasing.terminal` membuka Barang masuk di aplikasi kasir. Izin ini tidak termasuk peran bawaan selain Owner dan tidak membuka pembelian di dashboard. Lihat [domain 06](06-purchasing.md).

## Rancangan penyimpanan

Gunakan [konvensi database](conventions.md). Rincian kolom dan mekanisme proteksi berikut merupakan usulan implementasi.

| Tabel | Isi dan relasi utama |
|---|---|
| `user_credentials` | Akun global, hash kata sandi dan waktu perubahan |
| `user_identities` | Akun global dan pasangan unik provider serta subject dari penyedia identitas |
| `user_sessions` | Akun, perangkat, hash refresh token, keluarga rotasi, kedaluwarsa dan pencabutan |
| `user_mfa` | Akun, rahasia TOTP terenkripsi, waktu konfirmasi dan langkah waktu terakhir yang dipakai |
| `recovery_codes` | Akun, digest kode pemulihan dan waktu pemakaian |
| `trusted_devices` | Akun, hash token peramban tepercaya dan kedaluwarsa |
| `verification_tokens` | Tujuan verifikasi atau pemulihan, hash token, batas waktu dan waktu pemakaian |
| `devices` | Tenant, outlet, terminal, pendaftar dan status pencabutan |
| `device_sessions` | Perangkat, membership kasir, validasi online terakhir dan akhir sesi |
| `employee_pins` | Membership, hash PIN, waktu perubahan, jumlah kegagalan dan batas waktu pemblokiran |
| `roles` | Peran bawaan atau kustom dalam tenant |
| `permissions` | Katalog kode tindakan unik, misalnya `products.view_cost` |
| `role_permissions` | Pasangan peran dan izin yang unik |
| `membership_roles` | Pasangan membership dan peran dalam tenant yang sama |
| `membership_permission_overrides` | Satu keputusan allow atau deny per membership dan izin |
| `security_logs` | Peristiwa append-only dengan aktor, waktu, konteks usaha jika relevan, perangkat dan hasil |

Usulan prioritas izin adalah pembatasan sistem dan outlet, lalu penolakan individual, pemberian individual, kemudian gabungan peran. Batasi percobaan PIN dan uji penguncian setelah aplikasi dimulai ulang. Autentikasi superadmin dan verifikasi PIN offline ditetapkan di [TDD 06](../technical/06-authentication.md). Tabel akun dan sesi superadmin berada di schema `platform`, terpisah dari pengguna usaha, sesuai [TDD 23](../technical/23-platform-console.md#data).

## Uji penerimaan

1. Kasir tanpa HP masuk di perangkat terdaftar. Tolak kode yang sama dari outlet tanpa akses. Pastikan pergantian usaha tidak membawa izin lama.
2. Cabut satu sesi tanpa memutus sesi lain. Setelah logout semua perangkat, semua sesi akun ditolak saat validasi online. Tolak refresh token yang sudah dipakai.
3. Uji penjualan tunai sebelum dan sesudah batas 24 jam sesuai NFR-01. Pastikan struk lama bertahan dan pencabutan akses diterapkan ketika koneksi pulih.
4. Uji dua peran dengan penolakan individual. Pastikan izin kustom tidak dapat mengubah kepemilikan atau melampaui cakupan outlet.
5. Tolak refund tanpa PIN penyetuju yang sah. Periksa jejak audit sesuai NFR-04. Tolak login superadmin tanpa MFA dan transfer usaha tanpa autentikasi ulang.

Referensi untuk peninjauan keamanan meliputi [autentikasi OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html), [penyimpanan kata sandi](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) dan [otorisasi](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Dokumentasikan login, MFA, sesi, registrasi POS, izin, persetujuan dan audit keamanan. |
| 0.2 | 17 Desember 2026 | Tetapkan akses perpindahan stok per peran. |
| 0.3 | 17 Desember 2026 | Perinci izin pembelian dan pembayaran supplier. |
| 0.4 | 17 Desember 2026 | Perjelas izin kasir dan persetujuan insentif. |
| 0.5 | 17 Desember 2026 | Perinci izin verifikasi dan pengelolaan dana. |
| 0.6 | 17 Desember 2026 | Perjelas izin posting dan penguncian periode. |
| 0.7 | 17 Desember 2026 | Tautkan keputusan autentikasi superadmin dan PIN offline di TDD 06. |
| 0.8 | 17 Desember 2026 | Izinkan hanya Owner menyetujui aksinya sendiri dan tautkan TDD 07. |
| 0.9 | 24 Desember 2026 | Samakan tabel verifikasi dua langkah, kode pemulihan dan perangkat tepercaya dengan implementasi. |
| 0.10 | 24 Desember 2026 | Tautkan tabel akun dan sesi pengelola platform. |
| 0.11 | 29 Desember 2026 | Tambahkan izin barang masuk di aplikasi kasir. |
| 0.12 | 30 Desember 2026 | Rancang PIN pemilik dan cakupan akses HP per staf. |
