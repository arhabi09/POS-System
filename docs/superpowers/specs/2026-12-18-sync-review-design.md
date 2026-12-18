# Rancangan status perangkat, tinjau dan stok minus PR 2B

Draft v0.1 · 18 Desember 2026

Bagian kedua modul 2 di [roadmap](../../roadmap.md): NFR-10, NFR-11 dan INV-05 di [PRD](../../prd.md). Lanjutan [jualan offline](2026-12-18-offline-sales-design.md). Keputusan di bawah adalah keputusan perancang.

## Keputusan

- **Status perangkat (NFR-11).** `POST /v1/sync/status` dengan token kasir mengirim jumlah event tertunda dan gagal, waktu sinkron terakhir, waktu perangkat dan versi aplikasi. Server menyimpan baris terakhir per perangkat di `sync.device_status`. Perangkat mengirim status setiap sinkron. Dashboard **Perangkat** menampilkan terminal, kasir terakhir, tertunda, gagal, laporan terakhir dan tanda lama tidak melapor (lebih dari 15 menit), serta selisih jam perangkat di atas 5 menit.
- **Bukti konflik (NFR-10).** Event dengan ID sama tetapi isi berbeda disimpan di `sync.conflicts` beserta isi baru, tanpa menimpa yang pertama dan tanpa jurnal baru.
- **Tinjau.** `GET /v1/sales/:outlet/review` menampilkan penjualan bertanda (`stock_short`, `price_review`, `cashier_review`) yang belum ditinjau dan konflik. Pemilik atau pemegang `sales.void.approve` menandai selesai dengan catatan (`sales.reviews`). Tanda pada pesanan tidak diubah.
- **Kebijakan stok minus (INV-05).** `sales.settings.stock_policy`: `block` (bawaan), `allow`, `allow_with_approval`. Perangkat menerapkannya saat bayar: `block` menolak, `allow` lanjut, `allow_with_approval` meminta persetujuan supervisor (aksi persetujuan baru `stock`, izin `sales.price.approve`). Server tetap memposting dan menandai `stock_short` sesuai opsi A; persetujuan dicatat di payload penjualan agar peninjau melihatnya.

## Verifikasi

Uji API: status tersimpan dan tampil, perangkat lama ditandai; konflik tersimpan sebagai bukti tanpa pesanan kedua; daftar tinjau dan penandaan selesai; pengaturan kebijakan; penjualan dengan persetujuan stok tercatat. Uji unit: keputusan kebijakan di perangkat.

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 18 Desember 2026 | Usulkan status perangkat, bukti konflik, antrean tinjau dan kebijakan stok minus. |
