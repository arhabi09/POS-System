# 01 — Core, tenant dan pengelolaan pengguna

Draft v0.5 · 24 Desember 2026

Dokumen ini menjabarkan SaaS-01 dan SaaS-02 di [PRD](../prd.md). Delapan keputusan berikut sudah disepakati. Detail skema dan alur di bawahnya merupakan rancangan awal.

## Keputusan

| ID | Aturan |
|---|---|
| CORE-01 | Satu akun dapat memiliki beberapa usaha. |
| CORE-02 | Satu akun dapat bekerja di beberapa usaha dengan peran berbeda. |
| CORE-03 | Setiap usaha aktif memiliki satu primary owner dan boleh memiliki owner tambahan. |
| CORE-04 | Kasir lokal dapat masuk dengan kode karyawan dan PIN tanpa email atau HP. Identitasnya dapat ditautkan ke akun global kemudian. |
| CORE-05 | Setiap owner wajib memverifikasi minimal satu email atau nomor HP. |
| CORE-06 | Akses karyawan dapat dibatasi per outlet. |
| CORE-07 | Kepemilikan usaha dapat dialihkan. |
| CORE-08 | Identitas superadmin platform terpisah dari pengguna usaha. |

## Relasi

```mermaid
erDiagram
    USERS o|--o{ TENANT_MEMBERSHIPS : menautkan
    TENANTS ||--|{ TENANT_MEMBERSHIPS : memiliki
    TENANTS ||--o{ TENANT_INVITATIONS : mengirim
    TENANTS ||--|| TENANT_SETTINGS : mengatur
    TENANTS ||--|{ OUTLETS : menaungi
    OUTLETS ||--|{ WAREHOUSES : memiliki
    OUTLETS ||--o{ REGISTERS : memiliki
    TENANT_MEMBERSHIPS ||--o{ MEMBER_OUTLET_ACCESS : mendapat
    OUTLETS ||--o{ MEMBER_OUTLET_ACCESS : membatasi
```

Diagram menggambarkan usaha yang selesai onboarding. Membership adalah identitas seseorang di satu usaha. Akun global bersifat opsional bagi staf lokal. Transaksi dan audit operasional merujuk ID membership agar riwayat kasir tetap utuh setelah penautan akun.

## Rancangan tabel

Gunakan [konvensi database](conventions.md) untuk UUID v7, kolom audit, versi dan tipe waktu. Semua tabel operasional memiliki `tenant_id` dan mengikuti [isolasi tenant](../architecture.md#keputusan-sistem). Tabel global tidak memakai kolom tersebut. Akses lintas usaha ke direktori global tetap dibatasi.

### Identitas global

| Tabel | Kolom khusus dan aturan |
|---|---|
| `users` | `full_name`, `email`, `phone`, `avatar_url`, `email_verified_at`, `phone_verified_at`, `last_login_at`, `status`. Wajib ada email atau HP. Masing-masing unik setelah normalisasi jika terisi. Status pending, active, suspended atau deactivated. |
| `tenants` | `name`, `slug` unik, `business_type` (retail, fnb, hybrid), `logo_url`, `email`, `phone`, `timezone` default Asia/Jakarta, `currency` default IDR, `status` (onboarding, active, suspended, closed). |
| `platform_admins` | Identitas administrasi platform tersendiri. Tidak mendapat membership atau akses data usaha secara otomatis. Lihat [domain 02](02-auth.md). |

`business_type` hanya mengatur tampilan F&B di dashboard dan kasir. Data F&B tidak dihapus saat usaha pindah ke retail, sehingga muncul kembali setelah diganti ke F&B atau campuran. Perubahannya dicatat di audit sebagai `workspace.type_changed`.

### Keanggotaan dan undangan

| Kolom tenant_memberships | Tipe | Aturan |
|---|---|---|
| `user_id` | UUID nullable | FK ke users. Unik per tenant jika terisi. |
| `employee_code` | VARCHAR(50) | Unik per tenant jika terisi. Wajib untuk kasir lokal. |
| `display_name` | VARCHAR(150) | Wajib untuk staf tanpa akun global. |
| `is_owner` | BOOLEAN | Default false. Memerlukan akun terverifikasi. |
| `is_primary_owner` | BOOLEAN | Default false. Hanya untuk owner aktif. |
| `status` | VARCHAR(20) | active, suspended atau left. |
| `joined_at`, `suspended_at`, `left_at` | TIMESTAMPTZ | Catat waktu perubahan status terkait. |

Batasi maksimal satu primary owner per tenant dengan indeks unik parsial pada `tenant_id` saat `is_primary_owner` bernilai true. Untuk menjamin minimal satu, validasi saat aktivasi dan setiap perubahan kepemilikan dalam transaksi yang mengunci baris tenant. Tolak penonaktifan akun, penghapusan atau pencabutan verifikasi yang membuat usaha aktif kehilangan primary owner yang memenuhi syarat.

`tenant_invitations` mencatat tujuan email atau HP, `invited_by_membership_id`, `target_membership_id` opsional untuk menautkan staf lokal, `expires_at`, `accepted_at` dan status pending, accepted, expired atau revoked. Terima undangan sekali saja setelah tujuan terverifikasi. Tolak penautan jika akun sudah memiliki membership lain dalam usaha yang sama. Jangan menggabungkan riwayat secara otomatis.

### Konfigurasi dan lokasi

| Tabel | Kolom khusus dan aturan |
|---|---|
| `tenant_settings` | Unik per tenant. Default `negative_stock_mode=block`, `costing_method=moving_average`, `decimal_places=0` untuk tampilan uang, `fiscal_year_start_month=1`, `date_format=DD/MM/YYYY`, `locale=id-ID`. Footer struk opsional. |
| `outlets` | `code` unik per tenant, `name`, `address`, `province`, `city`, `district`, `postal_code`, `latitude`, `longitude`, `phone`, `timezone`, `is_primary`, `is_active`. Ambil zona waktu awal dari tenant. |
| `warehouses` | `outlet_id`, `code`, `name`, `is_primary`, `is_active`. Satu gudang utama per outlet aktif. |
| `registers` | `outlet_id`, `code`, `name`, `is_active`. Kode terminal unik per outlet. |
| `member_outlet_access` | Kombinasi `tenant_id`, `membership_id` dan `outlet_id` unik. Kedua relasi wajib berada dalam tenant yang sama. |

Usulan awal untuk staf adalah daftar outlet eksplisit. Daftar kosong berarti tidak ada akses outlet. Lihat [domain 02](02-auth.md) untuk izin tindakan, PIN dan sesi.

## Alur dan uji penerimaan

1. **Onboarding** — Verifikasi kontak, buat tenant dan primary owner, pengaturan, outlet serta gudang utama dengan [lokasi Toko dan Gudang](05-inventory.md). Siapkan daftar akun dan paket sebelum aktivasi. Ulangi proses yang terputus tanpa menggandakan data.
2. **Pindah usaha** — Akun yang memiliki A dan bekerja sebagai kasir di B hanya memperoleh izin kasir saat memilih B. Menangguhkan membership di B tidak mencabut kepemilikan A.
3. **Kasir lokal** — Buat kasir tanpa akun global, beri akses outlet A1 dan tolak A2. Setelah penautan, pastikan struk lama dan baru merujuk membership yang sama.
4. **Transfer** — Usulan awal membatasi pengalihan kepada primary owner. Setelah penerima terverifikasi dan menyetujui, pindahkan status utama dalam satu transaksi dan catat kedua pihak. Bedakan pengalihan status utama dari pelepasan hak owner lama. Uji dua transfer bersamaan dan kegagalan di tengah proses.
5. **Administrasi platform** — Pastikan akun superadmin tidak dapat langsung dipakai sebagai akun kasir atau owner.
6. **Ubah profil** — Hanya owner yang dapat mengubah nama usaha (`POST /v1/workspace/profile`) dan nama outlet (`POST /v1/outlets/:id`). Nama outlet unik per usaha tanpa membedakan huruf besar-kecil. Keduanya dicatat di log keamanan dan mengembalikan sesi baru dengan nama terkini. Daftar tim menampilkan email akun global, atau kosong untuk kasir lokal.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Catat delapan keputusan, rancangan relasi dan skenario uji pengelolaan pengguna. |
| 0.2 | 17 Desember 2026 | Tautkan desain autentikasi dan otorisasi. |
| 0.3 | 17 Desember 2026 | Selaraskan onboarding dan mode stok minus. |
| 0.4 | 19 Desember 2026 | Catat ubah nama usaha dan outlet serta email di daftar tim. |
| 0.5 | 24 Desember 2026 | Catat penggantian jenis usaha dan pengaruhnya pada tampilan F&B. |
