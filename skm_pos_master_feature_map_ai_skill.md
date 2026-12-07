# 📘 SKM INTEGRATE POS - ERP (Master Feature Map & AI Skill)

> **គោលបំណងឯកសារនេះ៖** ប្រើជា «ផែនទីចងចាំប្រព័ន្ធ» សម្រាប់ Repository **`skm-pos-system`** (បង្កើតដោយ **Tang Sopheng**)។ រាល់ពេលបើក Chat ថ្មី ឬចង់អភិវឌ្ឍមុខងារថ្មី សូមភ្ជាប់ឯកសារនេះ ដើម្បីឱ្យ AI ដឹងច្បាស់ ១០០% ថា **មុខងារណាមានរួចហើយ** និង **ច្បាប់អ្វីខ្លះដែលត្រូវគោរព**។

---

## 1. ស្ថាបត្យកម្មគោល (Core Architecture — v12.52)
* **Multi-Branch URL:** `index.html?branch=<BRANCH_ID>` (ឧ. `SAMPOVPICH`, `branch_1`)
* **Backend / Cloud Sync:** Supabase (`branch_store`, `pos_products`, `pos_orders`, `pos_customers`, `pos_expenses`, `pos_history_logs`, `pos_daily_summary`, `branch_licenses`, Storage Bucket: `shop_assets`)
* **Low-Egress Sync Engine (`main.js`):** ឆែកតែ `branch_store.updated_at` (~50 bytes) មុនទាញទិន្នន័យធំ និងផ្អាក Auto-Sync ពេលបិទ Tab
* **Offline-First & Safety (`main.js`):**
  * Atomic Checkout Queue (`pending_order_queue` + RPC `create_order_and_deduct_stock` / `deduct_stock_safely`)
  * Daily IndexedDB Auto-Backup (រក្សាទុក ៧ ថ្ងៃ មិនឱ្យពេញ `localStorage`)
  * Universal Daily Summary Rollup (`pos_daily_summary`) សម្រាប់របាយការណ៍ 3M / 6M / 1Y / 3Y+
  * Old-Invoice COGS & Profit Recalculator (`openRecalculateCogsModal`) សម្រាប់ជួសជុលប្រាក់ចំណេញដក (-)

---

## 2. ឯកសារគោលក្នុង Root Folder (Core Files)
| ឯកសារ | មុខងារសំខាន់ៗ |
| :--- | :--- |
| `index.html` | ផ្ទាំង POS & ERP មេ (Dashboard, Inventory, POS, Customers, Invoices/Unpaid, Expenses, History, Settings, About, Modals, Lightbox Zoom, Adaptive Contrast) |
| `main.js` | Core Sync, 3-Language i18n (KM/EN/ZH), License Guard (Anti-MultiRow), Image Cloud Upload (`shop_assets`), Formal Boxed A4 Vector Print, Mobile PNG Share/Save, Expiry Telegram Alert, COGS Recalc |
| `pos.js` | ប្រព័ន្ធលក់ POS, Barcode Scan, Bakong Dynamic KHQR, Checkout (Paid / Unpaid / Pre-order), Exchange Rate, Table Selection |
| `inventory.js` | គ្រប់គ្រងស្តុក (Grid / Compact / List View), CSV Import/Export, Auto Barcode, Expiry, Condition |
| `finance.js` | វិក្កយបត្រ, ទូទាត់ប្រាក់ជំពាក់ (Debt Payment), ការចំណាយ (Expenses), Export Excel |
| `customer.js` | គ្រប់គ្រងអតិថិជន, ប្រវត្តិទិញ, Export/Import JSON |
| `auth.js` | Login (Glassmorphism + 100 Wallpapers), Roles (`admin`, `manager`, `sales`, `warehouse`), Recovery PIN |
| `theme.js` & `all_luxury_themes.js` | Dark/Light Mode, Accent Colors, 52+ Luxury Themes, Custom Brand Theme, Seasonal Effects, Branch-Wide Theme Sync |

---

## 3. មុខងារ Plugin & Add-ons ដែល «មានរួចអស់ហើយ» (ហាមបង្កើតជាន់គ្នា!)
### ក. Bundled Plugins (ផ្ទុកស្រាប់ក្នុង `index.html`)
* **`all_pos_plugins.js`, `all_pos_plugins_2.js`, `all_pos_plugins_3.js`:**
  * ⏸️ **Hold Order** (ផ្អាកកន្ត្រក & បន្តលក់)
  * 💵 **Quick Cash** (ប៊ូតុងលុយរហ័ស)
  * និងឧបករណ៍ជំនួយ POS ជាច្រើនទៀត (គ្រប់គ្រង On/Off តាម `active_plugins`)
* **`pos_advanced_suite.js`:** ជម្រើស Modifiers (Size / កម្រិតស្ករ / ទឹកកក / Topping / កំណត់ចំណាំ)
* **`pro_erp_addons.js` & `pwa_app_installer.js`:** ERP Add-ons & PWA Install Prompt

### ខ. Lazy-Loaded Pro Plugins (ផ្ទុកតែពេលបើកក្នុង `sysSettings.proFeatures` / `erpFeatures` / `masterVault`)
* **🍽️ F&B / ភោជនីយដ្ឋាន:** `pos_dinein_table_tabs.js`, `pos_spicy_noodle_pro.js`, `pos_noodle_hotpot_dual.js` (បំបែកមីហឹរ + ហតផត)
* **💊 ឱសថស្ថាន (Pharmacy):**
  * `pos_pharmacy_pro.js` (Dose Packs / ថ្នាំផ្សំ)
  * `pos_pharmacy_price_audit.js` (**v12.52** — Double Lock សម្រាប់ `SAMPOVPICH` ឬ `erpFeatures.priceAudit`): ពិនិត្យលក់ខាត, លក់ $0, ដើម $0, ច្រឡំលុយរៀល `៛➔$`, ឈ្មោះស្ទួន, ខ្វះថ្ងៃផុតកំណត់, ស្កេនអក្សរខុសលើ Internet (បញ្ជីឱសថអាស៊ាន/បារាំង + RxNorm + EN/FR Wiki), ប៊ូតុង `🔎 Google (ថ្នាំ)`, និង `✅ ទទួលថាត្រូវ` (User Authority Whitelist)
* **🏢 ERP Suite:** `erp_suite_core.js`, `erp_control_guard.js`, `erp_stock_brain.js`, `erp_finance_hq.js`, `erp_hq_loyalty_ap.js`, `erp_pro_ops.js`
* **🔐 Master Vault (SHA-256 Locked):** `skm_master_vault_core.js`, `skm_sys_smart_commerce.js`, `skm_sys_vertical_services.js`, `skm_sys_saas_portal.js`
* **⚡ Hardware & Security:** `pos_mobile_speed_suite.js`, `pos_web_bluetooth_printer.js`, `anti_fraud_audit.js`, `expiry_imei_pro.js`

---

## 4. ទំព័រជំនួយ & Demo (Companion Pages)
* `admin_settings.html` — គ្រប់គ្រង Digital Menu & Pro Features
* `menu.html` / `menu_app.html` — Digital Menu សម្រាប់ភ្ញៀវស្កេនកម្ម៉ង់
* `demo_hub.html` — មជ្ឈមណ្ឌល Demo គ្រប់វិស័យ
* `skm_public_demo.html` — **ទំព័រ Public Interactive Demo ៥ វិស័យ** (កាហ្វេ, ម៉ាត, ឱសថស្ថាន, សម្លៀកបំពាក់, សេវាកម្ម — 0 Login, 0 Supabase Egress)
* `skm_ultimate_qr_generator.html` & `skm_pos_52_advanced_themes.html`

---

## 5. ច្បាប់អភិវឌ្ឍន៍ដាច់ខាត (Strict Rules for AI)
1. **ឆែកបញ្ជីខាងលើមុនជានិច្ច** — ហាមស្នើបង្កើតមុខងារដែលមានរួចហើយ (ដូច Hold Order, Quick Cash, Modifiers, KHQR)។
2. **Cache Busting:** រាល់ពេលកែ JS/CSS ត្រូវដំឡើងលេខ `?v=12.xx` ក្នុង `main.js` និង `index.html` ជានិច្ច។
3. **សុវត្ថិភាពសាខា:** មុខងារពិសេសប្រចាំសាខា (ដូច `SAMPOVPICH`) ត្រូវរក្សា Double Lock កុំឱ្យប៉ះពាល់សាខាផ្សេង។
4. **សន្សំ Supabase Egress:** មិនត្រូវរក្សាទុករូប Base64 ធំៗក្នុង Database ទេ — ត្រូវ Upload ទៅ Bucket `shop_assets`។

---

## 6. កូដ Theme ថ្មី៖ «SaaS Clean Light» (ដករចនាបថពី `pos_universal_pos.html` សម្រាប់ដាក់ក្នុង `style.css` ឬ `all_luxury_themes.js`)
```css
/* SKM Theme: SaaS Clean Light (Indigo + Slate) */
:root[data-pos-lux-theme="saas_clean_light"] {
    --bg-dark: #f1f5f9;
    --bg-card: #ffffff;
    --text-main: #0f172a;
    --text-muted: #64748b;
    --border: #e2e8f0;
    --primary: #4f46e5;
    --primary-hover: #4338ca;
    --success: #059669;
    --warning: #d97706;
    --danger: #e11d48;
}
:root[data-pos-lux-theme="saas_clean_light"] .sidebar,
:root[data-pos-lux-theme="saas_clean_light"] .pos-cart,
:root[data-pos-lux-theme="saas_clean_light"] .stat-card {
    background: #ffffff !important;
    border-color: #e2e8f0 !important;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06);
}
:root[data-pos-lux-theme="saas_clean_light"] #topHeaderBar {
    background: #ffffff !important;
    color: #0f172a !important;
    border-bottom: 1px solid #e2e8f0 !important;
}
```