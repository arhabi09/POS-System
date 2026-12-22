# 11 — Audit dan sinkronisasi offline

Draft v0.3 · 22 Desember 2026

Dokumen ini menetapkan jejak audit, struktur penyimpanan dan penanganan konflik. Lihat [alur sinkronisasi](../sinkronisasi-offline.md) untuk urutan proses di perangkat dan [PRD](../prd.md#4-persyaratan-lintas-modul) untuk uji penerimaan.

## Jejak audit

| Kategori | Isi | Akses |
|---|---|---|
| Bisnis | Perubahan dan keputusan operasional | Owner dan Admin berizin dalam cakupan usaha serta outlet |
| Keamanan | Login berhasil atau gagal, logout, pemulihan akun, perubahan izin, sesi dan perangkat | Owner dan petugas keamanan berizin |
| Teknis | Error, performa, percobaan pengiriman dan versi aplikasi | Tim teknis dan Admin platform berizin, dengan data sensitif disamarkan |

Audit bisnis mencakup harga, SKU, satuan, barcode, pembelian, retur, mutasi dan koreksi stok, opname, transfer, limbah, diskon, perubahan harga manual, void, refund, insentif, kas, pencairan, jurnal, pembalik, penutupan periode, langganan, pengaturan dan ekspor. Catat pembacaan data sensitif. Pembacaan rutin tidak perlu menghasilkan event per baris.

Gunakan log append-only tanpa fitur edit atau hapus bagi pengguna. Simpan audit wajib dalam transaksi yang sama dengan perubahan bisnis. Jika audit gagal, batalkan perubahan. Simpan kegagalan autentikasi dan percobaan yang ditolak secara terpisah agar tetap terlihat meski transaksi bisnis dibatalkan. Hubungkan log keamanan dan akuntansi yang sudah ada melalui ID korelasi. Jangan menggandakan satu aktivitas bisnis setiap kali pengiriman dicoba ulang.

Simpan hanya kolom relevan yang diizinkan. Hindari kata sandi, PIN, token, rahasia MFA dan isi lampiran sensitif. Gunakan referensi bukti dengan pemeriksaan izin. Partisi log server berdasarkan waktu pencatatan, arsipkan berkala ke penyimpanan terpisah dan uji pemulihan arsip. Rantai hash untuk mendeteksi manipulasi merupakan opsi fase lanjutan.

## Riwayat aktivitas dan pemantauan

Owner dapat menyaring aktivitas menurut waktu, outlet, petugas, perangkat, modul, tindakan, nominal, status persetujuan dan dokumen sumber. Tampilkan nilai sebelum dan sesudah, alasan serta siapa yang menyetujui. Kasir lokal tetap terlacak melalui membership meski tidak memiliki akun global.

Owner mengatur ambang notifikasi untuk frekuensi refund, diskon, selisih kas, koreksi stok, gagal login, perubahan harga manual dan pengeluaran. Contoh aturan lebih dari lima refund per shift memicu peringatan pada refund keenam. Tautkan bukti, versi aturan, waktu, peninjau dan hasil pemeriksaan. Peringatan perlu ditinjau sebelum menyimpulkan terjadi pelanggaran.

Dashboard perangkat menampilkan waktu laporan terakhir, waktu sinkron sukses, versi aplikasi, status koneksi, jumlah tertunda, gagal, konflik, ditolak dan riwayat kesalahan. Tampilkan umur data. Jika perangkat terputus, jumlah terakhir adalah laporan historis. Event yang ditolak disimpan di `sync.conflicts` beserta alasannya (`message`) dan tampil di antrean tinjau dengan nomor struk dan nominal. Jangan menyimpulkan antrean kosong dari ketiadaan laporan. Tandai laporan operasional sementara hingga data lengkap.

## Resolusi konflik

| Situasi | Tindakan |
|---|---|
| Dua kasir menjual unit terakhir | Pertahankan kedua struk, tandai konflik dan HPP sementara. Rekonsiliasi sesuai [inventori](05-inventory.md). |
| Harga atau resep berubah | Gunakan harga sah dan versi resep yang tersimpan saat transaksi. |
| SKU dinonaktifkan | Bandingkan waktu kejadian dengan waktu efektif perubahan. Tinjau bila waktu tidak dapat dipercaya. |
| Pengguna atau perangkat dicabut | Tahan bukti untuk peninjauan melalui jalur berizin. Jangan memulihkan akses lama. |
| Langganan berakhir | Terima transaksi lama yang sah sesuai [aturan paket](03-subscription.md). |
| Periode terkunci | Simpan bukti dan antrekan untuk review. Jangan posting, mengganti tanggal bisnis atau membuka periode otomatis. Ikuti [domain 10](10-accounting.md#periode-dan-laporan). |
| ID sama dengan isi berbeda | Simpan kedua versi untuk investigasi, hentikan percobaan otomatis dan jangan timpa transaksi pertama. |
| Pembayaran belum terverifikasi | Pertahankan pending sesuai [metode pembayaran](09-payments.md). |
| Nomor struk sama, UUID berbeda | Pertahankan kedua UUID dan struk asal. Tandai benturan nomor. |
| Jam perangkat menyimpang | Bandingkan dengan waktu server. Simpan waktu asli, selisih dan alasan koreksi. |

Setiap resolusi memuat konflik asal, pelaku, keputusan, alasan, waktu dan dokumen koreksi. Perubahan stok dan keuangan tidak boleh ditimpa hanya karena suatu versi tiba lebih akhir. Tinjauan ulang tetap menggunakan identitas peristiwa asal.

## Rancangan PostgreSQL

Ikuti [konvensi database](conventions.md). Semua data operasional dibatasi tenant. Gunakan identitas perangkat dari [domain 02](02-auth.md).

| Tabel | Fungsi |
|---|---|
| `audit_logs` | ID, tenant, outlet, user bila ada, membership, perangkat, sesi, tindakan, entitas, alasan, alamat IP bila tersedia, correlation_id, occurred_at dan recorded_at |
| `audit_log_changes` | Referensi audit, nama kolom dan nilai sebelum/sesudah yang sudah disaring |
| `audit_alert_rules`, `audit_alerts` | Aturan, periode hitung, ambang dan hasil peninjauan |
| `sync_devices`, `sync_sessions` | Status perangkat dan riwayat sesi |
| `sync_events`, `sync_idempotency_keys` | Identitas event, sidik isi, hasil terdahulu dan referensi sumber. Kunci unik per tenant dan ID event |
| `sync_conflicts`, `sync_conflict_resolutions` | Bukti konflik dan riwayat keputusan |
| `sync_cursors`, `sync_failures` | Posisi perubahan per cakupan dan kegagalan per percobaan |

## Rancangan SQLite

Batasi data lokal sesuai tenant, outlet, perangkat dan hak pengguna. Simpan katalog, harga, promo, resep, modifier, meja, tiket, shift, pesanan, pembayaran, struk, stok, reservasi, pengaturan dan snapshot izin dengan masa berlaku.

| Tabel | Fungsi |
|---|---|
| `local_outbox` | ID event, isi, urutan, dependensi, status, jumlah percobaan dan jadwal ulang |
| `local_sync_state` | Cursor, waktu validasi dan sinkron terakhir per cakupan |
| `local_sync_failures` | Waktu, kategori dan pesan kegagalan yang aman ditampilkan |
| `local_conflicts` | Referensi event tertahan, bukti dan status penyelesaian |
| `local_audit_logs` | Identitas aktivitas, pelaku, waktu perangkat dan referensi objek |

## Implementasi pilot

[Migrasi modul audit](../../packages/backend/audit/src/migrations/20261222163000-pilot.ts) menerapkan bagian NFR-07 dan NFR-08 dari rancangan. Tabel memakai RLS per usaha. Peran aplikasi hanya bisa membaca dan menambah baris.

- `audit.activity` menyimpan waktu server, anggota, perangkat, tindakan dan ID sumber unik per tindakan dan usaha. Trigger riwayat harga menyertakan SKU, alasan dan nilai lama serta baru. Harga berlaku lintas outlet. Refund menyertakan struk, outlet, shift, kasir dan pemberi persetujuan. Ekspor dan anonimisasi merujuk ID pelanggan tanpa menyalin profil.
- `audit.rules` menyimpan revisi ambang. Trigger refund mengunci per shift dan kasir, menghitung refund tersimpan lalu menambahkan paling banyak satu `audit.alerts` per pasangan tersebut. Nilai awal aktif dengan ambang lima. Perubahan hanya dievaluasi saat refund baru dicatat.
- `audit.reviews` menyimpan satu keputusan, catatan, pelaku dan waktu per peringatan. [API audit](../technical/05-rest-api.md#audit-pilot) membatasi akses ke Owner. Log autentikasi dan aktivitas modul lain tetap terpisah.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan cakupan audit, pemantauan, kebijakan konflik, 12 tabel pusat dan 5 tabel lokal pendukung. |
| 0.2 | 22 Desember 2026 | Petakan audit harga, refund dan privasi ke skema pilot. |
| 0.3 | 22 Desember 2026 | Catat alasan penolakan pada bukti sinkronisasi. |
