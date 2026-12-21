# Prompt desain UI — POS UMKM

Draft v0.3 · 21 Desember 2026

Dokumen ini berisi prompt untuk alat desain berbasis AI, seperti pen.dev, agar menghasilkan desain dashboard web dan aplikasi kasir Android. Isi prompt merangkum [PRD](prd.md), [sistem desain](technical/13-design-system.md), [arsitektur web](technical/11-web.md) dan [arsitektur mobile](technical/12-mobile.md). Jika dokumen sumber berubah, perbarui prompt ini.

## Cara pakai

1. Jalankan prompt 0 lebih dulu untuk membentuk konteks produk dan sistem desain.
2. Jalankan prompt 1A sampai 1D untuk dashboard web, lalu prompt 2A sampai 2C untuk aplikasi kasir. Satu prompt per sesi atau halaman kerja agar hasil tetap fokus.
3. Jalankan prompt 3 untuk memeriksa tema gelap, bahasa Inggris dan kondisi layar.
4. Jalankan prompt 4 pada berkas yang sudah ada untuk pembayaran QRIS milik merchant, transfer, tempo, kasbon dan pelanggan. Prompt ini menggantikan aturan QRIS di prompt 2B dan baris QRIS di pengaturan pembayaran.
5. Prompt ditulis dalam bahasa Inggris agar instruksi lebih stabil di alat desain. Teks di layar tetap memakai bahasa Indonesia sebagai default.

## Prompt 0 — Konteks produk dan sistem desain

```text
You are designing the complete UI for "POS UMKM", a SaaS point-of-sale, inventory and bookkeeping product for Indonesian micro and small businesses (UMKM): retail shops and food & beverage (cafés, small restaurants, bakeries).

PRODUCT SURFACES
1. Web dashboard (React) for Owner, Admin, Accountant and Warehouse staff. Mobile-first for the Owner overview pages (owners check the business from their phone), desktop-optimized for back-office pages (catalog, purchasing, bookkeeping).
2. Android cashier app (React Native) for cashiers. Primary target: 10-11" Android tablet in landscape. Secondary: Android phone in portrait. Must run on low-end devices (Android 8, 2 GB RAM), so keep visuals light: no heavy blur, no large background images.

USERS AND ROLES
Owner (sees everything), Admin, Cashier (Kasir), Warehouse (Gudang), Accountant (Akuntan). Cashiers must NOT see cost price, margin or COGS (HPP). Design every screen so restricted fields and actions can be hidden cleanly without leaving gaps.

KEY PRODUCT TRUTHS
- One business, one outlet in MVP, with two stock locations: "Toko" (store front) and "Gudang" (warehouse).
- Every sale automatically creates inventory movements and accounting journals. Users never need to know debit/credit unless they switch to "Mode Akuntansi".
- The cashier app works offline up to 24 hours. Offline status and the number of pending (unsynced) transactions must always be visible on cashier screens.
- Money is Indonesian Rupiah: "Rp12.500" (no decimals, dot as thousand separator) in Indonesian; "IDR 12,500" in English.
- Dates follow the outlet timezone (WIB/WITA/WIT). Indonesian date format: "17 Des 2026".

LANGUAGES
Bahasa Indonesia is the default. English must be fully supported. Provide a language switch (ID / EN) in the user menu on web and in Settings on the cashier app. Design for text expansion: labels can be 30% longer in either language; never truncate critical labels like totals, prices or action buttons.

THEMES
Light, Dark and "Ikuti sistem" (follow system). Every component and screen must have a light and a dark version. Dark mode uses true dark surfaces (not pure black), with reduced-saturation status colors that still meet contrast. Printed receipts are always black on white; the on-screen receipt preview follows the theme.

DESIGN SYSTEM (create this first as a reusable library)
- Semantic color tokens with light and dark values: bg.canvas, bg.surface, bg.elevated, border.default, text.primary, text.secondary, text.muted, action.primary, action.primary.hover, action.secondary, action.danger, status.success, status.warning, status.danger, status.info, status.offline, status.pending, status.conflict, chart.1-chart.8.
- Suggested starting palette (adjust for harmony and contrast): primary deep indigo, accent warm amber, success green, warning amber-orange, danger red, offline slate gray, conflict purple. Primary must be clearly distinct from success green.
- Typography: one clean sans-serif with tabular numerals (e.g. Inter). Scale xs, sm, base, lg, xl, 2xl, 3xl. Money and quantities always use tabular numerals and are right-aligned in tables.
- Spacing on a 4 px grid. Radius sm/md/lg. Subtle shadows only.
- Accessibility: WCAG 2.2 AA contrast in both themes, visible focus rings on web, minimum touch target 48 dp on the cashier app.
- Components (web): Button (primary/secondary/ghost/danger, sizes, loading), Input, Select, Combobox with search, DatePicker and DateRangePicker with presets (Hari ini, Kemarin, 7 hari, Bulan ini, Custom), Form layout with inline validation, Table (sortable, column picker, sticky header, row actions, bulk select, pagination with "Muat lebih banyak"), Modal, Drawer, Toast, Tabs, Badge/StatusBadge, KPI Card with comparison delta, Chart card, EmptyState, Skeleton, Banner (info/warning/danger), DataFreshness indicator ("Diperbarui 2 menit lalu"), Live indicator dot for realtime updates, MoneyText, QuantityText, Avatar, Breadcrumb, Stepper.
- Components (cashier app): Button, Input, NumericKeypad, PIN pad (6 digits), ProductCard (image, name, price, stock badge), CategoryChips, CartItem (qty stepper, modifiers, discount, swipe actions), CartSummary, PaymentMethodButton, QuickCashButtons, OfflineBanner, SyncStatusBar (pending/failed/conflict counts), ShiftBadge, ApprovalPINModal, ReceiptPreview, PrinterStatusChip, Toast.

TONE
Friendly, clear, trustworthy. Plain Indonesian, short sentences. Accounting terms come with a one-line plain explanation in "Mode Sederhana".

Start by building the design system library page (tokens + components) in both light and dark themes, with an ID/EN toggle example.
```

## Prompt 1A — Dashboard web: akses dan beranda

```text
Using the POS UMKM design system, design these web dashboard screens. Provide desktop (1440) and mobile (390) layouts, each in light and dark theme. Default copy in Bahasa Indonesia; include one English variant for the Executive Dashboard.

APP SHELL
- Left sidebar (collapsible; becomes bottom navigation + "Lainnya" sheet on mobile) with groups: Beranda; Penjualan; Katalog; Persediaan; Pembelian; F&B (Menu & Resep, Produksi, Meja); Pelanggan; Kas & Bank; Pembukuan; Laporan; Aktivitas & Audit; Perangkat & Sinkronisasi; Staf & Akses; Pengaturan; Langganan.
- Top bar: business switcher, outlet selector, global date range, live indicator, notifications bell, language switch (ID/EN), theme switch (Terang/Gelap/Sistem), user menu.
- Menu items the user has no permission for are hidden.

AUTH AND ONBOARDING
- Login: email or phone + password, "Masuk dengan Google", forgot password.
- OTP verification (6 digits, resend countdown), MFA TOTP code entry, recovery code entry.
- Choose business (for users with multiple businesses), accept staff invitation.
- Onboarding wizard (Stepper): business profile and type (Retail / F&B / Campuran), outlet and timezone, tax settings, chart of accounts template, opening balances (cash, bank, stock), import products (CSV/XLSX upload with validation results), invite staff, register first cashier device (shows a pairing step done on the tablet).

EXECUTIVE DASHBOARD (Beranda) — the most important screen
- KPI cards with % change vs previous period: Penjualan Bersih, Laba Kotor, Laba Bersih, Jumlah Transaksi, Rata-rata per Transaksi, Gross Margin.
- Sales trend line chart (selected period vs previous), payment method donut chart.
- Tables: Produk Terlaris, Produk Paling Untung.
- Alert cards: Stok Menipis (count), Piutang (amount), Utang Jatuh Tempo (amount).
- Device warning banner: "2 perangkat belum sinkron" with last report time; numbers marked "sementara" (provisional) when data is incomplete.
- Live indicator shows realtime updates; a new sale gently highlights the updated KPI.
- DataFreshness text on every card. Each card is clickable to drill down.
- States: loading skeleton, empty (new business with no sales yet, with a CTA to set up the cashier), offline/error, Owner vs Admin view (Admin without finance permission sees no profit cards).

NOTIFICATIONS
- Notification center drawer: low stock, payments awaiting verification, approval requests, sync conflicts, audit alerts (e.g. "Refund ke-6 dalam shift ini").
```

## Prompt 1B — Dashboard web: penjualan, katalog dan F&B

```text
Using the POS UMKM design system and app shell, design these desktop screens (1440), light and dark. Show the mobile (390) layout for list pages.

SALES (Penjualan)
- Orders list: filters (date, status, payment method, cashier, sync status), columns (no. struk, waktu, kasir, pelanggan, total, metode, status), status badges (Selesai, Menunggu Verifikasi, Tempo, Direfund sebagian, Konflik).
- Order detail: items, discounts, taxes, payments (multiple), linked stock movements and journal (visible only with permission), receipt preview, audit timeline, actions (Refund, Cetak ulang, Kirim WhatsApp).
- Refund flow: select items and quantities (cannot exceed remaining), reason, refund method, supervisor approval step, result.
- Payment verification queue: transfers / manual QRIS awaiting verification, approve or reject with proof image.
- Receivables (Piutang Tempo): list by customer with aging buckets, record payment allocated across invoices.

CATALOG (Katalog)
- Products list with search, category filter, stock column (Toko / Gudang), cost column hidden for roles without permission, bulk actions, import/export.
- Product form: type (Barang, Jasa, Paket, Menu F&B), name, category, images, variants generator (e.g. 2 colors x 3 sizes = 6 SKUs table), units and conversions (pcs, dus isi 12), barcodes per unit, selling prices per unit, minimum stock, tax.
- Bundle (Paket) editor: components and quantities, computed COGS.
- Categories, price lists, promotions (buy 2 get 1, % or amount discount, schedule) screens.
- Barcode label printing preview.

F&B
- Menu & recipe editor: ingredients in base units, quantity per portion, modifiers (extra shot +9 g, less sugar), recipe versions with effective date, computed recipe COGS and margin.
- Production: production order (target 100 bread), consume ingredients, record good output / waste, multi-output production (one chicken into four cuts) with value allocation.
- Table layout editor and table status overview (empty, occupied, bill printed).
- Menu analysis report: standard vs actual usage, yield, waste, profitability per menu.
```

## Prompt 1C — Dashboard web: persediaan, pembelian, kas dan pembukuan

```text
Using the POS UMKM design system and app shell, design these desktop screens (1440), light and dark.

INVENTORY (Persediaan)
- Stock overview: per variant with Toko and Gudang columns, reserved, damaged, available, stock value (permission), low-stock highlight.
- Stock card (Kartu Stok): opening balance, movements with source document links, running balance, average cost.
- Internal transfer Toko <-> Gudang: request, send, partial receive (sent 5, received 3, 2 in transit), statuses.
- Stock opname: create session (full / partial by location, category or rack), blind count entry (system quantity hidden), review differences, approval, posting.
- Stock adjustment with reason and approval.
- Stock conflict center: sales that made stock negative after sync, provisional COGS badge, reconcile action, recalculation progress.

PURCHASING (Pembelian) — no purchase orders in MVP
- Direct purchase / receiving: supplier, invoice number, upload invoice and delivery note, destination (Toko / Gudang), items with bonus quantities, shipping cost allocation, cash or credit, partial receipts (60 then 40 of 100).
- Supplier list and supplier detail (price history, outstanding payables).
- Payables: aging, pay with down payment / installments / allocation across invoices.
- Purchase return linked to the original receipt.
- Supplier price comparison per base unit with >10% increase warning.
- Restock suggestion: draft quantities from target stock, available and incoming.

CASH AND BANK (Kas & Bank)
- Financial accounts (cash drawer, safe, bank, e-wallet) with balances (permission).
- Cash in/out, petty cash with receipt photo, transfer between accounts, drawer-to-safe deposit.
- Bank reconciliation: import CSV/XLSX, match many-to-one, mark differences.
- Day close (Tutup Hari): all shifts summary, unsynced devices warning, export PDF/XLSX.

BOOKKEEPING (Pembukuan)
- Mode switch: "Mode Sederhana" (plain language) vs "Mode Akuntansi" (debit/credit). Same numbers, different presentation.
- Chart of accounts tree, opening balances.
- Journals list and journal detail (source document link, mapping version), manual journal entry with balance check, approval, reversal.
- Fixed assets with depreciation schedule.
- Period management: fiscal years, period status (Open, Soft closed, Locked), close checklist showing blockers (open shifts, unsynced devices, stock conflicts, unreconciled accounts), reopen with reason (Owner only).
- Financial statements: General Ledger, Trial Balance, Profit & Loss, Balance Sheet, Cash Flow, Changes in Equity, with period comparison and drill-down to journal and receipt.
```

## Prompt 1D — Dashboard web: laporan, audit, perangkat, staf dan pengaturan

```text
Using the POS UMKM design system and app shell, design these desktop screens (1440), light and dark; show mobile (390) for the report viewer.

REPORTS (Laporan)
- Report catalog grouped by domain (Penjualan, Persediaan, Pembelian, Pembayaran & Kas, Pembukuan, F&B, Pelanggan, Karyawan & Audit) with search and favorites.
- Report viewer template: filter bar (period, comparison period, outlet, cashier, category), KPI summary, chart, table with drill-down, data completeness banner ("Data sementara: 1 perangkat belum sinkron sejak 14.20"), export (PDF, XLSX, CSV), save filter, schedule.
- Scheduled reports: frequency, time in outlet timezone, recipients via email or WhatsApp.

ACTIVITY AND AUDIT
- Activity log with filters (time, user, device, module, action, amount), before/after values, reason, approver.
- Audit alert rules (e.g. more than 5 refunds per shift) and alert review screen.

DEVICES AND SYNC (Perangkat & Sinkronisasi)
- Device list: name, terminal, app version, connection status, last report, last successful sync, pending / failed / conflict / rejected counts, data age.
- Device detail: error history, revoke device.
- Sync conflict resolution: side-by-side evidence, decision, reason, resulting correction document.

STAFF AND ACCESS (Staf & Akses)
- Members list (account users and local cashiers without email), invite, outlet access.
- Member detail: roles, individual allow/deny overrides, PIN reset, active sessions with revoke, "Keluar dari semua perangkat".
- Roles and permissions matrix (roles x permissions grouped by module), custom role editor.

SETTINGS (Pengaturan)
- Business profile and logo, outlet and timezone, receipt template (58/80 mm preview, receipt language), taxes and service charge, payment methods and verification rules, negative stock policy (Blokir / Izinkan / Izinkan dengan persetujuan), approval thresholds, notification thresholds, appearance (language and theme).
- Profile and security: password, MFA setup with QR code and recovery codes.

SUBSCRIPTION (Langganan)
- Current plan, usage vs quotas, invoices, upgrade options (payment gateway not connected yet: show "Hubungi kami" placeholder).
```

## Prompt 2A — Aplikasi kasir: masuk dan shift

```text
Using the POS UMKM design system, design the Android cashier app screens. Primary layout: tablet landscape (1280x800 dp). Secondary: phone portrait (360x800 dp). Every screen in light and dark. Default copy in Bahasa Indonesia; show the English variant for the login and main POS screens.

- Device registration (done once by Owner/Admin): sign in, choose outlet and terminal, pairing success.
- Cashier login: list or search of cashier names/employee codes, large 6-digit PIN pad, lockout state after 5 wrong attempts ("Coba lagi dalam 15 menit"), offline indicator.
- Offline validity lock screen: shown after 24 hours without online validation; new sales blocked, pending data kept, "Sambungkan ke internet untuk melanjutkan".
- Open shift: opening cash with numeric keypad, optional cash denomination count.
- Shift handover: outgoing and incoming cashier, variance, approval if above tolerance.
- Close shift: cash count per denomination, expected vs counted, variance with reason, summary by payment method, print shift report; works offline.
- Cash in / cash out during shift with reason.
```

## Prompt 2B — Aplikasi kasir: penjualan dan pembayaran

```text
Using the POS UMKM design system, design the core selling flow of the Android cashier app. Tablet landscape: catalog on the left (about 60%), cart on the right (about 40%) with total and "Bayar" always visible. Phone portrait: catalog full screen with a sticky bottom cart bar that expands into a cart sheet. Light and dark.

PERSISTENT STATUS
- Top bar: outlet, cashier name, ShiftBadge, SyncStatusBar ("Offline — 12 transaksi tersimpan di perangkat. Akan dikirim otomatis saat internet kembali."), printer status chip, menu.

CATALOG AND CART
- Search with barcode (camera button and hardware scanner focus), category chips, product grid with stock badge (Toko count; Gudang count as secondary, no cost prices).
- Variant and unit picker (pcs vs dus isi 12), modifier picker for F&B (extra shot, less sugar) with price deltas.
- Out-of-stock behavior per policy: blocked, allowed, or needs supervisor approval.
- Cart: qty stepper, line discount, transaction discount, service charge, tax, total; attach customer; notes.
- Manual price change and ad-hoc item (requires permission or approval).
- Supervisor approval modal: approver selects name and enters PIN; shows what is being approved.
- Park cart ("Parkir") with queue number or name; parked carts list to resume.
- Low stock in Toko but available in Gudang: prompt to request from Gudang.

F&B MODE
- Order type: Makan di tempat (choose table), Bungkus, Ojol (manual).
- Table map with status; open bill; send to kitchen/bar (printed tickets); move/merge tables; split bill by items.

PAYMENT
- Payment methods: Tunai, QRIS (static, cashier confirmation or pending verification), EDC, Transfer (pending verification), E-wallet, Tempo (requires customer and due date), split payment across methods.
- Cash: keypad with quick amounts (uang pas, Rp50.000, Rp100.000), change due shown large.
- Down payment / pay before handover, partial handover.
- Success screen: big check, change due, actions: Cetak Struk, Kirim WhatsApp, Transaksi Baru. If the printer fails, keep the sale and show "Cetak ulang" queue.
- Receipt preview 58 mm and 80 mm.
```

## Prompt 2C — Aplikasi kasir: riwayat, stok, sinkronisasi dan pengaturan

```text
Using the POS UMKM design system, design the remaining Android cashier app screens (tablet landscape and phone portrait, light and dark).

- Transaction history for the current shift: search by receipt number, status badges (Tersimpan di perangkat, Terkirim, Gagal, Konflik), reprint without creating a new transaction.
- Refund and exchange (online only): select original receipt and items, reason, approval, exchange with price difference; show "Butuh koneksi internet" state when offline.
- Stock: check stock in Toko and Gudang, request items from Gudang, receive internal transfer (partial receive).
- Sync center: last successful sync, pending / failed / conflict / rejected lists with safe error messages, "Sinkronkan sekarang" button, storage almost full warning, encrypted local backup and restore.
- Settings: language (Bahasa Indonesia / English), theme (Terang / Gelap / Sistem), printer pairing (Bluetooth / USB) with test print and cash drawer test, barcode scanner test, receipt size, about and app version, sign out cashier.
- Forced update screen when the app version is no longer supported, while still allowing pending transactions to be sent.
```

## Prompt 3 — Pemeriksaan tema, bahasa dan kondisi layar

```text
Review every screen produced for POS UMKM and fix gaps:
1. Each screen exists in light and dark theme; check contrast (WCAG 2.2 AA), charts, status badges, offline banner and receipt preview in dark mode.
2. Switch all copy to English and confirm no truncation or overlap in buttons, table headers, KPI cards, cart totals and navigation; money shows "IDR 12,500" in English and "Rp12.500" in Indonesian.
3. Each data screen has loading (skeleton), empty, error, offline and no-permission states. Cashier views never show cost price, margin or COGS.
4. Cashier app touch targets are at least 48 dp, totals and the pay button stay visible, and offline status plus pending count are always visible.
5. Destructive or sensitive actions (void, refund, period reopen, revoke device) have confirmation, reason input and approval where required.
Produce a short checklist of the fixes you made.
```

## Prompt 4 — Pembayaran QRIS merchant, transfer, tempo, kasbon dan pelanggan

Jalankan pada berkas POS.pen yang sudah ada. Prompt ini merevisi frame QRIS statis dan baris "QRIS dinamis · Via penyedia QRIS · Otomatis (callback)" di Pengaturan, lalu menambah layar untuk [PAY-01, PAY-08, POS-07, POS-11 dan POS-15](prd.md#3-kebutuhan-mvp-dan-kriteria-penerimaan).

```text
Using the existing POS UMKM design system and components in this file (Sidebar, TopBar, Cart Bar, sheets, StatusBadge, SyncStatusBar, approval modal), add and revise screens for merchant-owned QRIS, bank transfer, credit sales (tempo), store credit (kasbon) and customers. Keep every existing frame name pattern. Produce each new screen for phone portrait and tablet landscape (cashier app) or desktop and mobile (web dashboard), in light and dark, with loading, empty, error and offline states. Indonesian copy by default; English must fit.

PRODUCT RULES (do not design around them)
- No payment gateway or aggregator. The merchant uses its own QRIS. The app turns the merchant's static QRIS into a dynamic QR with the bill amount filled in, generated on the device, also offline. There is no automatic paid notification: a QRIS or transfer payment stays "Menunggu konfirmasi" until confirmed by the cashier or verified by Owner/Admin, depending on the per-method rule.
- One active QR per bill, with an expiry. Late, duplicate or post-cancel payments become an overpayment item in the review queue for refund or deposit.
- Kasbon online: exceeding the customer limit needs supervisor approval. Kasbon offline: allowed without a limit check; after sync, over-limit kasbon is flagged in the review queue without cancelling the sale.
- Tempo and kasbon always require a customer.

1. WEB · PENGATURAN · PAJAK & PEMBAYARAN (revise)
- Replace the "QRIS dinamis · Via penyedia QRIS · Otomatis (callback)" row with "QRIS merchant · <nama merchant> · Konfirmasi kasir / Verifikasi Owner".
- "Daftarkan QRIS" flow: upload or scan the merchant's static QRIS image; validation result showing merchant name, NMID, city and acquirer; reject states for "Bukan QRIS valid" and "QR ini sudah dinamis"; confirm with Owner PIN; audit note "Perubahan QRIS tercatat di log". Allow several QRIS methods, each with its own receiving account and verification rule.
- Add Owner actions "Ganti QRIS" and "Nonaktifkan QRIS" per active method. For replacement, reuse upload, scan and validation. Compare "Saat ini" and "Pengganti" by merchant name, NMID, acquirer and masked receiving account before confirmation.
- For both actions, show the affected method, number and total of pending bills, a "Lihat tagihan" link and a warning that offline devices receive changes only after sync. Include the zero-pending state. Require Owner PIN and show the audit note. Cancel, invalid PIN or failed save leaves the current method unchanged.
- On success show the replacement or a "Nonaktif" badge. Keep the original merchant and account visible in payment history and pending verification. Other methods are unaffected.
- Kasbon settings: default limit per customer, who can change limits (online only).

2. KASIR · BAYAR — QRIS (revise "Bayar — QRIS statis", phone and tablet)
- Large dynamic QR with the amount, merchant name and NMID under it, "Nominal sudah terisi otomatis" helper, countdown to expiry, "Buat ulang QR" after expiry (old QR marked invalid).
- Primary actions per rule: "Sudah dibayar — konfirmasi" (cashier confirmation, optional reference or photo) or "Tandai menunggu verifikasi" (Owner/Admin rule). Struk shows "BELUM LUNAS" while pending.
- States: offline (QR still shown, banner "Offline — QR tetap bisa dipindai, konfirmasi akan dikirim saat online"), expired, cancelled cart with a pending QR, payment confirmed.
- After sync, use the replacement for new QR codes and remove inactive methods from new payment choices. For an existing active QR show "QR ini masih memakai rekening lama" with the original merchant and countdown. Keep it pending under the original verification rule. Never switch its destination or generate a second active QR. After expiry, offer the replacement or "Pilih metode lain" if disabled. For a payment already reported, keep verification available without asking the customer to pay again.

3. KASIR · BAYAR — TRANSFER, TEMPO, CAMPURAN (phone versions)
- Phone portrait versions of the existing tablet frames "Bayar — Tempo", "Bayar — Transfer & uang muka" and "Bayar — Campuran (split)".

4. KASIR · KASBON
- Kasbon payment screen: customer, limit, current balance, balance after this sale, due date.
- Over-limit state online: opens the supervisor approval modal with the excess amount.
- Offline state: notice "Limit tidak dicek saat offline · akan ditinjau setelah sinkron".

5. KASIR · PILIH / TAMBAH PELANGGAN (phone sheet and tablet panel)
- Search by name or phone, recent customers, balance and limit chips; "Tambah pelanggan" form (name, optional phone); offline-created customer badge "Belum tersinkron".

6. WEB · PELANGGAN (new page under the existing "Pelanggan" sidebar item)
- List: name, phone, limit, piutang balance, overdue amount, last visit; filters and search; "Kemungkinan duplikat" badge for customers with the same phone, with a merge review action.
- Detail: profile, limit editing (permission, online), open invoices (tempo and kasbon) with aging, payment history, "Catat pembayaran" linking to the existing receivables allocation sheet. Delete disabled while a balance remains.
- Due date list per customer; leave a disabled "Kirim pengingat · segera hadir" button (the channel is still undecided).

7. WEB · ANTREAN TINJAU (extend the existing review queue)
- New item types: "Kelebihan bayar QRIS" (late or duplicate payment: refund or move to deposit) and "Kasbon melebihi limit" (created offline: accept, contact customer, or adjust limit), each with the original receipt, cashier, device and amounts.
```

## Di luar cakupan desain MVP

Multi-outlet, gudang pusat, purchase order, layar dapur digital, loyalitas, QRIS yang diterbitkan bank atau aggregator dengan konfirmasi otomatis, payment gateway, integrasi marketplace dan ojol, payroll, aplikasi iOS dan konsol superadmin mengikuti batas rilis di [PRD](prd.md#6-batas-rilis-dan-kelulusan-pilot).

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| 0.1 | 17 Desember 2026 | Susun prompt desain untuk sistem desain, dashboard web, aplikasi kasir, tema gelap dan dua bahasa. |
| 0.2 | 19 Desember 2026 | Tambahkan prompt 4 untuk QRIS milik merchant, transfer, tempo, kasbon dan pelanggan sesuai PRD v0.18. |
| 0.3 | 21 Desember 2026 | Lengkapi prompt 4 dengan alur ganti dan nonaktifkan QRIS merchant serta penanganan tagihan aktif di kasir. |
