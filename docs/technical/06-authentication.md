# TDD 06 — Autentikasi

Aktif v1.8 · 30 Desember 2026

Keputusan di dokumen ini sudah disepakati. Kebijakan autentikasi, masa berlaku token, batas offline 24 jam dan daftar tabel mengacu ke [domain 02](../database/02-auth.md). Dokumen ini menjabarkan implementasinya, termasuk verifikasi PIN offline dan penyimpanan autentikasi superadmin. Penetapan tenant mengikuti [TDD 04](04-multi-tenancy.md).

## Target autentikasi HP pemilik

Untuk [HP-01 dan HP-02](../prd.md#dashboard-usaha-di-android), buat sesi akun Android yang dapat diperpanjang dan dicabut dari daftar sesi. Pertahankan MFA. Rotasi token penyegaran melalui jalur aplikasi dan lindungi kredensial dengan Android Keystore. PIN atau biometrik membuka kunci lokal selama sesi sah. Pisahkan sesi ini dari sesi pendaftaran HP toko. Untuk HP-03, validasi sesi pemilik, peran, usaha, outlet dan hak paket di server. Terbitkan otorisasi jual terikat perangkat secara otomatis tanpa meminta PIN kasir atau login ulang saat sesi sah. Perangkat baru perlu koneksi saat pembayaran pertama untuk memeriksa kuota. Penjualan offline berikutnya memerlukan otorisasi offline yang sah. PIN staf hanya membuka bagian yang diizinkan setelah pemeriksaan keanggotaan, perangkat, outlet dan izin di server.

Pada validasi terminal, periksa [hak paket](../database/03-subscription.md#paket-dan-harga) sebelum menerbitkan paket PIN offline. Cabut salinan lama saat hak hilang. Gangguan jaringan tidak sama dengan sesi kedaluwarsa.

## Sesi HP pribadi

Android mengirim `X-Mobile-Session: personal` saat masuk, verifikasi MFA atau daftar melalui jalur Kelola usaha. Token penyegaran memakai konteks terpisah dari cookie web. Aplikasi merotasinya melalui `POST /v1/mobile/refresh`. Hanya pilihan ingat perangkat yang menyimpan token di penyimpanan terenkripsi. Untuk membukanya kembali, gunakan autentikasi perangkat atau biometrik kuat pada Android 11 ke atas dan validasi sesi ke server.

Untuk staf, server membatasi jalur sesi pribadi dan memeriksa bagian yang diberikan pada setiap permintaan ringkasan. Sesi kasir berkode PIN mengirim identitas perangkat saat meminta ringkasan. Keduanya memakai izin dan outlet anggota yang masih berlaku. Izin dashboard tidak memberikan hak mengekspor laporan.

Di Jual, perangkat menandatangani tantangan satu kali. Server memeriksa kepemilikan, outlet dan hak jual melalui `mobile/sell`. Pembaruan melalui `mobile/renew` memerlukan sesi pemilik dan sesi perangkat yang sama. `mobile/checkout` memeriksa paket dan mereservasi kuota selama 15 menit sebelum pembayaran pertama. Kembali dari pembayaran melepaskan reservasi. Pencatatan penjualan atau pembayaran meja mengaktifkan perangkat dalam transaksi basis data yang sama.

## Implementasi dashboard saat ini

Dashboard mendukung pendaftaran email dengan OTP, login kata sandi, rotasi sesi, daftar perangkat, pencabutan sesi dan logout. API memisahkan audience `pos-onboarding` dan `pos-tenant`. Access token berlaku 15 menit. Cookie refresh memuat ID akun dan sesi, nomor generasi dan MAC. Server menyimpan hash, menerima generasi sebelumnya selama 10 detik untuk permintaan bersamaan dan mencabut sesi bila mendeteksi pemakaian ulang di luar toleransi. Sesi berakhir setelah 30 hari.

Redis menyimpan batas percobaan dan digest OTP. Tiap operasi terautentikasi memeriksa sesi di PostgreSQL dengan `app.user_id` lokal transaksi. Implementasi awal belum memakai denylist Redis. Production memerlukan `AUTH_PRIVATE_KEY` (Ed25519 PKCS#8 DER dalam base64), `AUTH_SECRET` acak minimal 32 karakter, `SMTP_URL`, `SMTP_FROM`, `MFA_ENCRYPTION_KEY` dan `TRUST_PROXY`. Semua replika harus memakai kunci yang sama. Rotasi JWKS, login Google atau nomor HP, sesi superadmin dan persetujuan supervisor masih berupa rancangan.

## Kata sandi dan verifikasi dua langkah

- Pemulihan memakai kode enam digit lewat email yang berlaku 10 menit. Kode pemulihan dan kode verifikasi pendaftaran tidak dapat saling dipakai. Pemulihan mengakhiri semua sesi dan menghapus perangkat tepercaya, tetapi tidak mematikan verifikasi dua langkah.
- Mengganti kata sandi memerlukan kata sandi lama. Sesi yang dipakai tetap berjalan dan sesi lain berakhir. Lima kata sandi lama yang salah menunda percobaan selama 10 menit.
- Verifikasi dua langkah bersifat opsional sesuai [domain 02](../database/02-auth.md#identitas-dan-login). Pengaktifan memerlukan kata sandi dan satu kode autentikator, lalu menampilkan sepuluh kode pemulihan sekali. Mematikannya memerlukan kata sandi serta kode autentikator atau kode pemulihan.
- Setelah kata sandi benar, server menerbitkan tiket acak lima menit, bukan sesi. Lima kode salah menghanguskan tiket. Satu akun dibatasi sepuluh percobaan per jam. Satu kode autentikator tidak dapat dipakai dua kali.
- Pengguna web dapat mempercayai peramban selama 30 hari melalui cookie `__Host-pos-trust`. Database hanya menyimpan hash token. Aplikasi kasir selalu meminta langkah kedua.
- Rahasia autentikator dienkripsi AES-256-GCM dengan `MFA_ENCRYPTION_KEY`, 32 byte dalam hex, dan terikat ke ID akun. Simpan kunci ini tetap. Bila hilang, kode autentikator dan kode pemulihan tidak dapat diperiksa.
- Pemilik mendapat email saat kata sandi atau verifikasi dua langkah berubah.

## Alamat klien

Batas percobaan memerlukan alamat pengunjung yang benar. `TRUST_PROXY` berisi IP atau CIDR proxy HTTPS di depan API, atau `none` bila tidak ada proxy. Production menolak mulai tanpa nilai ini. `X-Forwarded-For` hanya dibaca dari alamat tersebut. Jangan mengisi rentang yang dapat dijangkau pengunjung.

## Implementasi kasir Android

- Login pengelola melalui `POST /v1/identity/login` dengan `X-Client-Platform: android` menghasilkan sesi akun 15 menit di memori tanpa cookie refresh. Pemilik membuat membership kasir lokal tanpa akun global melalui `POST /v1/identity/cashiers`. Peran awal Kasir hanya berlaku pada outlet yang dipilih.
- Pemilik atau Admin dengan izin eksplisit `devices.manage` dapat melihat, menghubungkan dan mencabut perangkat pada outlet yang diizinkan. `POST /v1/identity/devices` menerima `oid`, nama `terminal` dan `publicKey`. Server membuat atau memakai kembali terminal bernama sama yang tidak terhubung. Batas perangkat mengikuti [matriks paket](../database/03-subscription.md#paket-dan-harga).
- Di bawah `/v1/identity/devices/{id}`, `POST /challenge` menerbitkan nonce sekali pakai selama 60 detik. `POST /token` memeriksa tanda tangan, kode dan PIN sekaligus. `GET /v1/identity/cashier` memvalidasi JWT, perangkat, sesi, keanggotaan, izin penjualan, outlet dan paket. Sesi aktif lama berakhir saat kasir baru masuk. `POST /v1/identity/cashier/lock` mengakhiri sesi online dan `POST /v1/identity/devices/revoke` mencabut perangkat.
- Paket bertanda tangan hanya diberikan untuk kasir yang baru lolos PIN online. Kunci verifikasi disimpan saat perangkat terhubung. Login offline hanya dicoba jika permintaan challenge gagal terhubung. Penolakan server tidak dialihkan ke verifikasi lokal. Lima kegagalan offline memerlukan validasi online, termasuk setelah aplikasi ditutup. Reboot perangkat juga mewajibkan validasi online. Rincian penyimpanan ada di [TDD 12](12-mobile.md#penyimpanan-terminal-android).
- Aplikasi mengunci saat masuk latar belakang, setelah 15 menit atau saat batas offline tercapai. Aplikasi memeriksa koneksi setiap 30 detik saat sesi kasir terbuka. Saat koneksi kembali, kasir offline harus memvalidasi ulang. Penguncian lokal tetap berlaku jika permintaan penutupan sesi gagal. JWT yang belum dicabut server dapat bertahan sampai kedaluwarsa. Belum ada transaksi atau antrean offline pada tahap ini.

## Jenis sesi

| Sesi | Pemakai | Token | Penyimpanan klien |
|---|---|---|---|
| Akun | Pengguna dashboard dan akun global di POS | Access JWT dan refresh token opaque | Web: refresh di cookie `HttpOnly; Secure; SameSite=Strict`, access di memori. Mobile: `expo-secure-store`. |
| Perangkat | Perangkat POS terdaftar | Key pair perangkat | Keychain atau Keystore |
| Kasir | Kasir yang membuka shift | Access JWT dari kredensial perangkat dan membership kasir | Memori dan catatan validasi online terakhir |

Superadmin memakai token opaque di cookie tersendiri, domain `admin.<domain>` dan tabel `platform.sessions` sendiri. API tenant menolak sesi superadmin, dan API admin menolak token tenant.

## JWT

```json
{
  "iss": "pos-api",
  "aud": "pos-tenant",
  "sub": "<userId atau membershipId>",
  "sid": "<sessionId>",
  "tid": "<tenantId>",
  "mid": "<membershipId>",
  "did": "<deviceId, khusus POS>",
  "oid": "<outletId, khusus POS>",
  "typ": "account | cashier",
  "iat": 0,
  "exp": 0
}
```

- Token ditandatangani dengan EdDSA (Ed25519). HS256 tidak dipakai.
- Rotasi kunci memakai `kid` dan JWKS internal. Kunci lama tetap diterima sampai token terakhir yang ditandatanganinya kedaluwarsa.
- Izin tidak dimasukkan ke JWT. Guard membaca izin dari cache Redis per membership. Perubahan peran atau izin menghapus cache tersebut.
- Satu token hanya berlaku untuk satu tenant.

## Refresh dan pencabutan

- Refresh token disimpan sebagai hash bersama `family_id`.
- Refresh token lama yang dipakai ulang mencabut seluruh family dan mewajibkan login ulang.
- Token lama masih diterima selama 10 detik setelah rotasi dan menghasilkan pasangan token yang sama. Toleransi ini menangani dua refresh bersamaan. `@pos/api-client` hanya menjalankan satu refresh pada satu waktu.
- Pencabutan sesi atau logout semua perangkat memasukkan `sid` ke denylist Redis selama sisa masa berlaku access token. Guard memeriksa denylist pada setiap request.

## Login dashboard

| Metode | Implementasi |
|---|---|
| Email atau HP dengan kata sandi | Argon2id dengan baseline OWASP `m=19MiB, t=2, p=1`, diukur ulang di server production |
| Google Sign-In | Server memverifikasi issuer, audience dan nonce ID token. Penautan ke `user_identities` memerlukan email yang sudah diverifikasi Google. |
| OTP verifikasi | 6 digit, berlaku 10 menit, maksimal 5 percobaan, dikirim melalui email atau WhatsApp |
| MFA pengguna | TOTP RFC 6238 dan 10 recovery code sekali pakai. Rahasia TOTP dienkripsi dengan kunci dari secret manager. |

- Pesan kegagalan login sama untuk akun tidak ditemukan dan kata sandi salah.
- Rate limit berlaku per IP dan per akun. Setelah 5 kegagalan, jeda bertambah bertahap. Akun tidak dikunci permanen.
- Request web yang membawa cookie refresh wajib menyertakan `X-CSRF-Token` dengan pola double-submit.

## Registrasi perangkat POS

```text
1. Owner atau Admin berizin login di perangkat, lalu memilih outlet dan terminal.
2. Perangkat membuat key pair Ed25519 di secure storage.
3. POST /v1/identity/devices { publicKey, outletId, registerId, deviceInfo }
4. Server menyimpan public key dan mengembalikan deviceId.
5. Perangkat meminta token dengan menandatangani challenge:
   POST /v1/identity/devices/{id}/token { challenge, signature }
```

Private key tidak pernah meninggalkan perangkat. Perangkat yang dicabut tidak dapat meminta token baru, tetapi antrean lama tetap dapat dikirim untuk rekonsiliasi sesuai domain 02. Server mencocokkan `X-Device-Id` dengan klaim `did`.

## PIN kasir

Saat online, server memverifikasi hash Argon2id di `employee_pins`. Lima kegagalan mengunci PIN selama 15 menit. Status penguncian disimpan di database. PIN baru yang berulang atau berurutan ditolak, sedangkan PIN lama tetap berlaku. Hanya pemilik yang dapat mengganti PIN kasir. Penggantian membuka kunci dan mengakhiri sesi kasir. Perangkat yang sedang offline masih menerima PIN lama sampai paketnya habis dalam 24 jam.

Saat offline, perangkat memakai paket verifikasi offline.

- Untuk paket yang mendukung offline, server mengirim paket untuk kasir di outlet tersebut setiap validasi online berhasil. Isinya `membershipId`, hash PIN dengan salt per perangkat, izin dan `validUntil` 24 jam sejak validasi.
- Hash PIN di paket memakai Argon2id dengan parameter yang sesuai untuk perangkat kasir.
- Server menandatangani paket. Perangkat menolak paket yang tanda tangannya tidak valid.
- Paket disimpan di SQLite terenkripsi dengan kunci dari Keystore, dirinci di TDD 12.
- Perangkat menghitung kegagalan PIN. Lima kegagalan mengunci kasir di perangkat sampai validasi online berikutnya.
- Setelah `validUntil`, transaksi baru ditolak. PIN lokal tidak memperpanjang batas tersebut.
- Saat koneksi pulih, server memeriksa setiap transaksi offline terhadap status membership pada waktu transaksi.

Risiko yang diterima: PIN enam digit dapat ditebak jika database perangkat berhasil diekstrak dan didekripsi. Enkripsi lokal, salt per perangkat dan masa berlaku 24 jam membatasi risiko tersebut.

## Persetujuan supervisor

- `POST /v1/identity/approvals` menerima PIN penyetuju dan konteks aksi.
- Server mengembalikan approval token yang berlaku 2 menit untuk satu aksi dan satu objek. Aksi bisnis seperti refund, void dan perubahan harga wajib menyertakan token tersebut.
- Saat offline, perangkat memverifikasi penyetuju dengan paket offline penyetuju. Server memvalidasi ulang persetujuan saat sinkronisasi.

## Superadmin

Identitas pemilik tunggal wajib cocok pada pemeriksaan kata sandi, penukaran tiket TOTP dan setiap permintaan bersesi. Lihat [konfigurasi konsol](23-platform-console.md#akses-free).

- Login memakai email, kata sandi dan TOTP wajib. Passkey WebAuthn direncanakan menyusul sebagai metode utama.
- Sesi berakhir setelah 30 menit tidak aktif dan paling lama 8 jam.
- Akses dapat dibatasi ke allowlist IP atau VPN.
- Login, kegagalan login, pembukaan detail toko serta penerbitan dan penonaktifan akun dicatat di `security_logs`. Alur lengkapnya ada di [TDD 23](23-platform-console.md#masuk-dan-sesi).

## Data yang tidak boleh dicatat

Kata sandi, PIN, token mentah, kode OTP atau MFA, recovery code dan private key tidak boleh masuk log. Logger menerapkan redaction, dirinci di TDD 17.

## Verifikasi saat implementasi

- Refresh token yang dipakai ulang setelah toleransi mencabut seluruh family.
- Sesi yang dicabut ditolak pada request berikutnya, tanpa menunggu token kedaluwarsa.
- Token tenant ditolak di API admin, dan token superadmin ditolak di API tenant.
- Perangkat yang dicabut tidak mendapat token baru.
- Paket offline yang diubah ditolak, dan paket kedaluwarsa menghentikan transaksi baru.
- Penguncian PIN bertahan setelah aplikasi dimulai ulang, baik online maupun offline.
- Approval token tidak dapat dipakai untuk aksi atau objek lain, maupun dipakai dua kali.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan jenis sesi, JWT, rotasi refresh, login, registrasi perangkat, PIN offline, approval token dan autentikasi superadmin. |
| 1.0 | 17 Desember 2026 | Setujui dokumen. |
| 1.1 | 18 Desember 2026 | Bedakan cakupan dashboard awal dan rancangan lanjutan. |
| 1.2 | 18 Desember 2026 | Catat sesi pengelola, registrasi terminal dan batas PIN Android. |
| 1.3 | 24 Desember 2026 | Catat pemulihan dan perubahan kata sandi, verifikasi dua langkah, reset PIN dan proxy tepercaya. |
| 1.4 | 24 Desember 2026 | Catat autentikasi superadmin yang diterapkan untuk konsol platform. |
| 1.5 | 29 Desember 2026 | Ikat sesi dan proses masuk konsol ke akun pemilik. |
| 1.6 | 30 Desember 2026 | Pisahkan sesi pemantauan dari registrasi terminal dan batasi paket PIN. |
| 1.7 | 30 Desember 2026 | Gunakan sesi pemilik untuk otorisasi jual tanpa registrasi manual. |
| 1.8 | 30 Desember 2026 | Dokumentasikan pembaruan sesi HP pribadi, pembatasan staf dan sesi jual. |
