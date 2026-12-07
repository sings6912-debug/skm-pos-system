# SKM INTEGRATE POS - ERP — Architecture & Feature Inventory (v12.54)

> Reference map for `skm-pos-system` (GitHub Pages + Supabase Cloud + LocalStorage/IndexedDB).

## 1. Core Files
- `index.html` — Main POS & ERP shell (KM/EN/ZH), Dashboard, Inventory, POS, Customers, Invoices, Expenses, Logs, Settings, About/Backup.
- `main.js` (v12.52) — Core infrastructure (`window.SKM`), safe storage + IndexedDB 7-day auto-backups, conditional lazy plugin loader, atomic offline order queue, `pos_daily_summary` rollup engine, bulletproof license checker, mobile PNG exporter, formal A4 & thermal printing, old-invoice COGS recalculation modal.
- `pos.js` — Cart pricing, Bakong/ABA/ACLEDA dynamic KHQR generator, multi-printer routing (Electron, Android APK, Web Bluetooth, RawBT, LAN 9100), checkout flow, barcode scanner handler.
- `finance.js` — Invoice pagination, debt settlement, expense tracker, Excel CSV exports.
- `menu.html` + `menu_pro_addons.js` — Customer digital menu (payment slip upload, 1-click GPS share, PNG receipt, split bill, tag filters).

## 2. Installed Plugins & Enterprise Packs (Already Built — Do Not Duplicate)
- `all_pos_plugins.js` — 43 toggleable POS plugins (Quick Cash, Hold/Resume Order, Mini Calculator, Privacy Lock, Sales Goal, Last 10 Sales, Quick Custom Item, Cash Count, Cash Drawer Audit, Wastage Log, Loyalty Points Checker, VIP Birthday Reminder, Staff Commission, Price Tag Printer, Debt Reminder, Margin Calculator, Payment Breakdown, Cash In/Out, Quick Refund, Barcode Generator, Delivery Manager, Reorder List, Shift Handover Log, Opening Float).
- `all_pos_plugins_2.js` — Pack 2 (8 Pro Plugins, default OFF): Staff Attendance QR/GPS, Code-128/39 Barcode & Cup Sticker Pro (30x50mm), Menu Share Hub, Multi-Unit & Wholesale Bonus, Dual-Copy Receipt, Fast-Moving & Dead Stock Analytics, Auto Low-Stock Telegram Alert, Offline Sync Queue.
- `all_pos_plugins_3.js` — Pack 3 (6 Enterprise Modules, default OFF): Serial/IMEI Warranty, Landed Cost Stock-In, Consignment Management, Staff Payroll Pro, Member Pass & Booking, Rental Utility Billing.
- `pos_advanced_suite.js` — Visual Floor Plan, Combo Sets auto-deduction, Shift Management, 3-Mode Order Bar, Pre-set Discount Chips, POS Modifiers (Size/Sugar/Ice/Toppings/Note), Multi-Warehouse Transfer, PIN-gated admin delete controls.
- `pro_erp_addons.js` — Customer Display broadcaster, KDS launcher, Multi-Branch launcher, Suppliers & PO, Stock Audit/Stock-Take, Split Bill, Auto Telegram Z-Report.
- `pos_pharmacy_pro.js` + `pos_pharmacy_price_audit.js` (v12.52) — Hard expiry block, FEFO multi-batch deduction, substitutes, dose packs, dosage sticker labels, wholesale credit tiers, smart price/KHR-as-USD guard, ASEAN/French/RxNorm medicine spell audit.

## 3. New UI & Motion Upgrades (v12.53 – v12.54)
- `skm_motion_ux.js` (v12.53) — 4 zero-spin, zero-text industrial animations mapped to POS workflows (Storefront Open on boot, Barcode Laser Scan on POS entry, Bento Grid Slide on Dashboard, non-blocking Receipt Reveal on checkout paid), controlled cleanly from Settings.
- `skm_ui_upgrade.js` (v12.54) — **SaaS Clean Light** theme toggle in Settings + **Quick Staff PIN Keypad Login** tab on `authScreen`.
- `skm_public_demo.html` — Standalone 5-industry interactive Public Demo (Cafe, Retail, Fashion, Pharmacy, Services) for customer onboarding without touching live Supabase data.
