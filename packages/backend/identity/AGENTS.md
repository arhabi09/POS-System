# Pedoman modul identity

Draft v0.4 · 24 Desember 2026

## Tanggung jawab

Login, kredensial, sesi, MFA dan perangkat. Acuan [TDD 02](../../../docs/technical/02-backend-architecture.md#modul-backend) dan domain [02](../../../docs/database/02-auth.md).

**Invariant** — Jangan simpan rahasia login dalam teks biasa. Tolak sesi yang sudah dicabut.

Migrasi perangkat menyimpan kunci publik, sesi kasir dan hash PIN. Ikuti [TDD 06](../../../docs/technical/06-authentication.md#implementasi-kasir-android).

Tabel `user_mfa`, `recovery_codes` dan `trusted_devices` hanya dapat dibaca akun pemiliknya lewat RLS `app.user_id`. Kata sandi hanya berubah melalui `identity.change_password`.

## Batas modul

- Ekspor publik `IdentityModule` melalui `@pos/backend-identity`. Modul juga mengekspor migrasi dan fungsi atau data untuk dashboard (`hashPassword`, `checkPassword`) serta fungsi TOTP dan kode pemulihan. Belum ada event aktif. Saat menambah kontrak, perbarui pedoman ini dan [katalog event](../../../docs/technical/09-events.md#katalog-event).
- Gunakan primitive publik `@pos/backend-shared-kernel`. Akses modul bisnis lain hanya lewat kontrak publik sesuai [aturan dependensi](../../../docs/technical/02-backend-architecture.md#aturan-dependensi). Dilarang mengimpor internal, repository modul lain atau aplikasi.
- Jalankan `pnpm --filter @pos/backend-identity test` dan `pnpm test:architecture` dari root.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Tetapkan tanggung jawab dan batas modul. |
| 0.2 | 18 Desember 2026 | Catat migrasi dan kontrak awal untuk akun dan onboarding. |
| 0.3 | 18 Desember 2026 | Catat batas akses dan data terminal kasir. |
| 0.4 | 24 Desember 2026 | Catat fungsi TOTP dan migrasi keamanan akun. |
