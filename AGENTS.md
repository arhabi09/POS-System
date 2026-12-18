# Pedoman proyek POS UMKM

Aktif v0.3 · 18 Desember 2026

## Pemisahan dokumen

- Fokuskan PRD pada kebutuhan produk, cakupan, perilaku yang dapat diuji dan kriteria penerimaan.
- Simpan keputusan stack di `docs/tech-stack.md`. Buat dokumen terpisah per topik di `docs/` untuk materi di luar PRD, seperti arsitektur, skema data, API dan deployment.
- Gunakan tautan dan ID kebutuhan untuk menghubungkan dokumen. Hindari menyalin keputusan yang sama ke beberapa file. Tambahkan setiap dokumen baru ke indeks README.

## Sumber desain UI

- Desain resmi dashboard web dan aplikasi kasir ada di berkas Pencil `/Users/bvarta-naufal/Documents/POS.pen` (dibuat dengan pen.dev dari [prompt desain](docs/design-prompts.md)). Berkas ini berada di luar repo; jangan disalin ke repo.
- Setiap fitur sudah punya layar di berkas tersebut. Temukan halaman dan frame-nya berdasarkan nama, misalnya halaman `POS UMKM · Penjualan` untuk dashboard dan `POS Kasir · Jual (Ponsel)` untuk kasir. Berkas berformat JSON sehingga nama halaman, frame, teks dan komponen dapat dibaca langsung.
- Sebelum membangun atau mengubah layar, baca frame yang sesuai lalu ikuti tata letak, komponen, teks, urutan alur dan status kosong, memuat, galat serta offline yang digambarkan, untuk tema terang dan gelap. Gunakan komponen bersama seperti Sidebar, TopBar, Cart Bar dan sheet sesuai frame, bukan tata letak buatan sendiri.
- Bila fitur di frame belum tersedia di backend, tampilkan elemennya dengan status tidak aktif atau "segera hadir" dan catat di PR. Bila desain bertentangan dengan PRD atau perlu diubah, tanyakan pengguna sebelum menyimpang.
- Sebelum menyerahkan hasil atau membuka PR, ambil screenshot layar yang dibangun (browser untuk web, `adb exec-out screencap` atau emulator untuk Android), bandingkan dengan frame-nya, dan sebutkan frame acuan beserta perbedaan yang tersisa kepada pengguna.
- Token warna, radius dan font tetap diturunkan lewat `packages/design-tokens/scripts/extract-pen.ts`.

## Aturan versi dokumen

- Terapkan pada setiap dokumen baru dan setiap revisi di repo ini, termasuk README dan pedoman ini.
- Di bawah judul, tulis status, versi, dan tanggal revisi dalam format `Draft v0.1 · 17 Desember 2026`. Gunakan tanggal lokal Asia/Jakarta.
- Setiap dokumen memiliki urutan versinya sendiri. Mulai dari v0.1 dan naikkan angka kedua sekali per revisi yang disampaikan, termasuk koreksi kecil. Setelah persetujuan eksplisit pertama, gunakan v1.0. Naikkan angka pertama untuk perubahan besar yang disetujui dan mulai lagi angka kedua dari nol.
- Tambahkan satu baris pada tabel riwayat perubahan di akhir dokumen. Pertahankan entri lama dan urutkan dari versi terawal. Catat versi, tanggal, dan ringkasan perubahan.
- Pertahankan nama file. Gunakan tautan tanpa nomor versi untuk merujuk dokumen terkini. Jika versi acuan disebutkan, cek kecocokannya saat revisi. Pertahankan referensi historis dalam riwayat.
- Sebelum menyerahkan hasil, cocokkan versi dan tanggal di kepala dokumen dengan entri terakhir, periksa tautan, dan sebutkan versi yang berubah kepada pengguna.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Tetapkan aturan versi untuk semua dokumen proyek. |
| 0.2 | 17 Desember 2026 | Tetapkan pemisahan PRD dan dokumen pendukung per topik. |
| 0.3 | 18 Desember 2026 | Tetapkan POS.pen sebagai sumber desain UI dan wajib cocokkan layar dengan frame-nya. |
