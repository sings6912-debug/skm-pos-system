// main.js

// ==========================================
// 0. EARLY SETTINGS LOAD
// ==========================================
const LOCAL_POS_THEME_KEYS = ['posLuxuryTheme', 'customBrandTheme', 'seasonalEffect', 'seasonalExpiry'];

window.getLocalPosTheme = function() {
    try {
        const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
        const raw = localStorage.getItem(`ks2_${branchId}_local_pos_theme`);
        return raw ? (JSON.parse(raw) || {}) : {};
    } catch(e) {
        return {};
    }
};

window.saveLocalPosTheme = function(themePatch) {
    try {
        const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
        const merged = Object.assign({}, window.getLocalPosTheme(), themePatch || {});
        localStorage.setItem(`ks2_${branchId}_local_pos_theme`, JSON.stringify(merged));
        if (!window.sysSettings) window.sysSettings = {};
        LOCAL_POS_THEME_KEYS.forEach(k => {
            if (merged[k] !== undefined) window.sysSettings[k] = merged[k];
        });
    } catch(e) {}
};

window.stripLocalThemeForCloud = function(settingsObj) {
    const clean = Object.assign({}, settingsObj || {});
    if (clean.syncBranchTheme === true) {
        const localT = typeof window.getLocalPosTheme === 'function' ? window.getLocalPosTheme() : {};
        LOCAL_POS_THEME_KEYS.forEach(k => {
            if (clean[k] === undefined && localT[k] !== undefined) clean[k] = localT[k];
        });
        return clean;
    }
    LOCAL_POS_THEME_KEYS.forEach(k => delete clean[k]);
    return clean;
};

window.toggleBranchThemeSync = async function(enabled) {
    if (window.currentRole !== 'admin') {
        const chk = document.getElementById('setSyncBranchTheme');
        if (chk) chk.checked = Boolean(window.sysSettings?.syncBranchTheme === true);
        if (typeof window.showToast === 'function') window.showToast('⛔ មានតែ Admin ប៉ុណ្ណោះអាចកំណត់ Theme ទូទាំងសាខាបាន!', true);
        return;
    }
    if (!window.sysSettings) window.sysSettings = {};
    const isOn = Boolean(enabled);
    window.sysSettings.syncBranchTheme = isOn;
    if (isOn) {
        const localT = typeof window.getLocalPosTheme === 'function' ? window.getLocalPosTheme() : {};
        LOCAL_POS_THEME_KEYS.forEach(k => {
            if (localT[k] !== undefined) window.sysSettings[k] = localT[k];
        });
    } else {
        LOCAL_POS_THEME_KEYS.forEach(k => delete window.sysSettings[k]);
    }
    if (typeof window.saveData === 'function') await window.saveData(window.userAccounts);
    if (typeof window.showToast === 'function') {
        window.showToast(isOn
            ? '☁️ បានបើក Sync Theme ទូទាំងសាខានេះ! គ្រប់ម៉ាស៊ីនក្នុងសាខានេះនឹងប្រើ Theme ដូចគ្នា។'
            : '📱 បានបិទ Sync Theme — ឥឡូវ Theme ប្តូរតែលើម៉ាស៊ីននេះប៉ុណ្ណោះ (Local)។');
    }
};


// ==========================================
// 0.2 SKM CORE INFRASTRUCTURE v12.16 (Safe Storage, IndexedDB, Lazy Plugin Loader, Atomic Order Queue)
// ==========================================
window.SKM = window.SKM || {};
window.SKM.version = '12.67';

window.SKM.getBranchId = function() {
    return (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
};

// 🛡️ Safe localStorage write (auto-recovers from QuotaExceededError without crashing POS checkout!)
window.SKM.safeSetItem = function(key, value) {
    try {
        localStorage.setItem(key, value);
        return true;
    } catch (err) {
        console.warn('[SKM Storage] Quota warning on', key, '-> running auto-cleanup...');
        try {
            const toRemove = [];
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith('skm_auto_backup_')) toRemove.push(k);
            }
            toRemove.forEach(k => localStorage.removeItem(k));
            localStorage.setItem(key, value);
            return true;
        } catch (err2) {
            try {
                const br = window.SKM.getBranchId();
                const histKey = `ks2_${br}_hist_pro`;
                if (Array.isArray(window.historyLog) && window.historyLog.length > 200) {
                    window.historyLog = window.historyLog.slice(0, 200);
                    localStorage.setItem(histKey, JSON.stringify(window.historyLog));
                }
                localStorage.setItem(key, value);
                return true;
            } catch (err3) {
                console.error('[SKM Storage] Failed to persist key:', key, err3);
                if (typeof window.showToast === 'function') {
                    window.showToast('⚠️ ទំហំផ្ទុកក្នុង Browser ជិតពេញ — សូម Backup និងសម្អាតទិន្នន័យចាស់!', true);
                }
                return false;
            }
        }
    }
};
window.skmSafeSetItem = window.SKM.safeSetItem;

// 💾 Lightweight IndexedDB Store (50MB–1GB+ capacity for Daily Auto-Backups)
window.SKM.idb = (function() {
    const DB_NAME = 'SKM_POS_STORAGE';
    const STORE = 'kv_store';
    function openDb() {
        return new Promise((resolve, reject) => {
            if (!('indexedDB' in window)) return reject(new Error('No IndexedDB'));
            const req = indexedDB.open(DB_NAME, 1);
            req.onupgradeneeded = () => {
                if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }
    return {
        async set(key, val) {
            const db = await openDb();
            return new Promise((res, rej) => {
                const tx = db.transaction(STORE, 'readwrite');
                tx.objectStore(STORE).put(val, key);
                tx.oncomplete = () => res(true);
                tx.onerror = () => rej(tx.error);
            });
        },
        async get(key) {
            const db = await openDb();
            return new Promise((res, rej) => {
                const tx = db.transaction(STORE, 'readonly');
                const r = tx.objectStore(STORE).get(key);
                r.onsuccess = () => res(r.result);
                r.onerror = () => rej(r.error);
            });
        },
        async keys() {
            const db = await openDb();
            return new Promise((res, rej) => {
                const tx = db.transaction(STORE, 'readonly');
                const r = tx.objectStore(STORE).getAllKeys();
                r.onsuccess = () => res(r.result || []);
                r.onerror = () => rej(r.error);
            });
        },
        async del(key) {
            const db = await openDb();
            return new Promise((res, rej) => {
                const tx = db.transaction(STORE, 'readwrite');
                tx.objectStore(STORE).delete(key);
                tx.oncomplete = () => res(true);
                tx.onerror = () => rej(tx.error);
            });
        }
    };
})();

// ⚡ Smart Conditional Pro-Plugin Lazy Loader (Loads ONLY plugins turned ON for this branch!)
window.SKM._loadedPlugins = window.SKM._loadedPlugins || {};
// 🔐 Pure-JS SHA-256 + Per-Branch Master Owner Entitlement Verifier (Blocks unauthorized branches & manual edits!)
window.SKM.sha256 = function(ascii) {
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    const maxWord = Math.pow(2, 32);
    const words = [], isComp = {}, h = [], k = [];
    let pc = 0;
    for (let c = 2; pc < 64; c++) {
        if (!isComp[c]) {
            for (let i = 0; i < 313; i += c) isComp[i] = c;
            h[pc] = (Math.pow(c, 0.5) * maxWord) | 0;
            k[pc++] = (Math.pow(c, 1 / 3) * maxWord) | 0;
        }
    }
    const utf8 = unescape(encodeURIComponent(String(ascii)));
    const bitLen = utf8.length * 8;
    let pad = utf8 + '\x80';
    while (pad.length % 64 - 56) pad += '\x00';
    for (let i = 0; i < pad.length; i++) words[i >> 2] |= pad.charCodeAt(i) << ((3 - i) % 4) * 8;
    words.push((bitLen / maxWord) | 0, bitLen | 0);
    for (let j = 0; j < words.length;) {
        const w = words.slice(j, j += 16), oldH = h.slice(0);
        for (let i = 0; i < 64; i++) {
            const w15 = w[i - 15], w2 = w[i - 2], a = h[0], e = h[4];
            const t1 = h[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & h[5]) ^ ((~e) & h[6])) + k[i]
                + (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
            const t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));
            h.unshift((t1 + t2) | 0); h.pop(); h[4] = (h[4] + t1) | 0;
        }
        for (let i = 0; i < 8; i++) h[i] = (h[i] + oldH[i]) | 0;
    }
    let out = '';
    for (let i = 0; i < 8; i++) for (let j = 3; j >= 0; j--) { const b = (h[i] >> (j * 8)) & 255; out += (b < 16 ? '0' : '') + b.toString(16); }
    return out;
};

window.SKM.getVerifiedMasterModules = function() {
    const sys = window.sysSettings || {};
    const mv = sys.masterVault;
    if (!mv || typeof mv !== 'object' || !mv.modules || typeof mv.modules !== 'object' || !mv.sig) return {};
    const curBr = window.SKM.getBranchId().toUpperCase();
    if (String(mv.branchId || '').trim().toUpperCase() !== curBr) return {};
    const enabledKeys = Object.keys(mv.modules).filter(k => mv.modules[k] === true).sort();
    if (!enabledKeys.length) return {};
    const expectedSig = window.SKM.sha256(`SKM_MASTER_VAULT_2026_TS_LOCK|tang sopheng|${curBr}|${enabledKeys.join(',')}`);
    if (String(mv.sig) !== expectedSig) return {};
    const verified = {};
    enabledKeys.forEach(k => { verified[k] = true; });
    return verified;
};

window.SKM.loadActiveProPlugins = function() {
    const sys = window.sysSettings || {};
    const pf = (sys.proFeatures && typeof sys.proFeatures === 'object') ? sys.proFeatures : {};
    const ef = (sys.erpFeatures && typeof sys.erpFeatures === 'object') ? sys.erpFeatures : {};
    const mf = window.SKM.getVerifiedMasterModules();
    const mvAnyOn = Object.keys(mf).length > 0;
    const mvPack1 = Boolean(mf.khqrVoice || mf.aiOcrStockIn || mf.codOnline || mf.tgMiniApp);
    const mvPack2 = Boolean(mf.clinicEmr || mf.repairGarage || mf.schoolTuition);
    const mvPack3 = Boolean(mf.saasMasterPortal);

    const erpAnyOn = Object.values(ef).some(v => v === true);
    const erpPackA = Boolean(ef.creditLimit || ef.makerChecker || ef.threeWayMatch);
    const erpPackB = Boolean(ef.smartReorder || ef.abcAnalytics || ef.lotRecall);
    const erpPackC = Boolean(ef.autoPnL || ef.hqCentral);
    const erpPackD = Boolean(ef.profitRadar || ef.apAging || ef.crossLoyalty || ef.hqPromoPush);
    const erpPackE = Boolean(ef.blindClose || ef.bankRecon || ef.promoEngine || ef.quoteVat || ef.winBackCrm || ef.cycleCount);
    const priceAuditOn = Boolean(ef.priceAudit) || (Boolean(pf.pharmacyPriceAudit) && window.SKM.getBranchId().toUpperCase() === 'SAMPOVPICH');

    const specs = [
        { id: 'skm-dinein-table-tabs', src: 'pos_dinein_table_tabs.js?v=12.8', on: Boolean(pf.restaurantPro || pf.spicyNoodlePro || pf.kitchenAutoPrint || sys.toggleTableFeature) },
        { id: 'skm-spicy-noodle-pro',  src: 'pos_spicy_noodle_pro.js?v=12.8',  on: Boolean(pf.spicyNoodlePro) },
        { id: 'skm-noodle-hotpot-dual', src: 'pos_noodle_hotpot_dual.js?v=12.46', on: Boolean(pf.noodleHotpotDual) },
        { id: 'skm-pharmacy-pro',      src: 'pos_pharmacy_pro.js',             on: Boolean(pf.pharmacyPro) },
        { id: 'skm-salon-pro',         src: 'pos_salon_pro.js?v=12.60',        on: Boolean(pf.salonPro) },
        { id: 'skm-pharmacy-price-audit', src: 'pos_pharmacy_price_audit.js?v=12.52', on: priceAuditOn },
        { id: 'skm-erp-suite-core',    src: 'erp_suite_core.js?v=12.32',       on: erpAnyOn },
        { id: 'skm-erp-control-guard', src: 'erp_control_guard.js?v=12.32',    on: erpPackA },
        { id: 'skm-erp-stock-brain',   src: 'erp_stock_brain.js?v=12.32',      on: erpPackB },
        { id: 'skm-erp-finance-hq',    src: 'erp_finance_hq.js?v=12.32',       on: erpPackC },
        { id: 'skm-erp-hq-loyalty-ap', src: 'erp_hq_loyalty_ap.js?v=12.33',    on: erpPackD },
        { id: 'skm-erp-pro-ops',       src: 'erp_pro_ops.js?v=12.36',          on: erpPackE },
        { id: 'skm-master-vault-core', src: 'skm_master_vault_core.js?v=12.42', on: mvAnyOn },
        { id: 'skm-sys-smart-commerce', src: 'skm_sys_smart_commerce.js?v=12.42', on: mvPack1 },
        { id: 'skm-sys-vertical-services', src: 'skm_sys_vertical_services.js?v=12.42', on: mvPack2 },
        { id: 'skm-sys-saas-portal',   src: 'skm_sys_saas_portal.js?v=12.42',  on: mvPack3 },
        { id: 'skm-mobile-speed-suite',src: 'pos_mobile_speed_suite.js?v=12.29', on: Boolean(pf.mobileSpeedSuite) },
        { id: 'skm-web-bt-printer',    src: 'pos_web_bluetooth_printer.js',    on: Boolean(pf.webBluetoothPrinter || sys.silentPrintMode === 'web_bluetooth') },
        { id: 'skm-anti-fraud-audit',  src: 'anti_fraud_audit.js',             on: Boolean(pf.antiFraudAudit || pf.antiFraudTelegram) },
        { id: 'skm-expiry-imei-pro',   src: 'expiry_imei_pro.js',              on: Boolean(pf.expiryAlert || pf.serialImei || sys.expiry) }
    ];

    specs.forEach(sp => {
        if (!sp.on) return;
        if (window.SKM._loadedPlugins[sp.id] || document.getElementById(sp.id)) return;
        window.SKM._loadedPlugins[sp.id] = 'loading';
        const sc = document.createElement('script');
        sc.id = sp.id;
        sc.src = sp.src;
        sc.async = false;
        sc.onload = () => {
            window.SKM._loadedPlugins[sp.id] = 'loaded';
            if (typeof window.syncAdvancedPosButtons === 'function') {
                try { window.syncAdvancedPosButtons(); } catch(_) {}
            }
        };
        sc.onerror = () => { delete window.SKM._loadedPlugins[sp.id]; };
        (document.body || document.head).appendChild(sc);
    });
};
window.skmLoadActiveProPlugins = window.SKM.loadActiveProPlugins;

// 🔄 Persistent Atomic Checkout Queue (Prevents lost orders & half-deducted stock on network drops)
window.SKM.getOrderQueueKey = function() {
    return `ks2_${window.SKM.getBranchId()}_pending_order_queue`;
};

window.SKM.readPendingOrderQueue = function() {
    try {
        const arr = JSON.parse(localStorage.getItem(window.SKM.getOrderQueueKey()) || '[]');
        return Array.isArray(arr) ? arr : [];
    } catch(e) { return []; }
};

window.SKM.writePendingOrderQueue = function(arr) {
    window.SKM.safeSetItem(window.SKM.getOrderQueueKey(), JSON.stringify(arr || []));
};

window.SKM.enqueuePendingOrder = function(entry) {
    if (!entry || !entry.order || !entry.order.id) return;
    const q = window.SKM.readPendingOrderQueue();
    if (!q.some(x => x && x.order && x.order.id === entry.order.id)) {
        q.push(entry);
        window.SKM.writePendingOrderQueue(q);
    }
};

window.SKM._flushingQueue = false;
window.SKM.flushPendingOrderQueue = async function() {
    if (window.SKM._flushingQueue || !window.supabaseClient || !navigator.onLine) return { synced: 0, remaining: window.SKM.readPendingOrderQueue().length };
    const queue = window.SKM.readPendingOrderQueue();
    if (!queue.length) return { synced: 0, remaining: 0 };

    window.SKM._flushingQueue = true;
    let syncedCount = 0;
    const remaining = [];

    try {
        for (let idx = 0; idx < queue.length; idx++) {
            const job = queue[idx];
            if (!job || !job.order || !job.order.id) continue;
            const bId = job.order.branch_id || window.SKM.getBranchId();
            const deducts = Array.isArray(job.stockDeductions) ? job.stockDeductions : [];
            let jobOk = false;

            try {
                // Path A: Atomic PostgreSQL RPC (order insert + stock deduction inside 1 DB transaction!)
                if (window.SKM._atomicRpcAvailable !== false) {
                    const { error: rpcErr } = await window.supabaseClient.rpc('create_order_and_deduct_stock', {
                        p_order: job.order,
                        p_deductions: deducts,
                        p_skip_stock: Boolean(job.skipStock)
                    });
                    if (!rpcErr) {
                        jobOk = true;
                    } else {
                        const errMsg = String(rpcErr.message || rpcErr.code || '');
                        if (rpcErr.code === '42883' || rpcErr.code === 'PGRST202' || /does not exist|Could not find the function/i.test(errMsg)) {
                            window.SKM._atomicRpcAvailable = false;
                        } else {
                            throw rpcErr;
                        }
                    }
                }

                // Path B: Safe Idempotent Fallback (upsert pos_orders + deduct_stock_safely)
                if (!jobOk) {
                    const { error: ordErr } = await window.supabaseClient
                        .from('pos_orders')
                        .upsert([job.order], { onConflict: 'id' });
                    if (ordErr) throw ordErr;

                    if (!job.skipStock && !job.stockDone && deducts.length > 0) {
                        for (const sd of deducts) {
                            const deductQty = parseInt(sd.qty, 10) || 1;
                            const { error: stockErr } = await window.supabaseClient.rpc('deduct_stock_safely', {
                                p_product_id: sd.id,
                                p_branch_id: bId,
                                deduct_qty: deductQty
                            });
                            if (stockErr) {
                                const localProd = (window.inventory || []).find(p => p && String(p.id) === String(sd.id));
                                if (localProd) {
                                    await window.supabaseClient.from('pos_products')
                                        .update({ qty: Math.max(0, parseFloat(localProd.qty) || 0), updated_at: new Date().toISOString() })
                                        .eq('id', String(localProd.id))
                                        .eq('branch_id', bId);
                                }
                            }
                        }
                        job.stockDone = true;
                    }
                    jobOk = true;
                }
            } catch (err) {
                console.warn('[SKM Queue] Retry scheduled for order', job.order.id, err?.message || err);
            }

            if (jobOk) syncedCount++;
            else remaining.push(job);
        }

        window.SKM.writePendingOrderQueue(remaining);
        if (syncedCount > 0 && typeof window.touchCloudSync === 'function') {
            await window.touchCloudSync();
        }
    } finally {
        window.SKM._flushingQueue = false;
    }
    return { synced: syncedCount, remaining: remaining.length };
};
window.flushPendingOrderQueue = window.SKM.flushPendingOrderQueue;

window.addEventListener('online', () => {
    setTimeout(async () => {
        const res = await window.SKM.flushPendingOrderQueue();
        if (res.synced > 0 && typeof window.showToast === 'function') {
            window.showToast(`☁️ បាន Sync វិក្កយបត្រ Offline ចំនួន ${res.synced} សន្លឹកឡើង Cloud ជោគជ័យ!`);
        }
    }, 1200);
});

// ==========================================
// 📊 UNIVERSAL MULTI-BRANCH DAILY SUMMARY ROLLUP ENGINE v12.46
// Works for ALL shops on 1 Supabase server (Retail, Cafe, Pharmacy, Restaurant, Dual Noodle+HotPot)
// Keeps 3M / 6M / 1Y / 3Y+ revenue, COGS, expenses & profit intact even after archiving old bills!
// ==========================================
window.SKM.MAX_LOCAL_INVOICES = 1000;
window.SKM._liveOrdersTruncated = false;
window.SKM._dailySummaryTableMissing = false;

window.SKM.slimInvoiceItem = function(it) {
    if (!it || typeof it !== 'object') return it;
    const copy = Object.assign({}, it);
    if (typeof copy.image === 'string' && (copy.image.startsWith('data:image/') || copy.image.length > 260)) {
        delete copy.image;
    }
    if (typeof copy.desc === 'string' && copy.desc.length > 160) delete copy.desc;
    if (typeof copy.description === 'string' && copy.description.length > 160) delete copy.description;
    return copy;
};

window.SKM.slimInvoicesForLocal = function(invArr) {
    if (!Array.isArray(invArr)) return [];
    const sorted = invArr.filter(Boolean).slice().sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
    const capped = sorted.slice(0, window.SKM.MAX_LOCAL_INVOICES);
    return capped.map(inv => {
        if (!inv || !Array.isArray(inv.items)) return inv;
        let hasHeavy = false;
        for (let i = 0; i < inv.items.length; i++) {
            const img = inv.items[i] && inv.items[i].image;
            if (typeof img === 'string' && (img.startsWith('data:image/') || img.length > 260)) { hasHeavy = true; break; }
        }
        if (!hasHeavy) return inv;
        return Object.assign({}, inv, { items: inv.items.map(window.SKM.slimInvoiceItem) });
    });
};

window.SKM.dailySummary = (function() {
    let rollupTimer = null;

    function getBranch() {
        return window.SKM.getBranchId();
    }
    function getStorageKey() {
        return `ks2_${getBranch()}_daily_summary_v1`;
    }
    function toIsoDate(tsOrVal) {
        if (!tsOrVal) return '';
        if (typeof tsOrVal === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(tsOrVal.trim())) return tsOrVal.trim();
        const dt = tsOrVal instanceof Date ? tsOrVal : new Date(tsOrVal);
        if (isNaN(dt.getTime())) return '';
        const p = n => String(n).padStart(2, '0');
        return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
    }
    function getInvTimestamp(inv) {
        if (!inv) return 0;
        const ts = Number(inv.timestamp) || parseInt(String(inv.id || '').split('_')[1], 10) || Date.parse(inv.date || '') || 0;
        return Number.isFinite(ts) ? ts : 0;
    }
    function loadLocal() {
        try {
            const raw = localStorage.getItem(getStorageKey());
            const parsed = raw ? JSON.parse(raw) : {};
            window.dailySummaries = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
        } catch (_) {
            window.dailySummaries = {};
        }
        return window.dailySummaries;
    }
    function saveLocal() {
        if (!window.dailySummaries || typeof window.dailySummaries !== 'object') window.dailySummaries = {};
        window.SKM.safeSetItem(getStorageKey(), JSON.stringify(window.dailySummaries));
    }

    function detectDualSideFallback(it, invById) {
        if (typeof window.skmGetNoodleHotpotSide === 'function') {
            try { return window.skmGetNoodleHotpotSide(it); } catch (_) {}
        }
        const cfg = (window.sysSettings && window.sysSettings.nhDualConfig) || {};
        const lookupId = String((it.isSpicyBowl && it.baseProdId) ? it.baseProdId : (it.id || '')).trim();
        if (lookupId && cfg.items && (cfg.items[lookupId] === 'noodle' || cfg.items[lookupId] === 'hotpot')) return cfg.items[lookupId];
        if (it.nhSide === 'noodle' || it.nhSide === 'hotpot') return it.nhSide;
        const origP = lookupId && invById ? invById.get(lookupId) : null;
        const cat = String(it.category || (origP && origP.category) || '').trim();
        if (cat && cfg.categories && (cfg.categories[cat] === 'noodle' || cfg.categories[cat] === 'hotpot')) return cfg.categories[cat];
        const txt = (cat + ' ' + String(it.baseName || it.name || '')).toLowerCase();
        if (/hot\s*pot|hotpot|ហតផត|ស៊ុបចិន|ស៊ុប|ម៉ាឡា|mala|shabu|sukiyaki|ឆ្នាំង|soup|hp\b/.test(txt)) return 'hotpot';
        return 'noodle';
    }

    function computeDayRow(dateStr, dayInvoices, dayExpenses, isArchived = false) {
        const invById = new Map((window.inventory || []).filter(Boolean).map(p => [String(p.id), p]));
        const rate = parseFloat(window.cartRate || window.sysSettings?.exchangeRate || 4000) || 4000;
        const isDual = Boolean(window.sysSettings && window.sysSettings.proFeatures && window.sysSettings.proFeatures.noodleHotpotDual);

        let invCount = 0, revenue = 0, unpaid = 0, cogs = 0, discount = 0, expenses = 0;
        const dual = {
            noodleRev: 0, hotpotRev: 0, noodleCost: 0, hotpotCost: 0,
            noodleQty: 0, hotpotQty: 0, noodleInvCount: 0, hotpotInvCount: 0
        };

        (dayInvoices || []).forEach(inv => {
            if (!inv) return;
            const st = String(inv.status || 'unpaid').toLowerCase();
            if (st === 'void' || st === 'cancelled' || st === 'refunded') return;
            invCount++;
            const totAmt = parseFloat(inv.totalAmount !== undefined ? inv.totalAmount : (inv.total || 0)) || 0;
            if (st === 'paid') {
                revenue += totAmt;
            } else {
                const invPaid = parseFloat(inv.paidUsd !== undefined ? inv.paidUsd : (inv.paidAmount || 0)) || 0;
                const rem = totAmt - invPaid;
                if (rem > 0) unpaid += rem;
                revenue += invPaid;
            }
            discount += parseFloat(inv.discount || 0) || 0;

            const items = Array.isArray(inv.items) ? inv.items.filter(Boolean) : [];
            let rawSum = 0;
            const parsedLines = items.map(it => {
                const qty = parseFloat(it.cartQty !== undefined ? it.cartQty : it.qty) || 1;
                const priceUsd = parseFloat(it.price) > 0 ? parseFloat(it.price) : ((parseFloat(it.riel) || 0) / rate);
                const lineRev = priceUsd * qty;
                const baseId = String((it.skmVariantMeta && it.skmVariantMeta.parentId) || (it.skmBundleMeta && it.skmBundleMeta.parentId) || ((it.isSpicyBowl && it.baseProdId) ? it.baseProdId : (it.id || '')));
                const origP = invById.get(baseId) || (window.inventory || []).find(p => p && p.name === it.name);
                const baseUnitCost = origP ? (parseFloat(origP.cost) || 0) : 0;
                const fallbackCost = it.skmBundleMeta ? (baseUnitCost * Math.max(1, parseInt(it.skmBundleMeta.deductQty) || 14)) : baseUnitCost;
                const unitCost = parseFloat(it.cost) || fallbackCost;
                cogs += (unitCost * qty);
                rawSum += lineRev;
                return { it, qty, lineRev, lineCost: unitCost * qty };
            });

            if (isDual && parsedLines.length) {
                let alloc = 0;
                let hasN = false, hasH = false;
                parsedLines.forEach((ln, idx) => {
                    const isLast = idx === parsedLines.length - 1;
                    const netRev = isLast ? Math.max(0, totAmt - alloc) : (rawSum > 0 ? Number(((ln.lineRev / rawSum) * totAmt).toFixed(4)) : 0);
                    alloc += netRev;
                    const side = detectDualSideFallback(ln.it, invById);
                    if (side === 'hotpot') {
                        dual.hotpotRev += netRev;
                        dual.hotpotCost += ln.lineCost;
                        dual.hotpotQty += ln.qty;
                        hasH = true;
                    } else {
                        dual.noodleRev += netRev;
                        dual.noodleCost += ln.lineCost;
                        dual.noodleQty += ln.qty;
                        hasN = true;
                    }
                });
                if (hasN) dual.noodleInvCount++;
                if (hasH) dual.hotpotInvCount++;
            }
        });

        (dayExpenses || []).forEach(exp => {
            if (!exp) return;
            const amt = parseFloat(exp.amount) || 0;
            if (amt > 0) expenses += amt;
        });

        const extra = isDual ? {
            dual: {
                noodleRev: Number(dual.noodleRev.toFixed(4)),
                hotpotRev: Number(dual.hotpotRev.toFixed(4)),
                noodleCost: Number(dual.noodleCost.toFixed(4)),
                hotpotCost: Number(dual.hotpotCost.toFixed(4)),
                noodleQty: Number(dual.noodleQty.toFixed(2)),
                hotpotQty: Number(dual.hotpotQty.toFixed(2)),
                noodleInvCount: dual.noodleInvCount,
                hotpotInvCount: dual.hotpotInvCount
            }
        } : {};

        return {
            branch_id: getBranch(),
            summary_date: dateStr,
            inv_count: invCount,
            revenue: Number(revenue.toFixed(4)),
            unpaid: Number(unpaid.toFixed(4)),
            cogs: Number(cogs.toFixed(4)),
            expenses: Number(expenses.toFixed(4)),
            discount: Number(discount.toFixed(4)),
            extra_json: extra,
            is_archived: Boolean(isArchived),
            updated_at: new Date().toISOString()
        };
    }

    function rowDiffers(a, b) {
        if (!a || !b) return true;
        if (Number(a.inv_count) !== Number(b.inv_count)) return true;
        if (Math.abs((Number(a.revenue) || 0) - (Number(b.revenue) || 0)) > 0.005) return true;
        if (Math.abs((Number(a.unpaid) || 0) - (Number(b.unpaid) || 0)) > 0.005) return true;
        if (Math.abs((Number(a.cogs) || 0) - (Number(b.cogs) || 0)) > 0.005) return true;
        if (Math.abs((Number(a.expenses) || 0) - (Number(b.expenses) || 0)) > 0.005) return true;
        if (Boolean(a.is_archived) !== Boolean(b.is_archived)) return true;
        const da = (a.extra_json && a.extra_json.dual) || null;
        const db = (b.extra_json && b.extra_json.dual) || null;
        if (Boolean(da) !== Boolean(db)) return true;
        if (da && db) {
            if (Math.abs((Number(da.noodleRev) || 0) - (Number(db.noodleRev) || 0)) > 0.005) return true;
            if (Math.abs((Number(da.hotpotRev) || 0) - (Number(db.hotpotRev) || 0)) > 0.005) return true;
        }
        return false;
    }

    async function upsertRowsToCloud(rows) {
        if (!Array.isArray(rows) || !rows.length) return { ok: true, count: 0 };
        loadLocal();
        rows.forEach(r => {
            if (r && r.summary_date) window.dailySummaries[r.summary_date] = r;
        });
        saveLocal();

        if (!window.supabaseClient || !navigator.onLine || window.SKM._dailySummaryTableMissing) {
            return { ok: false, offline: true, count: rows.length };
        }
        try {
            for (let i = 0; i < rows.length; i += 100) {
                const { error } = await window.supabaseClient
                    .from('pos_daily_summary')
                    .upsert(rows.slice(i, i + 100), { onConflict: 'branch_id,summary_date' });
                if (error) {
                    const msg = String(error.message || error.code || '');
                    if (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|Could not find the table/i.test(msg)) {
                        window.SKM._dailySummaryTableMissing = true;
                        console.info('[SKM DailySummary] Table pos_daily_summary not created yet — using local cache only.');
                    }
                    return { ok: false, error: msg, count: 0 };
                }
            }
            return { ok: true, count: rows.length };
        } catch (err) {
            return { ok: false, error: err?.message || String(err), count: 0 };
        }
    }

    async function fetchAllFromCloud() {
        loadLocal();
        if (!window.supabaseClient || !navigator.onLine || window.SKM._dailySummaryTableMissing) return window.dailySummaries;
        try {
            const { data, error } = await window.supabaseClient
                .from('pos_daily_summary')
                .select('summary_date, inv_count, revenue, unpaid, cogs, expenses, discount, extra_json, is_archived, updated_at')
                .eq('branch_id', getBranch())
                .order('summary_date', { ascending: true });
            if (error) {
                const msg = String(error.message || error.code || '');
                if (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|Could not find the table/i.test(msg)) {
                    window.SKM._dailySummaryTableMissing = true;
                }
                return window.dailySummaries;
            }
            if (Array.isArray(data)) {
                data.forEach(r => {
                    if (r && r.summary_date) {
                        window.dailySummaries[r.summary_date] = {
                            branch_id: getBranch(),
                            summary_date: r.summary_date,
                            inv_count: Number(r.inv_count) || 0,
                            revenue: Number(r.revenue) || 0,
                            unpaid: Number(r.unpaid) || 0,
                            cogs: Number(r.cogs) || 0,
                            expenses: Number(r.expenses) || 0,
                            discount: Number(r.discount) || 0,
                            extra_json: (r.extra_json && typeof r.extra_json === 'object') ? r.extra_json : {},
                            is_archived: Boolean(r.is_archived),
                            updated_at: r.updated_at || ''
                        };
                    }
                });
                saveLocal();
            }
        } catch (_) {}
        return window.dailySummaries;
    }

    function getOldestLiveDateIso() {
        let minTs = Infinity;
        (window.invoices || []).forEach(inv => {
            const ts = getInvTimestamp(inv);
            if (ts > 0 && ts < minTs) minTs = ts;
        });
        return Number.isFinite(minTs) ? toIsoDate(minTs) : '';
    }

    // Safely roll up ONLY complete live days into pos_daily_summary (never overwrites partial boundary/archived days!)
    async function syncCompleteLiveDays(forceAllComplete = false) {
        loadLocal();
        const invByDate = {};
        const expByDate = {};
        const todayIso = toIsoDate(new Date());

        (window.invoices || []).forEach(inv => {
            const d = toIsoDate(getInvTimestamp(inv));
            if (!d) return;
            if (!invByDate[d]) invByDate[d] = [];
            invByDate[d].push(inv);
        });
        (window.expenses || []).forEach(exp => {
            const ts = Number(exp && exp.timestamp) || Date.parse((exp && exp.date) || '') || 0;
            const d = toIsoDate(ts);
            if (!d) return;
            if (!expByDate[d]) expByDate[d] = [];
            expByDate[d].push(exp);
        });

        const oldestLive = getOldestLiveDateIso();
        const isTruncated = Boolean(window.SKM._liveOrdersTruncated || (window.invoices || []).length >= window.SKM.MAX_LOCAL_INVOICES);
        const allDates = new Set([
            ...Object.keys(invByDate),
            ...(forceAllComplete ? Object.keys(window.dailySummaries || {}) : []),
            todayIso
        ]);
        const changedRows = [];

        allDates.forEach(d => {
            const existing = window.dailySummaries[d];
            if (existing && existing.is_archived) return; // Never overwrite an archived summary!
            if (isTruncated && oldestLive && d <= oldestLive && d !== todayIso) return; // Boundary day may be partial
            const dayInvs = invByDate[d] || [];
            const dayExps = expByDate[d] || [];
            if (!forceAllComplete && existing && d !== todayIso) {
                // Only update older non-today dates if they actually differ (e.g. unpaid bill just got paid)
                const fresh = computeDayRow(d, dayInvs, dayExps, false);
                if (rowDiffers(existing, fresh)) changedRows.push(fresh);
                return;
            }
            const fresh = computeDayRow(d, dayInvs, dayExps, false);
            if (forceAllComplete) {
                // Force recompute & overwrite stale COGS/revenue on all non-archived live dates
                if (dayInvs.length > 0 || dayExps.length > 0 || (existing && rowDiffers(existing, fresh))) {
                    changedRows.push(fresh);
                }
            } else if (fresh.inv_count > 0 || fresh.expenses > 0 || (existing && rowDiffers(existing, fresh))) {
                if (rowDiffers(existing, fresh)) changedRows.push(fresh);
            }
        });

        if (changedRows.length > 0) {
            await upsertRowsToCloud(changedRows);
        }
        return changedRows.length;
    }

    function scheduleLiveRollup() {
        clearTimeout(rollupTimer);
        rollupTimer = setTimeout(() => {
            syncCompleteLiveDays(false).catch(() => {});
        }, 1500);
    }

    // Zero-double-count merged aggregator for Dashboard & Z-Report across ALL shops (3M / 6M / 1Y / 3Y+)
    function getMergedRangeStats(fromMs, toMs) {
        loadLocal();
        const fromIso = Number.isFinite(fromMs) && fromMs > 0 ? toIsoDate(fromMs) : '0000-01-01';
        const toIso = Number.isFinite(toMs) ? toIsoDate(toMs) : '9999-12-31';

        const liveInvByDate = {};
        const liveExpByDate = {};
        const salesMap = {};

        (window.invoices || []).forEach(inv => {
            if (!inv) return;
            const ts = getInvTimestamp(inv);
            if (ts < fromMs || ts > toMs) return;
            const st = String(inv.status || 'unpaid').toLowerCase();
            if (st === 'void' || st === 'cancelled' || st === 'refunded') return;
            const d = toIsoDate(ts);
            if (!d) return;
            if (!liveInvByDate[d]) liveInvByDate[d] = [];
            liveInvByDate[d].push(inv);
        });

        (window.expenses || []).forEach(exp => {
            if (!exp) return;
            const ts = Number(exp.timestamp) || Date.parse(exp.date || '') || 0;
            if (ts < fromMs || ts > toMs) return;
            const d = toIsoDate(ts);
            if (!d) return;
            if (!liveExpByDate[d]) liveExpByDate[d] = [];
            liveExpByDate[d].push(exp);
        });

        const oldestLive = getOldestLiveDateIso();
        const isTruncated = Boolean(window.SKM._liveOrdersTruncated || (window.invoices || []).length >= window.SKM.MAX_LOCAL_INVOICES);
        const invById = new Map((window.inventory || []).filter(Boolean).map(p => [String(p.id), p]));

        const dateSet = new Set([
            ...Object.keys(liveInvByDate),
            ...Object.keys(liveExpByDate),
            ...Object.keys(window.dailySummaries || {}).filter(d => d >= fromIso && d <= toIso)
        ]);

        let totalSalesRevenue = 0, totalUnpaid = 0, totalCOGS = 0, totalExpenses = 0, totalDiscount = 0, invoiceCount = 0;
        let summaryDaysUsed = 0;

        dateSet.forEach(d => {
            const liveInvs = liveInvByDate[d] || [];
            const liveExps = liveExpByDate[d] || [];
            const sumRow = (window.dailySummaries || {})[d] || null;

            const useSummaryForSales = Boolean(
                sumRow && (
                    sumRow.is_archived ||
                    (liveInvs.length === 0 && (sumRow.inv_count > 0 || sumRow.revenue > 0)) ||
                    (isTruncated && oldestLive && d <= oldestLive && sumRow.inv_count >= liveInvs.length)
                )
            );

            if (useSummaryForSales) {
                totalSalesRevenue += Number(sumRow.revenue) || 0;
                totalUnpaid += Number(sumRow.unpaid) || 0;
                totalCOGS += Number(sumRow.cogs) || 0;
                totalDiscount += Number(sumRow.discount) || 0;
                invoiceCount += Number(sumRow.inv_count) || 0;
                summaryDaysUsed++;
            } else {
                liveInvs.forEach(inv => {
                    invoiceCount++;
                    const st = String(inv.status || 'unpaid').toLowerCase();
                    const totAmt = parseFloat(inv.totalAmount !== undefined ? inv.totalAmount : (inv.total || 0)) || 0;
                    if (st === 'paid') {
                        totalSalesRevenue += totAmt;
                    } else {
                        const invPaid = parseFloat(inv.paidUsd !== undefined ? inv.paidUsd : (inv.paidAmount || 0)) || 0;
                        const rem = totAmt - invPaid;
                        if (rem > 0) totalUnpaid += rem;
                        totalSalesRevenue += invPaid;
                    }
                    totalDiscount += parseFloat(inv.discount || 0) || 0;
                    (inv.items || []).forEach(item => {
                        if (!item) return;
                        const pId = item.id ? String(item.id) : (item.name || 'unknown');
                        if (!salesMap[pId]) salesMap[pId] = { name: item.name || item.title || 'ទំនិញ', qty: 0, revenue: 0 };
                        const qty = parseFloat(item.cartQty !== undefined ? item.cartQty : item.qty) || 0;
                        const price = parseFloat(item.price) || 0;
                        const parentLookupId = String((item.skmVariantMeta && item.skmVariantMeta.parentId) || (item.skmBundleMeta && item.skmBundleMeta.parentId) || item.id || '');
                        const origP = invById.get(parentLookupId) || invById.get(String(item.id || '')) || (window.inventory || []).find(p => p && p.name === item.name);
                        const baseUnitCost = origP ? (parseFloat(origP.cost) || 0) : 0;
                        const fallbackCost = item.skmBundleMeta ? (baseUnitCost * Math.max(1, parseInt(item.skmBundleMeta.deductQty) || 14)) : baseUnitCost;
                        const cost = parseFloat(item.cost) || fallbackCost;
                        salesMap[pId].qty += qty;
                        salesMap[pId].revenue += (price * qty);
                        totalCOGS += (cost * qty);
                    });
                });
            }

            // Expenses: prefer live expenses (pos_expenses is un-truncated); fall back to archived summary only if live empty
            if (liveExps.length > 0) {
                liveExps.forEach(exp => { totalExpenses += (parseFloat(exp.amount) || 0); });
            } else if (sumRow && sumRow.is_archived && Number(sumRow.expenses) > 0) {
                totalExpenses += Number(sumRow.expenses) || 0;
            }
        });

        const allSummaryDates = Object.keys(window.dailySummaries || {}).sort();
        return {
            totalSalesRevenue,
            totalUnpaid,
            totalCOGS,
            totalExpenses,
            totalDiscount,
            invoiceCount,
            salesMap,
            summaryDaysUsed,
            totalSummaryDays: allSummaryDates.length,
            oldestSummaryDate: allSummaryDates[0] || ''
        };
    }

    // Immediate local boot
    loadLocal();

    return {
        toIsoDate,
        loadLocal,
        saveLocal,
        computeDayRow,
        upsertRowsToCloud,
        fetchAllFromCloud,
        syncCompleteLiveDays,
        scheduleLiveRollup,
        getMergedRangeStats,
        getOldestLiveDateIso
    };
})();

try {
    const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
    const sysKey = `ks2_${branchId}_sys_settings`;
    const loadedSys = JSON.parse(localStorage.getItem(sysKey));
    const localTheme = window.getLocalPosTheme();
    if (loadedSys) window.sysSettings = Object.assign({}, window.sysSettings || {}, loadedSys, localTheme);
    else if (Object.keys(localTheme).length > 0) window.sysSettings = Object.assign({}, window.sysSettings || {}, localTheme);
} catch(e) {
    console.warn("Early sysSettings load skipped.");
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => window.SKM.loadActiveProPlugins());
else window.SKM.loadActiveProPlugins();

// ==========================================
// 👑 ALL-IN-ONE LUXURY THEME LOADER FOR POS (Root File: all_luxury_themes.js)
// ==========================================
window.SKM_LEGACY_THEME_MAP = {
    obsidian: '08_obsidian_michelin',
    ivory: '15_pearl_patisserie',
    emerald: '13_parisian_bistro',
    sapphire: '40_sapphire_cyber',
    rose_champagne: '16_rose_macaron',
    royal_espresso: '01_royal_espresso'
};

window.ensureThemeBundleLoaded = function(cb) {
    if (typeof window.applyLuxuryThemeById === 'function' && typeof window.applyCustomBrandTheme === 'function') {
        if (typeof cb === 'function') cb();
        return;
    }
    let sc = document.getElementById('skm-all-luxury-themes-script');
    if (sc) {
        if (typeof cb === 'function') sc.addEventListener('load', cb, { once: true });
        return;
    }
    sc = document.createElement('script');
    sc.id = 'skm-all-luxury-themes-script';
    sc.src = './all_luxury_themes.js';
    sc.async = true;
    if (typeof cb === 'function') sc.onload = cb;
    sc.onerror = () => console.warn('[SKM Theme] Missing ./all_luxury_themes.js in root folder.');
    document.head.appendChild(sc);
};
window.ensureThemeExtrasLoaded = window.ensureThemeBundleLoaded;

window.applyPosLuxuryTheme = function(themeId, isFromShowroom) {
    try {
        const qp = new URLSearchParams(window.location.search);
        if (!isFromShowroom && (qp.get('showroom') || qp.get('preview_theme')) && themeId !== undefined && window.__SKM_SHOWROOM_ACTIVE__) {
            return;
        }
    } catch(e) {}
    const localTheme = typeof window.getLocalPosTheme === 'function' ? window.getLocalPosTheme() : {};
    const rawId = themeId !== undefined ? themeId : (localTheme.posLuxuryTheme || 'default');
    const id = window.SKM_LEGACY_THEME_MAP[rawId] || rawId;
    const existingStyle = document.getElementById('skm-pos-luxury-theme-style');

    // Local Seasonal Overlay (only if set locally on this POS device)
    const eff = localTheme.seasonalEffect || 'none';
    if (eff && eff !== 'none') {
        window.ensureThemeBundleLoaded(() => {
            if (typeof window.applySeasonalOverlay === 'function') {
                window.applySeasonalOverlay(eff, localTheme.seasonalExpiry || '');
            }
        });
    } else if (typeof window.applySeasonalOverlay === 'function') {
        window.applySeasonalOverlay('none', '');
    }

    window.__SKM_WANTED_POS_THEME__ = id || 'default';
    if (!id || id === 'default') {
        if (existingStyle) existingStyle.remove();
        document.documentElement.removeAttribute('data-pos-lux-theme');
        return;
    }

    // Custom Brand-from-Logo Theme (Local)
    const brandObj = localTheme.customBrandTheme || (window.sysSettings && window.sysSettings.customBrandTheme);
    if (id === 'custom_brand' && brandObj) {
        window.ensureThemeBundleLoaded(() => {
            if (window.__SKM_WANTED_POS_THEME__ === 'custom_brand' && typeof window.applyCustomBrandTheme === 'function') {
                window.applyCustomBrandTheme(brandObj, 'pos');
            }
        });
        return;
    }

    // Instant apply from root bundle ./all_luxury_themes.js
    window.ensureThemeBundleLoaded(() => {
        if (window.__SKM_WANTED_POS_THEME__ === id && typeof window.applyLuxuryThemeById === 'function') {
            window.applyLuxuryThemeById(id, 'pos');
        }
    });
};

// Auto-load Showroom engine if URL contains ?showroom=1 or ?preview_theme=...
(function() {
    try {
        const qp = new URLSearchParams(window.location.search);
        if (qp.get('showroom') || qp.get('preview_theme') || qp.get('preview_season')) {
            window.ensureThemeBundleLoaded();
        }
    } catch(e) {}
})();

try { window.applyPosLuxuryTheme(); } catch(e) {}


// ជំនួយការសម្រាប់ផ្ទៀងផ្ទាត់ថាតើកូដបន្ថែម (Custom JS) ត្រូវបានបើក (On) ឬបិទ (Off)
window.isCustomScriptEnabled = function(scriptObj) {
    if (!scriptObj || typeof scriptObj !== 'object') return false;
    if (scriptObj.active === false || scriptObj.isActive === false) return false;
    return Boolean(scriptObj.active || scriptObj.isActive);
};

window.normalizeCustomScriptsList = function(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(s => s && typeof s === 'object').map((s, idx) => {
        const enabled = window.isCustomScriptEnabled(s);
        return {
            ...s,
            id: s.id || ('pos_script_' + idx),
            active: enabled,
            isActive: enabled
        };
    });
};

// ==========================================
// 0.5 INITIALIZE LOCAL DATA PRE-FETCH
// ==========================================
try {
    const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
    window.inventory = JSON.parse(localStorage.getItem(`ks2_${branchId}_inv_pro`)) || [];
    window.invoices = JSON.parse(localStorage.getItem(`ks2_${branchId}_invoices_pro`)) || [];
    window.historyLog = JSON.parse(localStorage.getItem(`ks2_${branchId}_hist_pro`)) || [];
    window.expenses = JSON.parse(localStorage.getItem(`ks2_${branchId}_expenses_pro`)) || [];
    window.customers = JSON.parse(localStorage.getItem(`ks2_${branchId}_customers_pro`)) || [];
    
    let rawPosScripts = JSON.parse(localStorage.getItem(`ks2_${branchId}_pos_scripts`));
    if ((!rawPosScripts || !Array.isArray(rawPosScripts)) && window.sysSettings && Array.isArray(window.sysSettings.customPosScripts)) {
        rawPosScripts = window.sysSettings.customPosScripts;
    }
    if (Array.isArray(rawPosScripts)) {
        window.customPosScripts = window.normalizeCustomScriptsList(rawPosScripts);
        localStorage.setItem(`ks2_${branchId}_pos_scripts`, JSON.stringify(window.customPosScripts));
    } else {
        window.customPosScripts = [];
    }
} catch(e) {
    console.warn("Error loading data from LocalStorage:", e);
    window.inventory = []; window.invoices = []; window.historyLog = []; window.expenses = []; window.customers = []; window.customPosScripts = [];
}

// ការពារកុំឱ្យកូដបន្ថែមដំណើរការជាន់គ្នា ២ ដង (Duplicate Injection Guard)
window._injectedPosScriptCodes = window._injectedPosScriptCodes || new Set();
(function setupDuplicateScriptGuard() {
    if (window._posScriptGuardInstalled || !document.body) return;
    window._posScriptGuardInstalled = true;
    const origAppendChild = document.body.appendChild.bind(document.body);
    document.body.appendChild = function(node) {
        if (node && node.tagName === 'SCRIPT' && !node.id && node.textContent) {
            if (window._injectedPosScriptCodes.has(node.textContent.trim())) {
                return node;
            }
        }
        return origAppendChild(node);
    };
})();

window.injectPosScripts = function() {
    if (!window.customPosScripts || !Array.isArray(window.customPosScripts)) return;
    window.customPosScripts = window.normalizeCustomScriptsList(window.customPosScripts);

    window.customPosScripts.forEach(scriptObj => {
        if (!scriptObj) return;
        const isEnabled = window.isCustomScriptEnabled(scriptObj);
        const existingScript = document.getElementById(scriptObj.id);

        if (!isEnabled) {
            if (existingScript) existingScript.remove();
            return;
        }

        if (isEnabled && scriptObj.code) {
            try {
                const trimmedCode = String(scriptObj.code).trim();
                if (existingScript && window._injectedPosScriptCodes.has(trimmedCode)) return;
                if (existingScript) existingScript.remove();

                window._injectedPosScriptCodes.add(trimmedCode);
                const scriptEl = document.createElement('script');
                scriptEl.textContent = scriptObj.code;
                scriptEl.id = scriptObj.id;
                document.body.appendChild(scriptEl);
                console.log(`✨ POS Custom JS loaded: ${scriptObj.name}`);
            } catch (err) {
                console.error(`Error loading POS script ${scriptObj.name}:`, err);
            }
        }
    });
};
window.injectPosScripts();

// ==========================================
// 0.6 BUNDLED POS PLUGINS TOGGLE SYNC (Root-Hosted all_pos_plugins.js)
// ==========================================
function ensureRootPosPluginsLoaded() {
    if (typeof window.skmApplyActivePlugins === 'function') {
        window.skmApplyActivePlugins(window.sysSettings?.activePlugins || null);
        return;
    }
    if (document.getElementById('skm-root-pos-plugins')) return;
    const sc = document.createElement('script');
    sc.id = 'skm-root-pos-plugins';
    sc.src = './all_pos_plugins.js';
    sc.async = true;
    sc.onload = function() {
        if (typeof window.skmApplyActivePlugins === 'function') {
            window.skmApplyActivePlugins(window.sysSettings?.activePlugins || null);
        }
    };
    document.head.appendChild(sc);
}
function injectMenuScripts() {
    if (typeof window.skmApplyActivePlugins === 'function') {
        window.skmApplyActivePlugins(window.sysSettings?.activePlugins || null);
    }
}
injectMenuScripts();
// Runs after all deferred scripts in index.html; auto-loads ./all_pos_plugins.js from root if missing
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(ensureRootPosPluginsLoaded, 120));
} else {
    setTimeout(ensureRootPosPluginsLoaded, 120);
}

// ==========================================
// 1. BIND UTILS & CONFIGS TO WINDOW
// ==========================================
// 📅 Always format dates as DD/MM/YYYY (ថ្ងៃ/ខែ/ឆ្នាំ) — immune to US browser locale & timezone shifts
window.formatDateDMY = function(dateVal) {
    if (!dateVal) return '';
    const s = String(dateVal).trim();
    const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) {
        return `${m[3].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[1]}`;
    }
    const d = dateVal instanceof Date ? dateVal : new Date(dateVal);
    if (isNaN(d.getTime())) return s;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
};

if (typeof window.fDate !== 'function') {
    window.fDate = function() { 
        const d = new Date(); 
        return window.formatDateDMY(d) + ' ' + d.toLocaleTimeString('km-KH'); 
    };
}

if (typeof window.fMoney !== 'function') {
    window.fMoney = function(num) { 
        return '$' + parseFloat(num || 0).toFixed(2); 
    };
}

if (typeof window.showToast !== 'function') {
    window.showToast = function(msg, isError = false) {
        const toast = document.getElementById('toastNotification'); 
        if(!toast) return;
        toast.style.background = isError ? 'var(--danger)' : 'var(--success)'; 
        toast.innerHTML = msg; 
        toast.style.display = 'block'; 
        toast.style.opacity = '1'; 
        setTimeout(() => { 
            toast.style.opacity = '0'; 
            setTimeout(() => toast.style.display = 'none', 300); 
        }, 2000);
    };
}

if (typeof window.playBeep !== 'function') {
    window.playBeep = function() { 
        if(window.sysSettings && window.sysSettings.enableSound === false) return;
        try { 
            const ctx = typeof window.getSharedAudioContext === 'function' ? window.getSharedAudioContext() : null; 
            if(!ctx) return; 
            const osc = ctx.createOscillator(); 
            const gain = ctx.createGain(); 
            osc.connect(gain); 
            gain.connect(ctx.destination); 
            osc.type = 'sine'; 
            osc.frequency.setValueAtTime(850, ctx.currentTime); 
            gain.gain.setValueAtTime(0.05, ctx.currentTime); 
            osc.start(); 
            osc.stop(ctx.currentTime + 0.1); 
        } catch(e) {} 
    };
}

if (typeof window.playOrderSound !== 'function') {
    window.playOrderSound = function() {
        if(window.sysSettings && window.sysSettings.enableSound === false) return;
        try {
            const ctx = typeof window.getSharedAudioContext === 'function' ? window.getSharedAudioContext() : null;
            if(!ctx) return;
            for (let i = 0; i < 3; i++) {
                setTimeout(() => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.type = 'triangle';
                    osc.frequency.setValueAtTime(800, ctx.currentTime);
                    gain.gain.setValueAtTime(0.1, ctx.currentTime);
                    osc.start();
                    osc.stop(ctx.currentTime + 0.2);
                }, i * 300);
            }
        } catch(e) {} 
    };
}

window.generateInvoiceId = function() {
    const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
    let d = new Date(); 
    let todayStr = String(d.getFullYear()).slice(-2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    let prefix = `INV-${todayStr}-`;
    
    let maxSeq = 0;
    if (window.invoices && window.invoices.length > 0) {
        window.invoices.forEach(inv => {
            let id = inv.id || inv.invoiceNo || '';
            if (id.startsWith(prefix)) {
                let parts = id.split('-');
                if (parts.length >= 3) {
                    let seq = parseInt(parts[2]);
                    if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
                }
            }
        });
    }

    let counters = JSON.parse(localStorage.getItem(`ks2_${branchId}_invoice_counter`)) || { lastDate: '', seq: 0 };
    if (counters.lastDate === todayStr && counters.seq > maxSeq) {
        maxSeq = counters.seq;
    }
    
    let nextSeq = maxSeq + 1;
    counters.lastDate = todayStr;
    counters.seq = nextSeq;
    localStorage.setItem(`ks2_${branchId}_invoice_counter`, JSON.stringify(counters)); 
    
    let hh = String(d.getHours()).padStart(2, '0');
    let mm = String(d.getMinutes()).padStart(2, '0');
    let ss = String(d.getSeconds()).padStart(2, '0');
    
    return `${prefix}${String(nextSeq).padStart(3, '0')}-${hh}${mm}${ss}`;
};

// 🌟 ENTERPRISE: Activity Logs Sync To Dedicated Cloud Table
window.logAction = async function(type, itemName, qty, note, activeUserRef) { 
    if(!window.sysSettings || !window.sysSettings.logs) return; 
    let executor = activeUserRef ? (activeUserRef.fullName ? activeUserRef.fullName : activeUserRef.username) : 'system'; 
    let dateStr = typeof window.fDate === 'function' ? window.fDate() : new Date().toLocaleString('km-KH');
    if (!window.historyLog) window.historyLog = [];
    
    let logId = Date.now();
    let logNote = `${note} (${executor})`;

    window.historyLog.unshift({ id: logId, date: dateStr, type, itemName, qty, note: logNote }); 
    if(window.historyLog.length > 500) window.historyLog.pop(); 
    
    const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
    localStorage.setItem(`ks2_${branchId}_hist_pro`, JSON.stringify(window.historyLog));
    
    if (window.supabaseClient && navigator.onLine) {
        try {
            window.supabaseClient.from('pos_history_logs').insert([{
                id: logId,
                branch_id: branchId,
                type: type,
                item_name: itemName,
                qty: qty,
                note: logNote,
                date: dateStr
            }]).then();
        } catch (err) {}
    }
};

// ==========================================
// 2. 🌐 FULL 3-LANGUAGE SYSTEM DICTIONARY
// ==========================================
window.sysI18n = {
    km: {
        navDash: '📊 ផ្ទាំងធំ',
        navInv: '📦 គ្រប់គ្រងស្តុក',
        navPos: '🛒 ប្រព័ន្ធលក់ (POS)',
        navCust: '👥 អតិថិជន',
        navUnpaid: '📝 វិក្កយបត្រ & ទូទាត់',
        navExp: '📉 ការចំណាយ',
        navHist: '📜 ប្រតិបត្តិការ',
        navSet: '⚙️ ការកំណត់',
        navAbout: 'ℹ️ អំពីប្រព័ន្ធ',
        navLogout: '🚪 ចាកចេញ (Logout)',
        pageDash: '📊 ផ្ទាំងព័ត៌មានទូទៅ (Dashboard)',
        pageInv: '📦 គ្រប់គ្រងស្តុក (Inventory)',
        pagePos: '🛒 ប្រព័ន្ធលក់ (Point of Sale)',
        pageCust: '👥 គ្រប់គ្រងអតិថិជន (Customers)',
        pageUnpaid: '📝 វិក្កយបត្រ & ទូទាត់ (Invoices)',
        pageExp: '📉 ការចំណាយ (Expenses)',
        pageHist: '📜 ប្រវត្តិប្រតិបត្តិការ (Activity Logs)',
        pageSet: '⚙️ ការកំណត់ប្រព័ន្ធ (Settings)',
        pageAbout: 'ℹ️ អំពីប្រព័ន្ធ (About & Version)',
        sidebarSub: 'ប្រព័ន្ធគ្រប់គ្រង ERP & POS',
        currAccTitle: 'គណនីបច្ចុប្បន្ន',
        adminUserText: '👤 អ្នកគ្រប់គ្រងប្រព័ន្ធ',
        syncing: 'កំពុង Sync...',
        syncedOk: 'ទិន្នន័យទាន់សម័យ',
        syncFail: 'Sync បរាជ័យ',

        dashBtnPos: '🛒 លក់ (POS)',
        dashBtnInv: '📦 ស្តុកទំនិញ',
        dashBtnUnpaid: '📝 វិក្កយបត្រ',
        dashBtnExp: '📉 ចំណាយ',
        dashBtnCust: '👥 អតិថិជន',
        lblDashDate: '📅 ជ្រើសរើសកាលបរិច្ឆេទបង្ហាញ៖ ',
        lblDashTo: 'ដល់',
        btnDashShowAll: 'បង្ហាញទាំងអស់',
        lblDashItems: 'មុខទំនិញសរុប (Items)',
        lblDashQty: 'ស្តុកសរុប (Total Qty)',
        lblDashRev: 'ចំណូលលក់បាន (Revenue)',
        lblDashExp: 'ចំណាយសរុប (Expenses)',
        lblDashPending: 'ប្រាក់រង់ចាំទូទាត់ (Pending)',
        lblDashProfit: 'ប្រាក់ចំណេញសុទ្ធ (Net Profit)',
        dashLowStockTitle: 'ជិតអស់ពីស្តុក (Low Stock Alert)',
        dashTopSellTitle: '🏆 ទំនិញលក់ដាច់ជាងគេ (Top Selling Items)',
        dashExpiryAlertTitle: '🚨 ថ្នាំ/ទំនិញជិតផុតកំណត់ (Expired / Near Expiry Alert)',
        btnToggleSection: '🔽 បិទ/បើក',
        btnViewItem: 'មើល',
        thRank: 'ចំណាត់ថ្នាក់',
        thProdName: 'ឈ្មោះទំនិញ',
        thSoldQty: 'ចំនួនលក់បាន',
        thTotalRev: 'ចំណូលសរុប',
        rank1: '🥇 លេខ ១',
        rank2: '🥈 លេខ ២',
        rank3: '🥉 លេខ ៣',
        rankN: 'លេខ ',
        noLowStock: 'មិនមានទំនិញជិតអស់ទេ',
        noTopSell: 'មិនទាន់មានទិន្នន័យលក់ទេ',
        thLowName: 'ឈ្មោះទំនិញ',
        thLowCat: 'ប្រភេទ',
        thLowQty: 'ស្តុកនៅសល់',
        thLowAction: 'សកម្មភាព',
        statusExpired: '❌ ផុតកំណត់ហើយ',
        statusNearExpiry: '⚠️ សល់ ',
        daysUnit: ' ថ្ងៃទៀត',
        daysAgoUnit: ' ថ្ងៃមុន',

        searchInvPlh: '🔍 ស្វែងរកទូទៅ (លេខកូដ, ឈ្មោះ)...',
        allCats: 'គ្រប់ប្រភេទ',
        allStatus: 'គ្រប់ស្ថានភាពស្តុក',
        inStock: '✅ នៅមានស្តុក (>0)',
        outStock: '❌ អស់ស្តុក (0)',
        btnAddProd: '➕ បន្ថែមទំនិញ',
        btnImportCsv: '📥 Import Excel (CSV)',
        btnExportCsv: '📤 Export Excel (CSV)',
        thImg: 'រូបភាព',
        thNameCode: 'ឈ្មោះទំនិញ / Barcode',
        thCategory: 'ប្រភេទ',
        thPrice: 'តម្លៃលក់',
        thStock: 'ស្តុកនៅសល់',
        thAction: 'សកម្មភាព',
        tblSearchPlh: 'ស្វែងរក...',
        btnEdit: '✏️ កែប្រែ',
        btnDelete: '🗑️ លុប',
        unitBox: 'ប្រអប់ / Box',
        noInvData: 'មិនមានទិន្នន័យ',

        searchPosPlh: '🔍 ស្វែងរក ឬ ស្កេនបាកូដ រួចចុច Enter...',
        allCategoryTab: 'ទាំងអស់ (All)',
        cartHeader: '🛒 កន្ត្រកទំនិញ',
        cartEmpty: 'កន្ត្រកទទេ',
        cartClear: '🗑️ បោះបង់',
        lblSeller: 'អ្នកលក់ (Seller):',
        lblRate: 'អត្រាប្តូរប្រាក់ (Rate):',
        lblTotalQty: 'សរុបចំនួន (Qty):',
        lblDiscount: 'បញ្ចុះតម្លៃ:',
        lblTax: 'ពន្ធអាករ:',
        lblGrandTotal: 'សរុបទឹកប្រាក់:',
        custNamePlh: 'ឈ្មោះអតិថិជន (ចាំបាច់បើមិនទាន់ទូទាត់)',
        custPhonePlh: 'លេខទូរស័ព្ទ (ជាជម្រើស)',
        btnPreorder: '📝 កក់ប្រាក់',
        btnUnpaid: '📝 រង់ចាំទូទាត់',
        btnPaid: '💰 ទូទាត់រួច',
        cartToggleTxt: 'ផ្ទាំងគិតលុយ (Checkout)',
        cartTogglePrefix: 'បង្រួម/ពង្រីក ផ្ទាំងគិតលុយ',
        itemsCountSuffix: 'មុខ',

        searchUnpaidPlh: '🔍 ស្វែងរកទូទៅ...',
        btnExportInv: '📥 ទាញយក (Excel)',
        thInvCode: 'លេខវិក្កយបត្រ',
        thInvDate: 'កាលបរិច្ឆេទ',
        thInvCust: 'ឈ្មោះអតិថិជន',
        thInvItems: 'ទំនិញ',
        thInvTotal: 'សរុប',
        thInvStatus: 'ស្ថានភាព',
        thInvSeller: 'អ្នកលក់',
        lblSumPaid: 'សរុបទូទាត់រួចក្នុងតារាង: ',
        lblSumUnpaid: 'សរុបរង់ចាំទូទាត់ក្នុងតារាង: ',

        searchExpPlh: '🔍 ស្វែងរកការចំណាយ...',
        btnAddExp: '➕ កត់ត្រាចំណាយថ្មី',
        thExpDate: 'កាលបរិច្ឆេទ',
        thExpCat: 'ចំណាត់ថ្នាក់ (Category)',
        thExpAmount: 'ទឹកប្រាក់ចំណាយ',
        thExpNote: 'បរិយាយ / ចំណាំ',
        lblSumExp: 'សរុបប្រាក់ចំណាយទាំងអស់ក្នុងតារាង: ',

        searchCustPlh: '🔍 ស្វែងរកទូទៅ...',
        btnAddCust: '➕ បន្ថែមអតិថិជន',
        btnExportJson: '📤 Export JSON',
        btnImportJson: '📥 Import JSON',
        thCustName: 'ឈ្មោះអតិថិជន',
        thCustPhone: 'លេខទូរស័ព្ទ',
        thCustPaid: 'សរុបទិញ (Paid)',
        thCustUnpaid: 'រង់ចាំទូទាត់ (Unpaid)',
        noCustData: 'មិនមានអតិថិជនទេ',

        searchHistPlh: '🔍 ស្វែងរកទូទៅ...',
        btnClearHist: '🗑️ លុបប្រវត្តិទាំងអស់',
        thHistDate: 'កាលបរិច្ឆេទ',
        thHistAction: 'សកម្មភាព',
        thHistTarget: 'ឈ្មោះទំនិញ/អតិថិជន',
        thHistCat: 'ប្រភេទ',
        thHistQty: 'ចំនួន',
        thHistNote: 'ចំណាំ',
        noHistData: 'មិនមានប្រវត្តិទិន្នន័យតាមការស្វែងរកទេ',
        logSale: 'លក់ចេញ',
        logAdd: 'នាំចូលថ្មី/បន្ថែម',
        logUpdate: 'កែប្រែទិន្នន័យ',

        setAppearanceTitle: '🎨 ការកំណត់រូបរាង និងពណ៌ (Appearance & Colors)',
        setThemeModeLabel: 'ពណ៌ផ្ទៃខាងក្រោយ (Theme Mode):',
        btnThemeDark: '🌙 ងងឹត (Dark)',
        btnThemeLight: '☀️ ភ្លឺ (Light)',
        setAccentLabel: 'ពណ៌គោល (Accent Color):',
        setCustomColorLabel: 'ជ្រើសរើសពណ៌ផ្សេង:',
        setSpecialFeaturesTitle: '📦 មុខងារទំនិញ និងការលក់ពិសេស',
        setConditionLabel: 'ស្ថានភាពទំនិញ (Item Condition): សម្រាប់បញ្ជាក់ពីគុណភាព Figure (ឧ. MISB, Loose)។',
        setConditionHint: '(សរសេរស្ថានភាពដោយខណ្ឌដោយសញ្ញាក្បៀស ",")',
        setExpiryLabel: 'កាលបរិច្ឆេទផុតកំណត់ (Expiry Date): បើកមុខងារកត់ត្រាថ្ងៃផុតកំណត់ និងប្រព័ន្ធផ្ដល់ដំណឹង (Alert)។',
        setPreorderLabel: 'ប្រព័ន្ធកក់ប្រាក់ (Pre-order): អនុញ្ញាតឲ្យកត់ត្រាការកក់ប្រាក់សម្រាប់ទំនិញមិនទាន់ចូលស្តុក។',
        setDeliveryFeeLabel: 'ថ្លៃសេវាដឹកជញ្ជូនទូទៅ (Default Delivery Fee):',
        setUserMgmtTitle: '👥 គ្រប់គ្រងគណនីបុគ្គលិក (User Management)',
        setUserMgmtSub: 'បង្កើត លុប ឬកែប្រែគណនី និងកំណត់សិទ្ធិ (Role) ឱ្យបុគ្គលិកប្រើប្រាស់។',
        btnAddNewUser: '➕ បង្កើតគណនីថ្មី',
        thUserFullName: 'ឈ្មោះពេញ',
        thUserLogin: 'ឈ្មោះ Login',
        thUserRole: 'សិទ្ធិប្រើប្រាស់',
        thUserPin: 'លេខ PIN',
        allRolesFilter: 'ទាំងអស់',
        cantDeleteAdmin: 'មិនអាចលុប',
        setSysTitle: '⚙️ ការកំណត់ប្រព័ន្ធ (System Settings)',
        setSysSub: 'កំណត់មុខងារ (Modules) ណាខ្លះដែលអ្នកចង់បង្ហាញ ឬលាក់។',
        setStorePinLabel: '🔐 លេខកូដសម្ងាត់ហាង (Store PIN - ៤ ខ្ទង់)៖',
        setTickerNewsLabel: '📢 អក្សររត់ជូនដំណឹងលើ Welcome Screen (News Ticker)៖',
        setCustLabel: 'អតិថិជន (Customers): អនុញ្ញាតឲ្យកត់ត្រា និងគ្រប់គ្រងទិន្នន័យអតិថិជន។',
        setUnpaidLabel: 'រង់ចាំទូទាត់ (Unpaid Invoices): អនុញ្ញាតឲ្យរក្សាទុកវិក្កយបត្រមិនទាន់ទូទាត់។',
        setLogsLabel: 'ប្រវត្តិប្រតិបត្តិការ (Logs): កត់ត្រារាល់សកម្មភាព។',
        setCostLabel: 'តម្លៃដើម (Cost Price): អនុញ្ញាតឲ្យវាយបញ្ចូលតម្លៃដើម។',
        setDiscountLabel: 'ការបញ្ចុះតម្លៃ (Discount): បង្ហាញប្រអប់បញ្ចុះតម្លៃ។',
        setShowSellerLabel: 'បង្ហាញឈ្មោះអ្នកលក់ (Show Seller): បង្ហាញឈ្មោះបុគ្គលិកនៅលើផ្ទាំង POS។',
        setTaxLabel: 'ពន្ធអាករ (TAX/VAT): គិតពន្ធលើការលក់ ចំនួន',
        setChgPassTitle: '🔐 ផ្លាស់ប្តូរលេខកូដសម្ងាត់គណនីរបស់អ្នក',
        lblOldPass: 'លេខកូដចាស់ (Old Password):',
        lblNewPass: 'លេខកូដថ្មី (New Password):',
        btnChgPass: '🔄 ផ្លាស់ប្តូរលេខកូដ',

        modalNewUserTitle: '👤 បង្កើតគណនីបុគ្គលិកថ្មី',
        modalEditUserTitle: '👤 កែប្រែគណនីបុគ្គលិក',
        lblNuFullName: 'ឈ្មោះពេញ (Full Name):',
        plhNuFullName: 'ឧ. កញ្ញា ស្រីនាថ',
        lblNuUsername: 'ឈ្មោះ Login (Username):',
        plhNuUsername: 'ឧ. staff01',
        lblNuPass: 'លេខកូដសម្ងាត់ (Password):',
        lblNuPin: 'លេខ PIN សម្រាប់សង្គ្រោះគណនី (Recovery PIN):',
        lblNuRole: 'សិទ្ធិប្រើប្រាស់ (Role):',
        optRoleSales: '🛒 ផ្នែកលក់ (Sales) - អាចចូលបានតែ POS ប៉ុណ្ណោះ',
        optRoleWarehouse: '📦 ផ្នែកឃ្លាំង (Warehouse) - អាចចូលមើលនិងបន្ថែមស្តុក',
        optRoleManager: '💼 មេការ (Manager) - អាចចូលលក់ មើលស្តុក និងរបាយការណ៍',
        optRoleAdmin: '👑 អ្នកគ្រប់គ្រង (Admin) - មានសិទ្ធិពេញលេញ',
        lblAdminConfirm: '🔒 បញ្ជាក់លេខកូដ Admin របស់អ្នក:',
        plhAdminConfirm: 'បញ្ចូលលេខកូដ Admin ដើម្បីយល់ព្រម',
        btnSaveUser: 'រក្សាទុកគណនី',

        modalNewProductTitle: '➕ ទំនិញថ្មី',
        modalEditProductTitle: '✏️ កែប្រែទំនិញ',
        lblPName: 'ឈ្មោះទំនិញ *',
        lblPCat: 'ប្រភេទ (Category)',
        lblPCost: 'តម្លៃដើម (Cost) $',
        lblPPrice: 'តម្លៃលក់ (Price) $',
        lblPRiel: 'តម្លៃលក់ (Riel ៛)',
        lblPBarcode: 'លេខកូដ / Barcode',
        btnAutoBarcode: '✨ បង្កើតកូដស្វ័យប្រវត្តិ',
        plhBarcode: 'ស្កេន ឬ ដាក់លេខកូដ...',
        lblPUnit: 'ខ្នាត/ឯកតា (Unit)',
        plhPUnit: 'ឧ. កេះ, បេ',
        lblPCondition: 'ស្ថានភាពទំនិញ (Condition)',
        optConditionSelect: '-- ជ្រើសរើស --',
        lblPExpiry: 'ថ្ងៃផុតកំណត់ (Expiry Date) *',
        lblPQty: 'ចំនួនស្តុក (Qty)',
        lblPDesc: 'ការពណ៌នា',
        lblPImage: 'រូបភាព (URL ឬ ចុចអាប់ឡូត)',
        plhPImage: 'URL រូបភាព...',
        btnSelectImg: '📸 ជ្រើសរើស',

        checkoutModalTitle: '💵 ទូទាត់ប្រាក់ (Checkout)',
        lblGrandTotalCheckout: 'សរុបប្រាក់ត្រូវបង់ (Grand Total):',
        lblReceivedUsd: 'ប្រាក់ទទួល ($):',
        lblReceivedRiel: 'ប្រាក់ទទួល (៛):',
        lblChangeCheckout: 'ប្រាក់អាប់ (Change):',
        btnConfirmCheckout: '✅ បញ្ជាក់ការទូទាត់',

        modalShopTitle: '✏️ ប្តូរឈ្មោះហាង និង Logo',
        lblShopName: 'ឈ្មោះហាង:',
        plhShopName: 'វាយឈ្មោះហាងនៅទីនេះ...',
        lblShopPhone: 'លេខទូរស័ព្ទហាង:',
        lblShopPhonePlh: 'ឧ. 012 345 678',
        lblShopAddress: 'អាសយដ្ឋានហាង:',
        lblShopAddressPlh: 'ឧ. ផ្ទះលេខ ១, ផ្លូវ ០០...',
        lblShopLogo: 'ឡូហ្គោហាង:',
        lblShopQr: 'QR ទូទាត់ប្រាក់:',
        btnUploadLogo: '📸 ឡូហ្គោ',
        btnUploadQr: '📷 QR Code',
        lblTelegramTitle: '🤖 ការកំណត់ Telegram អតិថិជន:',
        plhTelegramUser: 'Telegram Username (ឧ. yourusername)',
        plhTelegramToken: 'Bot Token សម្រាប់ការលោតសារ',
        plhTelegramChatId: 'Chat ID សម្រាប់ទទួលសារ',
        btnCancel: 'បោះបង់',
        btnSave: 'រក្សាទុក',
        btnConfirmOk: 'យល់ព្រម',
        confirmDeleteTitle: 'បញ្ជាក់ការលុប',
        confirmNoticeTitle: 'ជូនដំណឹង',
        confirmClearCart: 'តើអ្នកពិតជាចង់លុបទំនិញទាំងអស់ចេញពីកន្ត្រកមែនទេ?',
        msgEmptyCart: 'គ្មានទំនិញក្នុងកន្ត្រកទេ!',
        msgRequireCust: 'សូមបញ្ចូលឈ្មោះអតិថិជនសិន!',
        custHistTitle: '🛍️ ប្រវត្តិទិញរបស់: ',
        custHistEmpty: 'អតិថិជននេះមិនទាន់មានប្រវត្តិទិញទេ',
        btnClose: 'បិទ',
        logoutTitle: 'បញ្ជាក់ការចាកចេញ',
        logoutConfirm: 'តើអ្នកពិតជាចង់ចាកចេញពីប្រព័ន្ធមែនទេ?',
        errInvalidPin: 'ឈ្មោះ ឬ លេខ PIN សម្ងាត់មិនត្រឹមត្រូវទេ!',
        errNoPermission: 'គ្មានសិទ្ធិ',
        errAdminOnlyLogo: 'មានតែគណនី Admin ប៉ុណ្ណោះដែលអាចប្តូរឈ្មោះ និង Logo បាន!',
        successTitle: 'ជោគជ័យ',
        msgShopSaved: 'ព័ត៌មានហាងត្រូវបានរក្សាទុកដោយជោគជ័យ! សូម Refresh ទំព័រ (F5) ដើម្បីឱ្យវាដំណើរការពេញលេញ។',
        msgSaveProductRequired: 'សូមបញ្ចូលឈ្មោះ និងតម្លៃលក់ (យ៉ាងហោចណាស់ ដុល្លារ ឬ រៀល)!',
        
        modalEditCustomerTitle: '✏️ កែប្រែព័ត៌មានអតិថិជន',
        modalNewCustomerTitle: '➕ អតិថិជនថ្មី',
        msgCustomerSaved: 'ព័ត៌មានអតិថិជនត្រូវបានរក្សាទុក!',
        confirmDeleteCustomer: 'តើអ្នកពិតជាចង់លុបអតិថិជននេះមែនទេ?',
        lblSumPaidTable: 'សរុបទូទាត់រួចក្នុងតារាង: ',
        lblSumUnpaidTable: 'សរុបរង់ចាំទូទាត់ក្នុងតារាង: ',
        lblSumExpenseTable: 'សរុបប្រាក់ចំណាយទាំងអស់ក្នុងតារាង: ',
        dashBtnHist: '📜 ប្រតិបត្តិការ',
        setEnableSoundLabel: '<strong style="color:var(--text-main);">🔊 បន្លឺសំឡេង (Enable Sound):</strong> បើកសំឡេង "ទីត!" ពេលស្កេន ឬចុចទំនិញចូលកន្ត្រក។',
        setReceiptFooterLabel: '📝 សារខាងក្រោមវិក្កយបត្រ (Receipt Footer Text)៖',
        setReceiptSizeLabel: '🖨️ ទំហំក្រដាសវិក្កយបត្រ (ព្រីន & ទាញយករូប)៖',
        setQuickToolsTitle: '🛠️ ឧបករណ៍ជំនួយពិសេស & ម៉ឺនុយឌីជីថល (Quick Tools) 🔒',
        btnUnlock: '🔓 ដោះសោ',
        lblCostShort: 'ដើម:',
        lblSellShort: 'លក់:',
        noDesc: 'មិនមានការពណ៌នា',
        thExpiry: 'កាលបរិច្ឆេទផុតកំណត់',
        noPosItems: 'មិនមានទំនិញទេ',
        lblOutStock: '❌ អស់ស្តុក',
        lblStockLeft: '📦 សល់:',
        btnAddShort: '➕ បន្ថែម',
        noInvRecords: 'មិនមានទិន្នន័យវិក្កយបត្រទេ',
        noExpRecords: 'មិនមានទិន្នន័យចំណាយទេ',
        stPaid: 'ទូទាត់រួច',
        stReady: 'រួចរាល់',
        stPreorder: 'កក់មុន',
        stUnpaid: 'រង់ចាំទូទាត់',
        btnViewShort: '👁️ មើល',
        btnPayShort: '💸 ទូទាត់',
        btnReadyShort: '📢 រួចរាល់',
        btnMarkDone: '✅ ធ្វើរួច',
        btnUndoDone: '❌ ដកចេញ',
        btnPrevPage: '◀ មុន',
        btnNextPage: 'បន្ទាប់ ▶',
        lblPage: 'ទំព័រ',
        lblOf: 'នៃ',
        lblTotalCount: 'សរុប',
        btnZReport: '🖨️ បោះពុម្ពរបាយការណ៍បិទបញ្ជី (Z-Report)',
        lblAboutLicense: '🔑 ព័ត៌មានសិទ្ធិប្រើប្រាស់ (License Status)',
        lblAboutBackup: '💾 គ្រប់គ្រងទិន្នន័យ (Backup & Restore All)',
        btnBackupAll: '💾 Backup ទិន្នន័យទាំងអស់',
        btnRestoreAll: '📂 Restore បញ្ចូលទិន្នន័យវិញ',
        confirmClearHistory: 'តើអ្នកពិតជាចង់លុបប្រវត្តិប្រតិបត្តិការទាំងអស់មែនទេ?'
    },
    en: {
        navDash: '📊 Dashboard',
        navInv: '📦 Inventory',
        navPos: '🛒 Point of Sale',
        navCust: '👥 Customers',
        navUnpaid: '📝 Invoices & Paid',
        navExp: '📉 Expenses',
        navHist: '📜 Activity Logs',
        navSet: '⚙️ Settings',
        navAbout: 'ℹ️ About System',
        navLogout: '🚪 Logout',
        pageDash: '📊 Dashboard Overview',
        pageInv: '📦 Inventory Management',
        pagePos: '🛒 Point of Sale (POS)',
        pageCust: '👥 Customer Management',
        pageUnpaid: '📝 Invoices & Payments',
        pageExp: '📉 Expense Tracker',
        pageHist: '📜 Activity Logs',
        pageSet: '⚙️ System Settings',
        pageAbout: 'ℹ️ About & Version Info',
        sidebarSub: 'ERP & POS System',
        currAccTitle: 'Current Account',
        adminUserText: '👤 Administrator',
        syncing: 'Syncing...',
        syncedOk: 'Up to date',
        syncFail: 'Sync Failed',

        dashBtnPos: '🛒 POS Sales',
        dashBtnInv: '📦 Stock',
        dashBtnUnpaid: '📝 Invoices',
        dashBtnExp: '📉 Expenses',
        dashBtnCust: '👥 Customers',
        lblDashDate: '📅 Select Date Range: ',
        lblDashTo: 'to',
        btnDashShowAll: 'Show All',
        lblDashItems: 'Total Items',
        lblDashQty: 'Total Qty in Stock',
        lblDashRev: 'Total Revenue',
        lblDashExp: 'Total Expenses',
        lblDashPending: 'Pending Payment',
        lblDashProfit: 'Net Profit',
        dashLowStockTitle: 'Low Stock Alert',
        dashTopSellTitle: '🏆 Top Selling Items',
        dashExpiryAlertTitle: '🚨 Expired / Near Expiry Alert',
        btnToggleSection: '🔽 Toggle',
        btnViewItem: 'View',
        thRank: 'Rank',
        thProdName: 'Product Name',
        thSoldQty: 'Sold Qty',
        thTotalRev: 'Total Revenue',
        rank1: '🥇 1st',
        rank2: '🥈 2nd',
        rank3: '🥉 3rd',
        rankN: 'No. ',
        noLowStock: 'No low stock items',
        noTopSell: 'No sales data yet',
        thLowName: 'Product Name',
        thLowCat: 'Category',
        thLowQty: 'Stock Left',
        thLowAction: 'Action',
        statusExpired: '❌ Expired',
        statusNearExpiry: '⚠️ ',
        daysUnit: ' days left',
        daysAgoUnit: ' days ago',

        searchInvPlh: '🔍 Search product name, SKU...',
        allCats: 'All Categories',
        allStatus: 'All Stock Status',
        inStock: '✅ In Stock (>0)',
        outStock: '❌ Out of Stock (0)',
        btnAddProd: '➕ Add Product',
        btnImportCsv: '📥 Import Excel (CSV)',
        btnExportCsv: '📤 Export Excel (CSV)',
        thImg: 'Image',
        thNameCode: 'Product Name / Barcode',
        thCategory: 'Category',
        thPrice: 'Price',
        thStock: 'Stock',
        thAction: 'Actions',
        tblSearchPlh: 'Search...',
        btnEdit: '✏️ Edit',
        btnDelete: '🗑️ Delete',
        unitBox: 'Box',
        noInvData: 'No data available',

        searchPosPlh: '🔍 Search product or scan barcode...',
        allCategoryTab: 'All',
        cartHeader: '🛒 Shopping Cart',
        cartEmpty: 'No items in cart',
        cartClear: '🗑️ Clear',
        lblSeller: 'Seller:',
        lblRate: 'Exchange Rate:',
        lblTotalQty: 'Total Qty:',
        lblDiscount: 'Discount:',
        lblTax: 'Tax (VAT):',
        lblGrandTotal: 'Grand Total:',
        custNamePlh: 'Customer Name (Required for Unpaid)',
        custPhonePlh: 'Phone Number (Optional)',
        btnPreorder: '📝 Pre-order',
        btnUnpaid: '📝 Unpaid',
        btnPaid: '💰 Paid Now',
        cartToggleTxt: 'Checkout Panel',
        cartTogglePrefix: 'Toggle Checkout Panel',
        itemsCountSuffix: 'items',

        searchUnpaidPlh: '🔍 Search invoices...',
        btnExportInv: '📥 Export (Excel)',
        thInvCode: 'Invoice ID',
        thInvDate: 'Date',
        thInvCust: 'Customer Name',
        thInvItems: 'Items',
        thInvTotal: 'Total',
        thInvStatus: 'Status',
        thInvSeller: 'Seller',
        lblSumPaid: 'Total Paid in Table: ',
        lblSumUnpaid: 'Total Unpaid in Table: ',

        searchExpPlh: '🔍 Search expenses...',
        btnAddExp: '➕ Record New Expense',
        thExpDate: 'Date',
        thExpCat: 'Category',
        thExpAmount: 'Amount',
        thExpNote: 'Description / Note',
        lblSumExp: 'Total Expenses in Table: ',

        searchCustPlh: '🔍 Search customers...',
        btnAddCust: '➕ Add Customer',
        btnExportJson: '📤 Export JSON',
        btnImportJson: '📥 Import JSON',
        thCustName: 'Customer Name',
        thCustPhone: 'Phone Number',
        thCustPaid: 'Total Purchases (Paid)',
        thCustUnpaid: 'Pending (Unpaid)',
        noCustData: 'No customers found',

        searchHistPlh: '🔍 Search activity logs...',
        btnClearHist: '🗑️ Clear All Logs',
        thHistDate: 'Date',
        thHistAction: 'Action',
        thHistTarget: 'Item / Customer Name',
        thHistCat: 'Category',
        thHistQty: 'Qty',
        thHistNote: 'Note',
        noHistData: 'No history records found',
        logSale: 'Sale Order',
        logAdd: 'New/Added Stock',
        logUpdate: 'Update Data',

        setAppearanceTitle: '🎨 Appearance & Theme Colors',
        setThemeModeLabel: 'Theme Mode:',
        btnThemeDark: '🌙 Dark Mode',
        btnThemeLight: '☀️ Light Mode',
        setAccentLabel: 'Accent Color:',
        setCustomColorLabel: 'Custom Color:',
        setSpecialFeaturesTitle: '📦 Special Product & Sales Features',
        setConditionLabel: 'Item Condition: Enable condition tracking (e.g. MISB, Loose).',
        setConditionHint: '(Separate conditions with commas ",")',
        setExpiryLabel: 'Expiry Date: Enable expiration tracking and alert warnings.',
        setPreorderLabel: 'Pre-order System: Allow recording advance deposits for incoming items.',
        setDeliveryFeeLabel: 'Default Delivery Fee:',
        setUserMgmtTitle: '👥 Staff & User Management',
        setUserMgmtSub: 'Create, edit, or manage roles and permissions for staff accounts.',
        btnAddNewUser: '➕ Add New User',
        thUserFullName: 'Full Name',
        thUserLogin: 'Login Username',
        thUserRole: 'Role',
        thUserPin: 'PIN Code',
        allRolesFilter: 'All Roles',
        cantDeleteAdmin: 'Cannot Delete',
        setSysTitle: '⚙️ System Settings',
        setSysSub: 'Toggle display for specific application modules and functions.',
        setStorePinLabel: '🔐 Store PIN (4 Digits):',
        setTickerNewsLabel: '📢 Bottom Marquee Notice (News Ticker):',
        setCustLabel: 'Customers: Enable customer records and profile management.',
        setUnpaidLabel: 'Unpaid Invoices: Allow storing pending credit invoices.',
        setLogsLabel: 'Activity Logs: Record all inventory and sales operations.',
        setCostLabel: 'Cost Price: Enable entering original product cost.',
        setDiscountLabel: 'Discount: Display discount options on checkout.',
        setShowSellerLabel: 'Show Seller: Display staff seller name on POS screen.',
        setTaxLabel: 'Tax (TAX/VAT): Apply sales tax rate of',
        setChgPassTitle: '🔐 Change Your Account Password',
        lblOldPass: 'Old Password:',
        lblNewPass: 'New Password:',
        btnChgPass: '🔄 Update Password',

        modalNewUserTitle: '👤 Create New Staff Account',
        modalEditUserTitle: '👤 Edit Staff Account',
        lblNuFullName: 'Full Name:',
        plhNuFullName: 'e.g. Seryneath Tang',
        lblNuUsername: 'Login Username:',
        plhNuUsername: 'e.g. staff01',
        lblNuPass: 'Password:',
        lblNuPin: 'Recovery PIN Code:',
        lblNuRole: 'Role:',
        optRoleSales: '🛒 Sales - POS Access Only',
        optRoleWarehouse: '📦 Warehouse - Inventory Access',
        optRoleManager: '💼 Manager - POS, Inventory & Reports',
        optRoleAdmin: '👑 Administrator - Full Access',
        lblAdminConfirm: '🔒 Confirm Your Admin Password:',
        plhAdminConfirm: 'Enter Admin password to confirm',
        btnSaveUser: 'Save Account',

        modalNewProductTitle: '➕ New Product',
        modalEditProductTitle: '✏️ Edit Product',
        lblPName: 'Product Name *',
        lblPCat: 'Category',
        lblPCost: 'Cost Price ($)',
        lblPPrice: 'Selling Price ($)',
        lblPRiel: 'Price (Riel ៛)',
        lblPBarcode: 'Barcode / SKU',
        btnAutoBarcode: '✨ Auto Barcode',
        plhBarcode: 'Scan or enter barcode...',
        lblPUnit: 'Unit',
        plhPUnit: 'e.g. Box, Pcs',
        lblPCondition: 'Item Condition',
        optConditionSelect: '-- Select --',
        lblPExpiry: 'Expiry Date *',
        lblPQty: 'Stock Quantity (Qty)',
        lblPDesc: 'Description',
        lblPImage: 'Product Image (URL or Upload)',
        plhPImage: 'Image URL...',
        btnSelectImg: '📸 Select',

        checkoutModalTitle: '💵 Checkout Payment',
        lblGrandTotalCheckout: 'Grand Total to Pay:',
        lblReceivedUsd: 'Received ($):',
        lblReceivedRiel: 'Received (៛):',
        lblChangeCheckout: 'Change:',
        btnConfirmCheckout: '✅ Confirm Payment',

        modalShopTitle: '✏️ Edit Shop Profile & Logo',
        lblShopName: 'Shop Name:',
        plhShopName: 'Enter shop name...',
        lblShopPhone: 'Shop Phone:',
        lblShopPhonePlh: 'e.g. 012 345 678',
        lblShopAddress: 'Shop Address:',
        lblShopAddressPlh: 'e.g. Street 00, Phnom Penh...',
        lblShopLogo: 'Shop Logo:',
        lblShopQr: 'Payment QR Code:',
        btnUploadLogo: '📸 Logo',
        btnUploadQr: '📷 QR Code',
        lblTelegramTitle: '🤖 Customer Telegram Settings:',
        plhTelegramUser: 'Telegram Username (e.g. yourusername)',
        plhTelegramToken: 'Bot Token for notifications',
        plhTelegramChatId: 'Chat ID to receive alerts',
        btnCancel: 'Cancel',
        btnSave: 'Save',
        btnConfirmOk: 'Confirm',
        confirmDeleteTitle: 'Confirm Action',
        confirmNoticeTitle: 'Notice',
        confirmClearCart: 'Are you sure you want to clear all items in the cart?',
        msgEmptyCart: 'The cart is currently empty!',
        msgRequireCust: 'Please enter customer name first!',
        custHistTitle: '🛍️ Purchase History of: ',
        custHistEmpty: 'This customer has no purchase history yet',
        btnClose: 'Close',
        logoutTitle: 'Confirm Logout',
        logoutConfirm: 'Are you sure you want to log out from the system?',
        errInvalidPin: 'Invalid Username or PIN Code!',
        errNoPermission: 'Access Denied',
        errAdminOnlyLogo: 'Only Admin account can change shop name and logo!',
        successTitle: 'Success',
        msgShopSaved: 'Shop info saved successfully! Please refresh the page (F5) to apply changes fully.',
        msgSaveProductRequired: 'Please enter product name and selling price (at least Dollar or Riel)!',

        modalEditCustomerTitle: '✏️ Edit Customer Info',
        modalNewCustomerTitle: '➕ New Customer',
        msgCustomerSaved: 'Customer information saved successfully!',
        confirmDeleteCustomer: 'Are you sure you want to delete this customer?',
        lblSumPaidTable: 'Total Paid in Table: ',
        lblSumUnpaidTable: 'Total Unpaid in Table: ',
        lblSumExpenseTable: 'Total Expenses in Table: ',
        dashBtnHist: '📜 Logs',
        setEnableSoundLabel: '<strong style="color:var(--text-main);">🔊 Enable Sound:</strong> Play beep sound on scan or adding items.',
        setReceiptFooterLabel: '📝 Receipt Footer Text:',
        setReceiptSizeLabel: '🖨️ Receipt Paper Size (Print & PNG):',
        setQuickToolsTitle: '🛠️ Quick Tools & Digital Menu 🔒',
        btnUnlock: '🔓 Unlock',
        lblCostShort: 'Cost:',
        lblSellShort: 'Price:',
        noDesc: 'No description',
        thExpiry: 'Expiry Date',
        noPosItems: 'No products found',
        lblOutStock: '❌ Out of Stock',
        lblStockLeft: '📦 Left:',
        btnAddShort: '➕ Add',
        noInvRecords: 'No invoices found',
        noExpRecords: 'No expense records found',
        stPaid: 'Paid',
        stReady: 'Ready',
        stPreorder: 'Pre-order',
        stUnpaid: 'Unpaid',
        btnViewShort: '👁️ View',
        btnPayShort: '💸 Pay',
        btnReadyShort: '📢 Ready',
        btnMarkDone: '✅ Done',
        btnUndoDone: '❌ Undo',
        btnPrevPage: '◀ Prev',
        btnNextPage: 'Next ▶',
        lblPage: 'Page',
        lblOf: 'of',
        lblTotalCount: 'Total',
        btnZReport: '🖨️ Print Z-Report',
        lblAboutLicense: '🔑 License Status',
        lblAboutBackup: '💾 Data Management (Backup & Restore All)',
        btnBackupAll: '💾 Backup All Data',
        btnRestoreAll: '📂 Restore Backup',
        confirmClearHistory: 'Are you sure you want to clear all activity logs?'
    },
    zh: {
        navDash: '📊 控制面板',
        navInv: '📦 库存管理',
        navPos: '🛒 收银前台',
        navCust: '👥 客户管理',
        navUnpaid: '📝 账单与结算',
        navExp: '📉 支出管理',
        navHist: '📜 操作记录',
        navSet: '⚙️ 系统设置',
        navAbout: 'ℹ️ 关于系统',
        navLogout: '🚪 退出登录',
        pageDash: '📊 综合控制台 (Dashboard)',
        pageInv: '📦 仓库库存管理 (Inventory)',
        pagePos: '🛒 收银前台系统 (POS)',
        pageCust: '👥 客户资料管理 (Customers)',
        pageUnpaid: '📝 账单明细与收款 (Invoices)',
        pageExp: '📉 财务支出记录 (Expenses)',
        pageHist: '📜 系统操作日志 (Logs)',
        pageSet: '⚙️ 系统通用设置 (Settings)',
        pageAbout: 'ℹ️ 关于系统与版本 (About)',
        sidebarSub: '智能 ERP & POS 管理系统',
        currAccTitle: '当前登录账户',
        adminUserText: '👤 系统管理员',
        syncing: '正在同步...',
        syncedOk: '数据已同步',
        syncFail: '同步失败',

        dashBtnPos: '🛒 前台收银',
        dashBtnInv: '📦 商品库存',
        dashBtnUnpaid: '📝 账单列表',
        dashBtnExp: '📉 财务支出',
        dashBtnCust: '👥 客户档案',
        lblDashDate: '📅 筛选数据展示日期范围：',
        lblDashTo: '至',
        btnDashShowAll: '显示全部',
        lblDashItems: '商品种类总数',
        lblDashQty: '库存总数量',
        lblDashRev: '营业收入总计',
        lblDashExp: '各项支出总计',
        lblDashPending: '待收账款总计',
        lblDashProfit: '净利润总计',
        dashLowStockTitle: '库存紧张预警 (Low Stock Alert)',
        dashTopSellTitle: '🏆 热销商品排行 (Top Selling Items)',
        dashExpiryAlertTitle: '🚨 临期/过期商品预警 (Expiry Alert)',
        btnToggleSection: '🔽 展开/收起',
        btnViewItem: '查看',
        thRank: '排名',
        thProdName: '商品名称',
        thSoldQty: '销量',
        thTotalRev: '销售额',
        rank1: '🥇 第一名',
        rank2: '🥈 第二名',
        rank3: '🥉 第三名',
        rankN: '第 ',
        noLowStock: '暂无库存紧张商品',
        noTopSell: '暂无销售数据',
        thLowName: '商品名称',
        thLowCat: '分类',
        thLowQty: '剩余库存',
        thLowAction: '操作',
        statusExpired: '❌ 已过期',
        statusNearExpiry: '⚠️ 剩余 ',
        daysUnit: ' 天',
        daysAgoUnit: ' 天前',

        searchInvPlh: '🔍 搜索商品名称、条形码...',
        allCats: '全部分类',
        allStatus: '全部库存状态',
        inStock: '✅ 现货 (>0)',
        outStock: '❌ 缺货 (0)',
        btnAddProd: '➕ 添加商品',
        btnImportCsv: '📥 导入表格 (CSV)',
        btnExportCsv: '📤 导出表格 (CSV)',
        thImg: '图片',
        thNameCode: '商品名称 / 条形码',
        thCategory: '类别',
        thPrice: '售价',
        thStock: '剩余库存',
        thAction: '操作',
        tblSearchPlh: '搜索...',
        btnEdit: '✏️ 编辑',
        btnDelete: '🗑️ 删除',
        unitBox: '盒 / Box',
        noInvData: '暂无相关数据',

        searchPosPlh: '🔍 搜索商品或扫描条形码...',
        allCategoryTab: '全部 (All)',
        cartHeader: '🛒 购物车',
        cartEmpty: '购物车暂无商品',
        cartClear: '🗑️ 清空',
        lblSeller: '收银员:',
        lblRate: '当前汇率:',
        lblTotalQty: '商品总件数:',
        lblDiscount: '折扣优惠:',
        lblTax: '税费 (VAT):',
        lblGrandTotal: '应付总金额:',
        custNamePlh: '客户姓名 (挂账必填)',
        custPhonePlh: '联系电话 (选填)',
        btnPreorder: '📝 预定订金',
        btnUnpaid: '📝 挂账待付',
        btnPaid: '💰 立即结账',
        cartToggleTxt: '结账面板',
        cartTogglePrefix: '收起/展开 结账面板',
        itemsCountSuffix: '件商品',

        searchUnpaidPlh: '🔍 搜索账单...',
        btnExportInv: '📥 导出表格 (Excel)',
        thInvCode: '账单编号',
        thInvDate: '日期时间',
        thInvCust: '客户姓名',
        thInvItems: '购买商品',
        thInvTotal: '总计金额',
        thInvStatus: '结款状态',
        thInvSeller: '收银员',
        lblSumPaid: '表格已结款总计: ',
        lblSumUnpaid: '表格待收账款总计: ',

        searchExpPlh: '🔍 搜索支出记录...',
        btnAddExp: '➕ 记一笔新支出',
        thExpDate: '支出日期',
        thExpCat: '支出分类 (Category)',
        thExpAmount: '支出金额',
        thExpNote: '详情描述 / 备注',
        lblSumExp: '表格支出金额总计: ',

        searchCustPlh: '🔍 搜索客户姓名或电话...',
        btnAddCust: '➕ 添加新客户',
        btnExportJson: '📤 导出 JSON',
        btnImportJson: '📥 导入 JSON',
        thCustName: '客户姓名',
        thCustPhone: '联系电话',
        thCustPaid: '累计消费 (已付)',
        thCustUnpaid: '挂账欠款 (待付)',
        noCustData: '暂无客户数据',

        searchHistPlh: '🔍 搜索操作记录...',
        btnClearHist: '🗑️ 清空所有记录',
        thHistDate: '日期时间',
        thHistAction: '操作类型',
        thHistTarget: '商品 / 客户名称',
        thHistCat: '分类',
        thHistQty: '变动数量',
        thHistNote: '备注说明',
        noHistData: '未查询到相关操作记录',
        logSale: '销售出库',
        logAdd: '采购入库/新增',
        logUpdate: '修改数据',

        setAppearanceTitle: '🎨 外观与主题配色 (Appearance & Colors)',
        setThemeModeLabel: '主题模式 (Theme Mode):',
        btnThemeDark: '🌙 暗黑模式 (Dark)',
        btnThemeLight: '☀️ 明亮模式 (Light)',
        setAccentLabel: '主题强调色 (Accent Color):',
        setCustomColorLabel: '自定义颜色:',
        setSpecialFeaturesTitle: '📦 商品与销售特殊功能',
        setConditionLabel: '商品成色状态 (Item Condition): 标识手办品质 (如 MISB、散货 Loose)。',
        setConditionHint: '(多个成色请用逗号 "," 隔开)',
        setExpiryLabel: '保质期/过期日期 (Expiry Date): 启用过期与临期预警通知功能。',
        setPreorderLabel: '定金预定系统 (Pre-order): 支持未入库商品的预定与订金登记。',
        setDeliveryFeeLabel: '默认配送费金额 (Default Delivery Fee):',
        setUserMgmtTitle: '👥 员工账户管理 (User Management)',
        setUserMgmtSub: '添加、修改或分配员工的操作权限 (Role)。',
        btnAddNewUser: '➕ 创建新账户',
        thUserFullName: '真实姓名',
        thUserLogin: '登录账号',
        thUserRole: '操作权限',
        thUserPin: '安全 PIN 码',
        allRolesFilter: '全部权限',
        cantDeleteAdmin: '不可删除',
        setSysTitle: '⚙️ 系统模块设置 (System Settings)',
        setSysSub: '开启或隐藏系统中的特定业务功能模块。',
        setStorePinLabel: '🔐 店铺进门密码 (Store PIN 4位数)：',
        setTickerNewsLabel: '📢 底部滚动通知内容 (News Ticker)：',
        setCustLabel: '客户档案 (Customers): 启用客户资料管理。',
        setUnpaidLabel: '挂账账单 (Unpaid Invoices): 支持赊账待付订单。',
        setLogsLabel: '操作日志 (Logs): 记录各项进出库操作。',
        setCostLabel: '成本进价 (Cost Price): 允许输入商品成本。',
        setDiscountLabel: '折扣优惠 (Discount): 在收银台显示打折选项。',
        setShowSellerLabel: '显示收银员 (Show Seller): 收银台显示员工姓名。',
        setTaxLabel: '增值税税率 (TAX/VAT): 收银税率为',
        setChgPassTitle: '🔐 修改当前登录账户密码',
        lblOldPass: '原密码 (Old Password):',
        lblNewPass: '新密码 (New Password):',
        btnChgPass: '🔄 确认修改密码',

        modalNewUserTitle: '👤 创建新员工账户',
        modalEditUserTitle: '👤 编辑员工账户资料',
        lblNuFullName: '真实姓名 (Full Name):',
        plhNuFullName: '例如: 张三',
        lblNuUsername: '登录用户名 (Username):',
        plhNuUsername: '例如: staff01',
        lblNuPass: '登录密码 (Password):',
        lblNuPin: '安全恢复 PIN 码 (Recovery PIN):',
        lblNuRole: '分配操作权限 (Role):',
        optRoleSales: '🛒 销售员 (Sales) - 仅限收银前台',
        optRoleWarehouse: '📦 仓库员 (Warehouse) - 库存管理',
        optRoleManager: '💼 门店店长 (Manager) - 收银, 库存, 报表',
        optRoleAdmin: '👑 管理员 (Admin) - 完整最高权限',
        lblAdminConfirm: '🔒 请输入管理员密码确认：',
        plhAdminConfirm: '输入管理员密码以确认操作',
        btnSaveUser: '保存账户信息',

        modalNewProductTitle: '➕ 添加新商品',
        modalEditProductTitle: '✏️ 编辑商品信息',
        lblPName: '商品名称 *',
        lblPCat: '商品分类 (Category)',
        lblPCost: '成本进价 ($)',
        lblPPrice: '销售价格 ($)',
        lblPRiel: '瑞尔售价 (Riel ៛)',
        lblPBarcode: '商品条码 / SKU',
        btnAutoBarcode: '✨ 自动生成条码',
        plhBarcode: '扫描或输入条形码...',
        lblPUnit: '计量单位 (Unit)',
        plhPUnit: '例如: 盒, 件, 箱',
        lblPCondition: '商品成色 (Condition)',
        optConditionSelect: '-- 请选择 --',
        lblPExpiry: '保质/过期日期 *',
        lblPQty: '库存数量 (Qty)',
        lblPDesc: '商品详情描述',
        lblPImage: '商品图片 (链接或上传)',
        plhPImage: '图片 URL 链接...',
        btnSelectImg: '📸 选择本地图片',

        checkoutModalTitle: '💵 结账收款 (Checkout)',
        lblGrandTotalCheckout: '应收总额 (Grand Total):',
        lblReceivedUsd: '实收美金 ($):',
        lblReceivedRiel: '实收瑞尔 (៛):',
        lblChangeCheckout: '找零金额 (Change):',
        btnConfirmCheckout: '✅ 确认收款完成',

        modalShopTitle: '✏️ 修改店铺名称与标志',
        lblShopName: '店铺名称:',
        plhShopName: '在此输入店铺名称...',
        lblShopPhone: '联系电话:',
        lblShopPhonePlh: '例如: 012 345 678',
        lblShopAddress: '店铺地址:',
        lblShopAddressPlh: '例如: 00路，金边市...',
        lblShopLogo: '店铺Logo:',
        lblShopQr: '收款二维码 (QR):',
        btnUploadLogo: '📸 上传Logo',
        btnUploadQr: '📷 上传收款码',
        lblTelegramTitle: '🤖 客户 Telegram 通知设置:',
        plhTelegramUser: 'Telegram 用户名 (例如: yourusername)',
        plhTelegramToken: '用于发送通知的 Bot Token',
        plhTelegramChatId: '用于接收通知的 Chat ID',
        btnCancel: '取消',
        btnSave: '保存更改',
        btnConfirmOk: '确定',
        confirmDeleteTitle: '确认操作',
        confirmNoticeTitle: '系统提示',
        confirmClearCart: '您确定要清空购物车中的所有商品吗？',
        msgEmptyCart: '购物车为空，请先添加商品！',
        msgRequireCust: '请先输入客户姓名！',
        custHistTitle: '🛍️ 购买历史: ',
        custHistEmpty: '该客户暂无购买历史记录',
        btnClose: '关闭',
        logoutTitle: '确认退出',
        logoutConfirm: '您确定要退出登录吗？',
        errInvalidPin: '用户名或安全 PIN 码错误！',
        errNoPermission: '权限不足',
        errAdminOnlyLogo: '只有管理员账户才能修改店名和Logo！',
        successTitle: '成功',
        msgShopSaved: '店铺信息保存成功！请刷新页面 (F5) 以全面生效。',
        msgSaveProductRequired: '请输入商品名称和售价（美元或瑞尔至少填一项）！',

        modalEditCustomerTitle: '✏️ 编辑客户资料',
        modalNewCustomerTitle: '➕ 添加新客户',
        msgCustomerSaved: '客户信息保存成功！',
        confirmDeleteCustomer: '您确定要删除该客户吗？',
        lblSumPaidTable: '表格已结款总计: ',
        lblSumUnpaidTable: '表格待收账款总计: ',
        lblSumExpenseTable: '表格支出金额总计: ',
        dashBtnHist: '📜 操作记录',
        setEnableSoundLabel: '<strong style="color:var(--text-main);">🔊 启用提示音 (Enable Sound):</strong> 扫码或添加商品时播放提示音。',
        setReceiptFooterLabel: '📝 小票底部致谢语 (Receipt Footer):',
        setReceiptSizeLabel: '🖨️ 小票纸张尺寸 (打印与导出图片):',
        setQuickToolsTitle: '🛠️ 快捷工具与电子菜单 (Quick Tools) 🔒',
        btnUnlock: '🔓 解锁',
        lblCostShort: '成本:',
        lblSellShort: '售价:',
        noDesc: '暂无描述',
        thExpiry: '过期日期',
        noPosItems: '暂无商品',
        lblOutStock: '❌ 缺货',
        lblStockLeft: '📦 余:',
        btnAddShort: '➕ 添加',
        noInvRecords: '暂无账单记录',
        noExpRecords: '暂无支出记录',
        stPaid: '已结款',
        stReady: '已备好',
        stPreorder: '预定',
        stUnpaid: '待付款',
        btnViewShort: '👁️ 查看',
        btnPayShort: '💸 收款',
        btnReadyShort: '📢 备好',
        btnMarkDone: '✅ 完成',
        btnUndoDone: '❌ 撤销',
        btnPrevPage: '◀ 上一页',
        btnNextPage: '下一页 ▶',
        lblPage: '第',
        lblOf: '/',
        lblTotalCount: '共',
        btnZReport: '🖨️ 打印日结报表 (Z-Report)',
        lblAboutLicense: '🔑 授权状态信息 (License Status)',
        lblAboutBackup: '💾 数据备份与恢复 (Backup & Restore)',
        btnBackupAll: '💾 备份全部数据',
        btnRestoreAll: '📂 恢复备份数据',
        confirmClearHistory: '您确定要清空所有操作记录吗？'
    }
};

window.changeAppLanguage = function(lang) {
    localStorage.setItem('app_lang', lang);
    const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};

    const setHtml = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
    const setText = (id, text) => { const el = document.getElementById(id); if (el) el.innerText = text; };

    setHtml('nav-dashboard', `<i>📊</i> ${d.navDash ? d.navDash.replace('📊 ', '') : 'ផ្ទាំងធំ'}`);
    setHtml('nav-inventory', `<i>📦</i> ${d.navInv ? d.navInv.replace('📦 ', '') : 'គ្រប់គ្រងស្តុក'}`);
    setHtml('nav-pos', `<i>🛒</i> ${d.navPos ? d.navPos.replace('🛒 ', '') : 'ប្រព័ន្ធលក់ (POS)'}`);
    setHtml('nav-customers', `<i>👥</i> ${d.navCust ? d.navCust.replace('👥 ', '') : 'អតិថិជន'}`);
    setHtml('nav-unpaid', `<i>📝</i> ${d.navUnpaid ? d.navUnpaid.replace('📝 ', '') : 'វិក្កយបត្រ & ទូទាត់'}`);
    setHtml('nav-expenses', `<i>📉</i> ${d.navExp ? d.navExp.replace('📉 ', '') : 'ការចំណាយ'}`);
    setHtml('nav-history', `<i>📜</i> ${d.navHist ? d.navHist.replace('📜 ', '') : 'ប្រតិបត្តិការ'}`);
    setHtml('nav-settings', `<i>⚙️</i> ${d.navSet ? d.navSet.replace('⚙️ ', '') : 'ការកំណត់'}`);
    setHtml('nav-about', `<i>ℹ️</i> ${d.navAbout ? d.navAbout.replace('ℹ️ ', '') : 'អំពីប្រព័ន្ធ'}`);
    setHtml('nav-logout', `<i>🚪</i> ${d.navLogout ? d.navLogout.replace('🚪 ', '') : 'ចាកចេញ (Logout)'}`);

    const subTextEl = document.querySelector('.sidebar .sub-text');
    if (subTextEl) subTextEl.innerText = d.sidebarSub || 'ប្រព័ន្ធគ្រប់គ្រង ERP & POS';

    const userAccTitleEl = document.querySelector('.sidebar div[style*="font-size: var(--fs-12)"]');
    if (userAccTitleEl) userAccTitleEl.innerText = d.currAccTitle || 'គណនីបច្ចុប្បន្ន';

    const userDisplayEl = document.getElementById('currentUserDisplay');
    if (userDisplayEl && !window.activeUser) userDisplayEl.innerHTML = d.adminUserText || '👤 អ្នកគ្រប់គ្រងប្រព័ន្ធ';

    const activeTab = document.querySelector('.tab-content.active');
    if (activeTab) {
        const tabId = activeTab.id.replace('tab-', '');
        const titleMap = {
            dashboard: d.pageDash || '📊 ផ្ទាំងព័ត៌មានទូទៅ (Dashboard)',
            inventory: d.pageInv || '📦 គ្រប់គ្រងស្តុក (Inventory)',
            pos: d.pagePos || '🛒 ប្រព័ន្ធលក់ (Point of Sale)',
            customers: d.pageCust || '👥 គ្រប់គ្រងអតិថិជន (Customers)',
            unpaid: d.pageUnpaid || '📝 វិក្កយបត្រ & ទូទាត់ (Invoices)',
            expenses: d.pageExp || '📉 ការចំណាយ (Expenses)',
            history: d.pageHist || '📜 ប្រវត្តិប្រតិបត្តិការ (Activity Logs)',
            settings: d.pageSet || '⚙️ ការកំណត់ប្រព័ន្ធ (Settings)',
            about: d.pageAbout || 'ℹ️ អំពីប្រព័ន្ធ (About & Version)'
        };
        if (titleMap[tabId] && document.getElementById('pageTitle')) document.getElementById('pageTitle').innerText = titleMap[tabId];
    }

    setHtml('grid-btn-pos', `<i style="font-size: 30px; margin-bottom: 5px;">🛒</i>${d.dashBtnPos ? d.dashBtnPos.replace('🛒 ', '') : 'លក់ (POS)'}`);
    setHtml('grid-btn-inv', `<i style="font-size: 30px; margin-bottom: 5px;">📦</i>${d.dashBtnInv ? d.dashBtnInv.replace('📦 ', '') : 'ស្តុកទំនិញ'}`);
    setHtml('grid-btn-unpaid', `<i style="font-size: 30px; margin-bottom: 5px;">📝</i>${d.dashBtnUnpaid ? d.dashBtnUnpaid.replace('📝 ', '') : 'វិក្កយបត្រ'}`);
    setHtml('grid-btn-exp', `<i style="font-size: 30px; margin-bottom: 5px;">📉</i>${d.dashBtnExp ? d.dashBtnExp.replace('📉 ', '') : 'ចំណាយ'}`);
    setHtml('grid-btn-cust', `<i style="font-size: 30px; margin-bottom: 5px;">👥</i>${d.dashBtnCust ? d.dashBtnCust.replace('👥 ', '') : 'អតិថិជន'}`);
    setHtml('grid-btn-hist', `<i style="font-size: 30px; margin-bottom: 5px;">📜</i>${d.dashBtnHist ? d.dashBtnHist.replace('📜 ', '') : 'ប្រតិបត្តិការ'}`);

    setText('lblDashItems', d.lblDashItems || 'មុខទំនិញសរុប (Items)');
    setText('lblDashQty', d.lblDashQty || 'ស្តុកសរុប (Total Qty)');
    setText('lblDashRev', d.lblDashRev || 'ចំណូលលក់បាន (Revenue)');
    setText('lblDashExp', d.lblDashExp || 'ចំណាយសរុប (Expenses)');
    setText('lblDashPending', d.lblDashPending || 'ប្រាក់រង់ចាំទូទាត់ (Pending)');
    setText('lblDashProfit', d.lblDashProfit || 'ប្រាក់ចំណេញសុទ្ធ (Net Profit)');

    const dashToolbar = document.querySelector('#tab-dashboard .toolbar');
    if (dashToolbar) {
        const spans = dashToolbar.querySelectorAll('span');
        if (spans.length >= 2) {
            spans[0].innerText = d.lblDashDate || '📅 ជ្រើសរើសកាលបរិច្ឆេទបង្ហាញ៖ ';
            spans[1].innerText = d.lblDashTo || 'ដល់';
        }
        const btnShowAll = dashToolbar.querySelector('button[data-dash-preset="all"]');
        if (btnShowAll) btnShowAll.innerText = d.btnDashShowAll || 'បង្ហាញទាំងអស់';
        const presetLabels = lang === 'en'
            ? { today: 'Today', month: 'This Month', '3m': '3M', '6m': '6M', '1y': '1Y', '3y': '3Y' }
            : (lang === 'zh'
                ? { today: '今天', month: '本月', '3m': '3个月', '6m': '6个月', '1y': '1年', '3y': '3年' }
                : { today: 'ថ្ងៃនេះ', month: 'ខែនេះ', '3m': '៣ ខែ', '6m': '៦ ខែ', '1y': '១ ឆ្នាំ', '3y': '៣ ឆ្នាំ' });
        Object.keys(presetLabels).forEach(pk => {
            const pb = dashToolbar.querySelector(`button[data-dash-preset="${pk}"]`);
            if (pb) pb.innerText = presetLabels[pk];
        });
    }

    const expiryH3 = document.querySelector('#expiryAlertSection h3');
    if (expiryH3) expiryH3.innerText = d.dashExpiryAlertTitle || '🚨 ថ្នាំជិតផុតកំណត់ (Expired / Near Expiry Alert)';

    const lowStockH3 = document.querySelector('#tab-dashboard h3[style*="color: var(--primary)"]');
    if (lowStockH3) lowStockH3.innerText = d.dashLowStockTitle || 'ជិតអស់ពីស្តុក (Low Stock Alert)';

    const topSellH3 = document.querySelector('#tab-dashboard h3[style*="color: var(--success)"]');
    if (topSellH3) topSellH3.innerText = d.dashTopSellTitle || '🏆 ទំនិញលក់ដាច់ជាងគេ (Top Selling Items)';

    document.querySelectorAll('#tab-dashboard .btn-outline').forEach(b => {
        if (b.innerText.includes('បិទ/បើក') || b.innerText.includes('Toggle') || b.innerText.includes('展开')) {
            b.innerText = d.btnToggleSection || '🔽 បិទ/បើក';
        }
    });

    const topSellThead = document.querySelector('#topSellingTable')?.parentElement?.querySelectorAll('thead th');
    if (topSellThead && topSellThead.length >= 4) {
        topSellThead[0].innerText = d.thRank || 'ចំណាត់ថ្នាក់';
        topSellThead[1].innerText = d.thProdName || 'ឈ្មោះទំនិញ';
        topSellThead[2].innerText = d.thSoldQty || 'ចំនួនលក់បាន';
        topSellThead[3].innerText = d.thTotalRev || 'ចំណូលសរុប';
    }

    const lowStockThead = document.querySelector('#lowStockTable')?.parentElement?.querySelectorAll('thead th');
    if (lowStockThead && lowStockThead.length >= 4) {
        lowStockThead[0].innerText = d.thLowName || 'ឈ្មោះទំនិញ';
        lowStockThead[1].innerText = d.thLowCat || 'ប្រភេទ';
        lowStockThead[2].innerText = d.thLowQty || 'ស្តុកនៅសល់';
        lowStockThead[3].innerText = d.thLowAction || 'សកម្មភាព';
    }

    if (document.getElementById('searchInput')) document.getElementById('searchInput').placeholder = d.searchInvPlh || '🔍 ស្វែងរកទូទៅ...';
    if (document.getElementById('btnAddNewProduct')) document.getElementById('btnAddNewProduct').innerText = d.btnAddProd || '➕ បន្ថែមទំនិញ';

    const excelBtns = document.querySelectorAll('#inventoryExcelAction button');
    if (excelBtns.length >= 2) {
        excelBtns[0].innerText = d.btnImportCsv || '📥 Import Excel (CSV)';
        excelBtns[1].innerText = d.btnExportCsv || '📤 Export Excel (CSV)';
    }

    const filterStatus = document.getElementById('filterStatus');
    if (filterStatus && filterStatus.options.length >= 3) {
        filterStatus.options[0].text = d.allStatus || 'គ្រប់ស្ថានភាពស្តុក';
        filterStatus.options[1].text = d.inStock || '✅ នៅមានស្តុក (>0)';
        filterStatus.options[2].text = d.outStock || '❌ អស់ស្តុក (0)';
    }

    const filterCat = document.getElementById('filterCategory');
    if (filterCat && filterCat.options.length > 0) {
        filterCat.options[0].text = d.allCats || 'គ្រប់ប្រភេទ';
    }

    setText('lblCartHeaderTitle', d.cartHeader || '🛒 កន្ត្រកទំនិញ');
    setText('btnClearCartBtn', d.cartClear || '🗑️ បោះបង់');
    setText('lblSellerText', d.lblSeller || 'អ្នកលក់ (Seller):');
    setText('lblRateText', d.lblRate || 'អត្រាប្តូរប្រាក់ (Rate):');
    setText('lblQtyText', d.lblTotalQty || 'សរុបចំនួន (Qty):');
    setText('lblDiscountText', d.lblDiscount || 'បញ្ចុះតម្លៃ:');
    setText('lblTaxText', d.lblTax || 'ពន្ធអាករ:');
    setText('lblTotalText', d.lblGrandTotal || 'សរុបទឹកប្រាក់:');

    if (document.getElementById('posSearch')) document.getElementById('posSearch').placeholder = d.searchPosPlh || '🔍 ស្វែងរក ឬ ស្កេនបាកូដ...';
    if (document.getElementById('posCustomerName')) document.getElementById('posCustomerName').placeholder = d.custNamePlh || 'ឈ្មោះអតិថិជន...';
    if (document.getElementById('posCustomerPhone')) document.getElementById('posCustomerPhone').placeholder = d.custPhonePlh || 'លេខទូរស័ព្ទ...';
    if (document.getElementById('btnCheckoutPreorder')) document.getElementById('btnCheckoutPreorder').innerText = d.btnPreorder || '📝 កក់ប្រាក់';
    if (document.getElementById('btnCheckoutUnpaid')) document.getElementById('btnCheckoutUnpaid').innerText = d.btnUnpaid || '📝 រង់ចាំទូទាត់';
    if (document.getElementById('btnCheckoutPaid')) document.getElementById('btnCheckoutPaid').innerText = d.btnPaid || '💰 ទូទាត់រួច';

    if (document.getElementById('searchUnpaid')) document.getElementById('searchUnpaid').placeholder = d.searchUnpaidPlh || '🔍 ស្វែងរកទូទៅ...';
    if (document.getElementById('searchExpense')) document.getElementById('searchExpense').placeholder = d.searchExpPlh || '🔍 ស្វែងរកការចំណាយ...';
    if (document.getElementById('searchCustomer')) document.getElementById('searchCustomer').placeholder = d.searchCustPlh || '🔍 ស្វែងរកទូទៅ...';
    if (document.getElementById('historySearch')) document.getElementById('historySearch').placeholder = d.searchHistPlh || '🔍 ស្វែងរកទូទៅ...';

    const btnExportInvEl = document.querySelector('#tab-unpaid .toolbar button');
    if (btnExportInvEl) btnExportInvEl.innerText = d.btnExportInv || '📥 ទាញយក (Excel)';

    const btnAddExpEl = document.querySelector('#tab-expenses .toolbar button');
    if (btnAddExpEl) btnAddExpEl.innerText = d.btnAddExp || '➕ កត់ត្រាចំណាយថ្មី';

    const custToolbarBtns = document.querySelectorAll('#tab-customers .toolbar button');
    if (custToolbarBtns.length >= 3) {
        custToolbarBtns[0].innerText = d.btnExportJson || '📤 Export JSON';
        custToolbarBtns[1].innerText = d.btnImportJson || '📥 Import JSON';
        custToolbarBtns[2].innerText = d.btnAddCust || '➕ បន្ថែមអតិថិជន';
    }

    const btnClearHistEl = document.querySelector('#tab-history .toolbar button');
    if (btnClearHistEl) btnClearHistEl.innerText = d.btnClearHist || '🗑️ លុបប្រវត្តិទាំងអស់';

    const settingsCards = document.querySelectorAll('#tab-settings > div > div');
    if (settingsCards.length >= 5) {
        const h2Theme = settingsCards[0].querySelector('h2');
        if (h2Theme) h2Theme.innerText = d.setAppearanceTitle || '🎨 ការកំណត់រូបរាង និងពណ៌';
        const lblThemeMode = settingsCards[0].querySelector('label');
        if (lblThemeMode) lblThemeMode.innerText = d.setThemeModeLabel || 'ពណ៌ផ្ទៃខាងក្រោយ (Theme Mode):';
        setText('themeModeDarkBtn', d.btnThemeDark || '🌙 ងងឹត (Dark)');
        setText('themeModeLightBtn', d.btnThemeLight || '☀️ ភ្លឺ (Light)');
        const lblAccent = settingsCards[0].querySelectorAll('label')[1];
        if (lblAccent) lblAccent.innerText = d.setAccentLabel || 'ពណ៌គោល (Accent Color):';
        const lblCustomCol = settingsCards[0].querySelector('label[for="customColorPicker"]');
        if (lblCustomCol) lblCustomCol.innerText = d.setCustomColorLabel || 'ជ្រើសរើសពណ៌ផ្សេង:';

        const h2Features = settingsCards[1].querySelector('h2');
        if (h2Features) h2Features.innerText = d.setSpecialFeaturesTitle || '📦 មុខងារទំនិញ និងការលក់ពិសេស';
        const featLabels = settingsCards[1].querySelectorAll('label span');
        if (featLabels.length >= 3) {
            featLabels[0].innerHTML = d.setConditionLabel || '<strong style="color:var(--text-main);">ស្ថានភាពទំនិញ (Item Condition):</strong>';
            featLabels[1].innerHTML = d.setExpiryLabel || '<strong style="color:var(--text-main);">កាលបរិច្ឆេទផុតកំណត់ (Expiry Date):</strong>';
            featLabels[2].innerHTML = d.setPreorderLabel || '<strong style="color:var(--text-main);">ប្រព័ន្ធកក់ប្រាក់ (Pre-order):</strong>';
        }
        const condHint = document.querySelector('#conditionListContainer > div');
        if (condHint) condHint.innerText = d.setConditionHint || '(សរសេរស្ថានភាពដោយខណ្ឌដោយសញ្ញាក្បៀស ",")';

        const delivSpan = settingsCards[1].querySelector('div span strong');
        if (delivSpan) delivSpan.innerText = d.setDeliveryFeeLabel || 'ថ្លៃសេវាដឹកជញ្ជូនទូទៅ (Default Delivery Fee):';

        const h2User = settingsCards[2].querySelector('h2');
        if (h2User) h2User.innerText = d.setUserMgmtTitle || '👥 គ្រប់គ្រងគណនីបុគ្គលិក (User Management)';
        const pUser = settingsCards[2].querySelector('p');
        if (pUser) pUser.innerText = d.setUserMgmtSub || 'បង្កើត លុប ឬកែប្រែគណនី និងកំណត់សិទ្ធិ (Role) អោយបុគ្គលិកប្រើប្រាស់។';
        const btnUser = settingsCards[2].querySelector('button');
        if (btnUser) btnUser.innerText = d.btnAddNewUser || '➕ បង្កើតគណនីថ្មី';

        const h2Sys = settingsCards[3].querySelector('h2');
        if (h2Sys) h2Sys.innerText = d.setSysTitle || '⚙️ ការកំណត់ប្រព័ន្ធ (System Settings)';
        const pSys = settingsCards[3].querySelector('p');
        if (pSys) pSys.innerText = d.setSysSub || 'កំណត់មុខងារ (Modules) ណាខ្លះដែលអ្នកចង់បង្ហាញ ឬលាក់។';
        const pinLblEl = document.getElementById('lblSetStorePin');
        if (pinLblEl) pinLblEl.innerHTML = `<strong style="color:var(--text-main);">${d.setStorePinLabel || '🔐 លេខកូដសម្ងាត់ហាង (Store PIN - ៤ ខ្ទង់)៖'}</strong>`;
        const tickLblEl = document.getElementById('lblSetTickerNews');
        if (tickLblEl) tickLblEl.innerHTML = `<strong style="color:var(--text-main);">${d.setTickerNewsLabel || '📢 អក្សររត់ជូនដំណឹងលើ Welcome Screen (News Ticker)៖'}</strong>`;
        const sndLblEl = document.getElementById('lblSetEnableSound');
        if (sndLblEl) sndLblEl.innerHTML = d.setEnableSoundLabel || '<strong style="color:var(--text-main);">🔊 បន្លឺសំឡេង (Enable Sound):</strong>';
        const ftrLblEl = document.getElementById('lblSetReceiptFooter');
        if (ftrLblEl) ftrLblEl.innerHTML = `<strong style="color:var(--text-main);">${d.setReceiptFooterLabel || '📝 សារខាងក្រោមវិក្កយបត្រ (Receipt Footer Text)៖'}</strong>`;
        const szLblEl = document.getElementById('lblSetReceiptSize');
        if (szLblEl) szLblEl.innerHTML = `<strong style="color:var(--text-main);">${d.setReceiptSizeLabel || '🖨️ ទំហំក្រដាសវិក្កយបត្រ (ព្រីន & ទាញយករូប)៖'}</strong>`;
        if (settingsCards.length >= 6) {
            const h2Qt = settingsCards[5].querySelector('h2');
            if (h2Qt) h2Qt.innerText = d.setQuickToolsTitle || '🛠️ ឧបករណ៍ជំនួយពិសេស (Quick Tools) 🔒';
            const btnQt = settingsCards[5].querySelector('button');
            if (btnQt) btnQt.innerText = d.btnUnlock || '🔓 ដោះសោ';
        }
        const sysLabels = settingsCards[3].querySelectorAll('label span');
        if (sysLabels.length >= 6) {
            sysLabels[0].innerHTML = d.setCustLabel || '<strong style="color:var(--text-main);">អតិថិជន (Customers):</strong>';
            sysLabels[1].innerHTML = d.setUnpaidLabel || '<strong style="color:var(--text-main);">រង់ចាំទូទាត់ (Unpaid Invoices):</strong>';
            sysLabels[2].innerHTML = d.setLogsLabel || '<strong style="color:var(--text-main);">ប្រវត្តិប្រតិបត្តិការ (Logs):</strong>';
            sysLabels[3].innerHTML = d.setCostLabel || '<strong style="color:var(--text-main);">តម្លៃដើម (Cost Price):</strong>';
            sysLabels[4].innerHTML = d.setDiscountLabel || '<strong style="color:var(--text-main);">ការបញ្ចុះតម្លៃ (Discount):</strong>';
            sysLabels[5].innerHTML = d.setShowSellerLabel || '<strong style="color:var(--text-main);">បង្ហាញឈ្មោះអ្នកលក់ (Show Seller):</strong>';
        }
        const taxSpan = settingsCards[3].querySelector('div span strong');
        if (taxSpan) taxSpan.innerText = d.setTaxLabel || 'ពន្ធអាករ (TAX/VAT): គិតពន្ធលើការលក់ ចំនួន';

        const h2Pass = settingsCards[4].querySelector('h2');
        if (h2Pass) h2Pass.innerText = d.setChgPassTitle || '🔐 ផ្លាស់ប្តូរលេខកូដសម្ងាត់គណនីរបស់អ្នក';
        const passLabels = settingsCards[4].querySelectorAll('label');
        if (passLabels.length >= 2) {
            passLabels[0].innerText = d.lblOldPass || 'លេខកូដចាស់ (Old Password):';
            passLabels[1].innerText = d.lblNewPass || 'លេខកូដថ្មី (New Password):';
        }
        const btnPass = settingsCards[4].querySelector('button');
        if (btnPass) btnPass.innerText = d.btnChgPass || '🔄 ផ្លាស់ប្តូរលេខកូដ';
    }

    const updateTableHeaders = (tableId, headers) => {
        const ths = document.querySelectorAll(`#${tableId} thead .header-row th`);
        if (ths && ths.length === headers.length) {
            headers.forEach((h, idx) => {
                const hasSort = ths[idx].querySelector('span');
                ths[idx].innerHTML = hasSort ? `${h} <span>⬍</span>` : h;
            });
        }
        document.querySelectorAll(`#${tableId} .col-filter`).forEach(inp => {
            inp.placeholder = d.tblSearchPlh || 'ស្វែងរក...';
        });
    };

    updateTableHeaders('mainUnpaidTable', [d.thInvCode||'លេខវិក្កយបត្រ', d.thInvDate||'កាលបរិច្ឆេទ', d.thInvCust||'ឈ្មោះអតិថិជន', d.thInvItems||'ទំនិញ', d.thInvTotal||'សរុប', d.thInvStatus||'ស្ថានភាព', d.thInvSeller||'អ្នកលក់', d.thAction||'សកម្មភាព']);
    updateTableHeaders('mainExpenseTable', [d.thExpDate||'កាលបរិច្ឆេទ', d.thExpCat||'ចំណាត់ថ្នាក់', d.thExpAmount||'ទឹកប្រាក់', d.thExpNote||'ចំណាំ', d.thAction||'សកម្មភាព']);
    updateTableHeaders('mainCustomerTable', [d.thCustName||'អតិថិជន', d.thCustPhone||'លេខទូរស័ព្ទ', d.thCustPaid||'សរុបទិញ', d.thCustUnpaid||'ជំពាក់', d.thAction||'សកម្មភាព']);
    updateTableHeaders('mainHistoryTable', [d.thHistDate||'កាលបរិច្ឆេទ', d.thHistAction||'សកម្មភាព', d.thHistTarget||'ទំនិញ/អតិថិជន', d.thHistCat||'ប្រភេទ', d.thHistQty||'ចំនួន', d.thHistNote||'ចំណាំ']);
    updateTableHeaders('mainUserTable', [d.thUserFullName||'ឈ្មោះពេញ', d.thUserLogin||'ឈ្មោះ Login', d.thUserRole||'សិទ្ធិប្រើប្រាស់', d.thUserPin||'លេខ PIN', d.thAction||'សកម្មភាព']);

    const userRoleFilter = document.querySelector('#mainUserTable select.col-filter');
    if (userRoleFilter && userRoleFilter.options.length > 0) {
        userRoleFilter.options[0].text = d.allRolesFilter || 'ទាំងអស់';
    }

    const zRepBtn = document.querySelector('#tab-dashboard button[onclick*="printZReport"]');
    if (zRepBtn) zRepBtn.innerText = d.btnZReport || '🖨️ បោះពុម្ពរបាយការណ៍បិទបញ្ជី (Z-Report)';

    const expThead = document.querySelectorAll('#expiryAlertSection thead th');
    if (expThead.length >= 5) {
        expThead[0].innerText = d.thProdName || 'ឈ្មោះទំនិញ';
        expThead[1].innerText = d.thCategory || 'ប្រភេទ';
        expThead[2].innerText = d.thExpiry || 'ថ្ងៃផុតកំណត់';
        expThead[3].innerText = d.thInvStatus || 'ស្ថានភាព';
        expThead[4].innerText = d.thAction || 'សកម្មភាព';
    }

    const aboutH2s = document.querySelectorAll('#tab-about h2');
    if (aboutH2s.length >= 2) {
        aboutH2s[0].innerText = d.lblAboutLicense || '🔑 ព័ត៌មានសិទ្ធិប្រើប្រាស់ (License Status)';
        aboutH2s[1].innerText = d.lblAboutBackup || '💾 គ្រប់គ្រងទិន្នន័យ (Backup & Restore All)';
    }
    const bkpBtn = document.querySelector('#tab-about button[onclick*="triggerAppBackup"]');
    if (bkpBtn) bkpBtn.innerText = d.btnBackupAll || '💾 Backup ទិន្នន័យទាំងអស់';
    const rstBtn = document.querySelector('#tab-about button[onclick*="triggerAppRestore"]');
    if (rstBtn) rstBtn.innerText = d.btnRestoreAll || '📂 Restore បញ្ចូលទិន្នន័យវិញ';

    // Translate key modal headings & buttons
    const chkH2 = document.querySelector('#checkoutModal h2');
    if (chkH2) chkH2.innerHTML = d.checkoutModalTitle || '💵 ទូទាត់ប្រាក់ (Checkout)';
    const chkBtn = document.querySelector('#checkoutModal button[onclick*="processCheckoutPaid"]');
    if (chkBtn) chkBtn.innerText = d.btnConfirmCheckout || '✅ បញ្ជាក់ការទូទាត់';
    const shopH2 = document.querySelector('#shopNameModal h2');
    if (shopH2) shopH2.innerText = d.modalShopTitle || '✏️ ប្តូរឈ្មោះហាង និង Logo';
    const prodSaveBtn = document.querySelector('#productModal .modal-footer .btn-primary');
    if (prodSaveBtn) prodSaveBtn.innerText = d.btnSave || 'រក្សាទុក';
    const prodCancelBtn = document.querySelector('#productModal .modal-footer .btn-outline');
    if (prodCancelBtn) prodCancelBtn.innerText = d.btnCancel || 'បោះបង់';
    const custSaveBtn = document.querySelector('#customerModal .modal-footer .btn-primary');
    if (custSaveBtn) custSaveBtn.innerText = d.btnSave || 'រក្សាទុក';
    const custCancelBtn = document.querySelector('#customerModal .modal-footer .btn-outline');
    if (custCancelBtn) custCancelBtn.innerText = d.btnCancel || 'បោះបង់';
    const shopSaveBtn = document.querySelector('#shopNameModal .modal-footer .btn-primary');
    if (shopSaveBtn) shopSaveBtn.innerText = d.btnSave || 'រក្សាទុក';
    const shopCancelBtn = document.querySelector('#shopNameModal .modal-footer .btn-outline');
    if (shopCancelBtn) shopCancelBtn.innerText = d.btnCancel || 'បោះបង់';

    if (document.getElementById('globalLangSelect')) {
        document.getElementById('globalLangSelect').value = lang;
    }

    if (typeof window.renderCart === 'function') window.renderCart();
    if (typeof window.renderInventory === 'function') window.renderInventory();
    if (typeof window.renderDashboard === 'function') window.renderDashboard();
    if (typeof window.renderUsersList === 'function') window.renderUsersList();
    if (typeof window.renderCustomers === 'function') window.renderCustomers();
    if (typeof window.renderUnpaid === 'function') window.renderUnpaid();
    if (typeof window.renderExpenses === 'function') window.renderExpenses();
    if (typeof window.renderHistory === 'function') window.renderHistory();
    if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
    if (typeof window.displayLicenseInfo === 'function') window.displayLicenseInfo();
    if (typeof window.setSyncStatus === 'function') window.setSyncStatus('synced');
};

window.ksMsgOpenedAt = 0;

window.ksMsg = function(msg, title, isConfirm = false, onConfirm = null) {
    const box = document.getElementById('ksMsgBox');
    if (!box) {
        if (typeof window.showToast === 'function') window.showToast(msg);
        if (!isConfirm && typeof onConfirm === 'function') onConfirm();
        return;
    }

    const lang = localStorage.getItem('app_lang') || 'km';
    const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};

    let finalTitle = title || d.confirmNoticeTitle || 'ជូនដំណឹង';
    let finalMsg = msg;

    if (title === 'បញ្ជាក់ការលុប' || title === 'Confirm Action' || title === '确认操作') finalTitle = d.confirmDeleteTitle || 'បញ្ជាក់ការលុប';
    if (title === 'ជូនដំណឹង' || title === 'Notice' || title === '系统提示') finalTitle = d.confirmNoticeTitle || 'ជូនដំណឹង';
    if (title === 'ជោគជ័យ' || title === 'Success' || title === '成功') finalTitle = d.successTitle || 'ជោគជ័យ';
    if (title === 'គ្មានសិទ្ធិ' || title === 'Access Denied' || title === '权限不足') finalTitle = d.errNoPermission || 'គ្មានសិទ្ធិ';

    document.getElementById('ksMsgTitle').innerText = finalTitle;
    document.getElementById('ksMsgText').innerHTML = finalMsg;

    const actContainer = document.getElementById('ksMsgActions');
    actContainer.innerHTML = '';

    let primaryBtn = null;

    if (isConfirm) {
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-outline';
        cancelBtn.innerText = d.btnCancel || 'បោះបង់';
        cancelBtn.onclick = () => { box.style.display = 'none'; };
        actContainer.appendChild(cancelBtn);

        const okBtn = document.createElement('button');
        okBtn.type = 'button';
        okBtn.className = 'btn btn-success';
        okBtn.innerText = d.btnConfirmOk || 'យល់ព្រម';
        okBtn.onclick = () => {
            box.style.display = 'none';
            if (typeof onConfirm === 'function') onConfirm();
        };
        actContainer.appendChild(okBtn);
        primaryBtn = okBtn;
    } else {
        const okBtn = document.createElement('button');
        okBtn.type = 'button';
        okBtn.className = 'btn btn-primary';
        okBtn.innerText = d.btnConfirmOk || 'យល់ព្រម';
        okBtn.onclick = () => {
            box.style.display = 'none';
            if (typeof onConfirm === 'function') onConfirm();
        };
        actContainer.appendChild(okBtn);
        primaryBtn = okBtn;
    }

    window.ksMsgOpenedAt = Date.now();
    box.style.display = 'flex';

    setTimeout(() => {
        if (primaryBtn && box.style.display !== 'none') {
            primaryBtn.focus();
        }
    }, 60);
};

(function setupGlobalKsMsgKeyboardSupport() {
    window.addEventListener('keydown', function(e) {
        const box = document.getElementById('ksMsgBox');
        if (!box) return;
        const isVisible = box.style.display !== 'none' && window.getComputedStyle(box).display !== 'none';

        if (isVisible) {
            if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                if (Date.now() - (window.ksMsgOpenedAt || 0) < 120) return;

                const buttons = box.querySelectorAll('#ksMsgActions button');
                if (buttons.length > 0) {
                    buttons[buttons.length - 1].click();
                } else {
                    box.style.display = 'none';
                }
            } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                const buttons = box.querySelectorAll('#ksMsgActions button');
                if (buttons.length > 0) {
                    buttons[0].click();
                } else {
                    box.style.display = 'none';
                }
            }
            return;
        }

        const authScreen = document.getElementById('authScreen');
        if (authScreen && window.getComputedStyle(authScreen).display !== 'none') {
            if (e.key === 'Enter') {
                const activeEl = document.activeElement;
                if (activeEl && (activeEl.id === 'loginUsername' || activeEl.id === 'loginPassword')) {
                    e.preventDefault();
                    window.ksMsgOpenedAt = Date.now();
                    if (typeof window.handleLogin === 'function') window.handleLogin();
                } else if (activeEl && (activeEl.id === 'resetUsername' || activeEl.id === 'resetPin' || activeEl.id === 'newResetPassword')) {
                    e.preventDefault();
                    window.ksMsgOpenedAt = Date.now();
                    if (typeof window.handleResetPassword === 'function') window.handleResetPassword();
                }
            }
        }
    }, true);

    const attachObserver = () => {
        const box = document.getElementById('ksMsgBox');
        if (!box) return;
        const observer = new MutationObserver(() => {
            if (box.style.display !== 'none' && window.getComputedStyle(box).display !== 'none') {
                window.ksMsgOpenedAt = Date.now();
                setTimeout(() => {
                    const buttons = box.querySelectorAll('#ksMsgActions button');
                    if (buttons.length > 0) {
                        buttons[buttons.length - 1].focus();
                    }
                }, 60);
            }
        });
        observer.observe(box, { attributes: true, attributeFilter: ['style'] });
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', attachObserver);
    } else {
        attachObserver();
    }
})();

window.setSyncStatus = function(status, text) {
    let badge = document.getElementById('globalSyncBadge');
    if (!badge) {
        const header = document.getElementById('topHeaderBar') || document.querySelector('header');
        if (header) {
            badge = document.createElement('div');
            badge.id = 'globalSyncBadge';
            badge.style.cssText = 'display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; border-radius: 20px; font-size: 11px; font-weight: bold; margin-left: 10px; transition: all 0.3s ease; box-shadow: 0 2px 6px rgba(0,0,0,0.25); backdrop-filter: blur(6px);';
            header.appendChild(badge);
        }
    }
    if (!badge) return;

    const lang = localStorage.getItem('app_lang') || 'km';
    const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};

    if (status === 'syncing') {
        badge.style.background = 'rgba(15, 23, 42, 0.7)';
        badge.style.color = '#fde047';
        badge.style.border = '1px solid #eab308';
        badge.innerHTML = `🟡 ${d.syncing || 'កំពុង Sync...'}`;
    } else if (status === 'synced') {
        badge.style.background = 'rgba(15, 23, 42, 0.65)';
        badge.style.color = '#ffffff';
        badge.style.border = '1px solid rgba(255, 255, 255, 0.35)';
        badge.innerHTML = `🟢 ${text || d.syncedOk || 'ទិន្នន័យទាន់សម័យ'}`;
    } else if (status === 'error') {
        badge.style.background = 'rgba(220, 38, 38, 0.9)';
        badge.style.color = '#ffffff';
        badge.style.border = '1px solid #f87171';
        badge.innerHTML = `🔴 ${text || d.syncFail || 'Sync បរាជ័យ'}`;
    }
};

// ==========================================
// 6. MASTER REAL-TIME DATA SAVE & SYNC (Unified Sync to DB)
// ==========================================
// ⚡ Ultra-Low-Egress Sync Trigger (~60 bytes): Updates branch_store.updated_at after table writes
window.touchCloudSync = async function(renderAllCallback) {
    const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
    if (window.inventory) window.SKM.safeSetItem(window.getBranchKey('inv_pro'), JSON.stringify(window.inventory));
    if (window.invoices) window.SKM.safeSetItem(window.getBranchKey('invoices_pro'), JSON.stringify(window.SKM.slimInvoicesForLocal(window.invoices)));
    if (window.SKM && window.SKM.dailySummary) window.SKM.dailySummary.scheduleLiveRollup();
    if (window.expenses) window.SKM.safeSetItem(window.getBranchKey('expenses_pro'), JSON.stringify(window.expenses));
    if (window.customers) window.SKM.safeSetItem(window.getBranchKey('customers_pro'), JSON.stringify(window.customers));

    if (window.supabaseClient && navigator.onLine) {
        try {
            const nowIso = new Date().toISOString();
            localStorage.setItem(`ks2_${branchId}_last_update`, new Date(nowIso).getTime().toString());
            await window.supabaseClient
                .from('branch_store')
                .update({ updated_at: nowIso })
                .eq('branch_id', branchId);
        } catch(e) {
            console.warn("touchCloudSync warning:", e);
        }
    }
    if (typeof renderAllCallback === 'function') renderAllCallback();
};

window._isCloudSyncing = false;

window.manualCloudSync = async function(isAuto = false) {
    if (!window.supabaseClient || !navigator.onLine) {
        if (!isAuto) window.setSyncStatus('error', 'គ្មានអ៊ីនធឺណិត (Offline)');
        return;
    }
    // ផ្អាក Auto-Sync ពេលបិទ/លាក់ Tab ដើម្បីសន្សំ Supabase Egress
    if (isAuto && document.hidden) return;
    if (window._isCloudSyncing) return;
    window._isCloudSyncing = true;

    if (!isAuto) window.setSyncStatus('syncing');

    try {
        // Flush any locally queued offline/failed checkout orders BEFORE pulling from Cloud
        if (window.SKM && typeof window.SKM.flushPendingOrderQueue === 'function') {
            await window.SKM.flushPendingOrderQueue();
        }
        const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
        let hasChanges = false;
        let localLastUpdate = parseInt(localStorage.getItem(`ks2_${branchId}_last_update`)) || 0;

        // ⚡ Step 1 (Low-Egress Pre-check ~50 bytes): ឆែកតែ updated_at មុនទាញទិន្នន័យធំ
        if (isAuto && localLastUpdate > 0) {
            let { data: metaRow, error: metaErr } = await window.supabaseClient
                .from('branch_store')
                .select('updated_at')
                .eq('branch_id', branchId)
                .maybeSingle();

            if (!metaErr) {
                let cloudMetaTs = metaRow && metaRow.updated_at ? new Date(metaRow.updated_at).getTime() : 0;
                if (!cloudMetaTs || cloudMetaTs === localLastUpdate) {
                    return; // គ្មានការកែប្រែថ្មីទេ -> មិនបាច់ទាញអ្វីទៀតឡើយ!
                }
            }
        }

        // ⚡ Step 2: ទាញតែ Column ថ្មីដែលស្អាត (មិនទាញ data_json ធំៗបើមាន shop_info/sys_settings រួច)
        let { data: storeData } = await window.supabaseClient
            .from('branch_store')
            .select('shop_info, sys_settings, user_accounts, active_plugins, updated_at')
            .eq('branch_id', branchId)
            .maybeSingle();

        let dJson = {};
        if (storeData && !storeData.shop_info && !storeData.sys_settings) {
            let { data: legacyRow } = await window.supabaseClient
                .from('branch_store')
                .select('data_json')
                .eq('branch_id', branchId)
                .maybeSingle();
            if (legacyRow && legacyRow.data_json) dJson = legacyRow.data_json;
        }

        let cloudLastUpdate = storeData && storeData.updated_at ? new Date(storeData.updated_at).getTime() : 0;

        if (!isAuto || (cloudLastUpdate > 0 && cloudLastUpdate !== localLastUpdate) || localLastUpdate === 0) {
            if (storeData) {
                const sInfo = Object.assign({}, {
                    shopName: dJson.shopName,
                    shopLogo: dJson.shopLogo,
                    shopQR: dJson.shopQR,
                    shopPhone: dJson.shopPhone,
                    shopAddress: dJson.shopAddress,
                    shopTelegram: dJson.shopTelegram,
                    telegramBotToken: dJson.telegramBotToken,
                    telegramChatId: dJson.telegramChatId
                }, storeData.shop_info || {});

                window.shopName = sInfo.shopName || window.shopName || '';
                window.shopLogo = sInfo.shopLogo || window.shopLogo || '';
                window.shopQR = sInfo.shopQR || window.shopQR || '';
                window.shopPhone = sInfo.shopPhone || window.shopPhone || '';
                window.shopAddress = sInfo.shopAddress || window.shopAddress || '';
                window.shopTelegram = sInfo.shopTelegram || window.shopTelegram || '';
                
                const localPosTheme = typeof window.getLocalPosTheme === 'function' ? window.getLocalPosTheme() : {};
                const rawCloudSys = Object.assign({}, dJson.sysSettings || {}, storeData.sys_settings || {});
                if (rawCloudSys.syncBranchTheme === true) {
                    window.sysSettings = Object.assign({}, localPosTheme, rawCloudSys);
                    if (typeof window.saveLocalPosTheme === 'function') {
                        const patch = {};
                        LOCAL_POS_THEME_KEYS.forEach(k => { if (rawCloudSys[k] !== undefined) patch[k] = rawCloudSys[k]; });
                        if (Object.keys(patch).length > 0) window.saveLocalPosTheme(patch);
                    }
                    if (typeof window.applyPosLuxuryTheme === 'function') window.applyPosLuxuryTheme(rawCloudSys.posLuxuryTheme || 'default');
                } else {
                    const cloudSysClean = typeof window.stripLocalThemeForCloud === 'function'
                        ? window.stripLocalThemeForCloud(rawCloudSys)
                        : rawCloudSys;
                    window.sysSettings = Object.assign({}, cloudSysClean, localPosTheme);
                }
                if (storeData.active_plugins && (Array.isArray(storeData.active_plugins.pos) || Array.isArray(storeData.active_plugins.menu))) {
                    window.sysSettings.activePlugins = storeData.active_plugins;
                }
                if (window.sysSettings.activePlugins && typeof window.skmApplyActivePlugins === 'function') {
                    window.skmApplyActivePlugins(window.sysSettings.activePlugins);
                }
                if (storeData.user_accounts && Array.isArray(storeData.user_accounts) && storeData.user_accounts.length > 0) {
                    window.userAccounts = storeData.user_accounts;
                } else if (dJson.userAccounts && Array.isArray(dJson.userAccounts)) {
                    window.userAccounts = dJson.userAccounts;
                }

                // Sync កូដបន្ថែម POS Custom JS ពី Cloud មកកាន់ម៉ាស៊ីន
                const cloudPosScripts = window.sysSettings.customPosScripts || dJson.customPosScripts;
                if (Array.isArray(cloudPosScripts)) {
                    window.customPosScripts = window.normalizeCustomScriptsList(cloudPosScripts);
                    window.sysSettings.customPosScripts = window.customPosScripts;
                    localStorage.setItem(`ks2_${branchId}_pos_scripts`, JSON.stringify(window.customPosScripts));
                    if (typeof window.injectPosScripts === 'function') window.injectPosScripts();
                }

                window.telegramBotToken = sInfo.telegramBotToken || window.sysSettings.telegramBotToken || window.telegramBotToken || '';
                window.telegramChatId = sInfo.telegramChatId || window.sysSettings.telegramChatId || window.telegramChatId || '';
                
                localStorage.setItem(`ks2_${branchId}_sys_settings`, JSON.stringify(window.sysSettings));
                localStorage.setItem(`ks2_${branchId}_auth_users_pro`, JSON.stringify(window.userAccounts || []));
                localStorage.setItem(window.getBranchKey('shop_name'), window.shopName);
                localStorage.setItem(window.getBranchKey('shop_logo'), window.shopLogo);
                localStorage.setItem(window.getBranchKey('shop_qr'), window.shopQR);
                localStorage.setItem(window.getBranchKey('shop_phone'), window.shopPhone);
                localStorage.setItem(window.getBranchKey('shop_address'), window.shopAddress);
                localStorage.setItem(window.getBranchKey('shop_telegram'), window.shopTelegram);
                localStorage.setItem(window.getBranchKey('telegram_bot_token'), window.telegramBotToken);
                localStorage.setItem(window.getBranchKey('telegram_chat_id'), window.telegramChatId);

                const dispName = document.getElementById('displayShopName');
                if(dispName) dispName.innerHTML = `${window.shopName || 'SKM INTEGRATE'} <i id="editShopIcon" style="font-size:var(--fs-12); color:var(--text-muted); font-style: normal;">✏️</i>`; 
                if(typeof window.applySidebarLogoSettings === 'function') window.applySidebarLogoSettings();
                if(typeof window.loadTableSettingsForPOS === 'function') window.loadTableSettingsForPOS();
                // POS Theme is strictly local per device (not overwritten by Cloud Sync)
                if(window.SKM && typeof window.SKM.loadActiveProPlugins === 'function') window.SKM.loadActiveProPlugins();
                if(typeof window.loadSettingsToUI === 'function') window.loadSettingsToUI();
                if(typeof window.applyPermissions === 'function') window.applyPermissions();
                if(typeof window.updateCategories === 'function') window.updateCategories();
                if(typeof window.renderUsersList === 'function') window.renderUsersList();
                
                hasChanges = true;
            }

            // 1. Fetch Customers (គាំទ្រការលុបសល់ ០ ជួរលើ Cloud)
            let { data: custData, error: custErr } = await window.supabaseClient.from('pos_customers').select('*').eq('branch_id', branchId);
            if (!custErr && Array.isArray(custData)) {
                let deletedCust = JSON.parse(localStorage.getItem('deleted_customers_tracker')) || [];
                let mappedCust = custData.map(c => ({ id: c.id, name: c.name, phone: c.phone, points: parseInt(c.points) || 0 }));
                window.customers = mappedCust.filter(c => !deletedCust.includes(String(c.id)));
                window.SKM.safeSetItem(window.getBranchKey('customers_pro'), JSON.stringify(window.customers));
                hasChanges = true;
            }

            // 2. Fetch Expenses (គាំទ្រការលុបសល់ ០ ជួរលើ Cloud)
            let { data: expData, error: expErr } = await window.supabaseClient.from('pos_expenses').select('*').eq('branch_id', branchId);
            if (!expErr && Array.isArray(expData)) {
                let deletedExp = JSON.parse(localStorage.getItem('deleted_expenses_tracker')) || [];
                let mappedExp = expData.map(e => ({ id: e.id, category: e.category, amount: e.amount, note: e.note, timestamp: e.timestamp, date: e.date }));
                window.expenses = mappedExp.filter(e => !deletedExp.includes(String(e.id)));
                window.SKM.safeSetItem(window.getBranchKey('expenses_pro'), JSON.stringify(window.expenses));
                hasChanges = true;
            }

            // 3. Fetch Logs (គាំទ្រការសម្អាតសល់ ០ ជួរលើ Cloud)
            let { data: logData, error: logErr } = await window.supabaseClient.from('pos_history_logs').select('*').eq('branch_id', branchId).order('id', { ascending: false }).limit(isAuto ? 100 : 500);
            if (!logErr && Array.isArray(logData)) {
                window.historyLog = logData.map(l => ({ id: l.id, type: l.type, itemName: l.item_name, qty: l.qty, note: l.note, date: l.date }));
                localStorage.setItem(`ks2_${branchId}_hist_pro`, JSON.stringify(window.historyLog));
                hasChanges = true;
            }
            
            // 4. Fetch Products (គាំទ្រការលុបសល់ ០ ជួរលើ Cloud)
            let { data: productsData, error: prodErr } = await window.supabaseClient.from('pos_products').select('*').eq('branch_id', branchId);
            if (!prodErr && Array.isArray(productsData)) {
                let deletedProd = JSON.parse(localStorage.getItem('deleted_products_tracker')) || [];
                const localInvPrev = Array.isArray(window.inventory) ? window.inventory : [];
                const localById = Object.create(null);
                localInvPrev.forEach(lp => { if (lp && lp.id) localById[String(lp.id)] = lp; });
                let formattedProducts = productsData.map(p => {
                    const prev = localById[String(p.id)];
                    const hasCloudVars = Object.prototype.hasOwnProperty.call(p, 'variants');
                    const hasCloudBundle = Object.prototype.hasOwnProperty.call(p, 'bundle');
                    return {
                        id: p.id, 
                        customId: p.custom_id || p.id, 
                        name: p.name, 
                        category: p.category, 
                        cost: p.cost, 
                        price: p.price, 
                        riel: p.riel, 
                        qty: p.qty, 
                        unit: p.unit, 
                        condition: p.condition, 
                        expiry: p.expiry, 
                        image: p.image, 
                        desc: p.description || p.desc || '',
                        description: p.description || p.desc || '',
                        variants: hasCloudVars ? (Array.isArray(p.variants) ? p.variants : []) : (Array.isArray(prev?.variants) ? prev.variants : []),
                        bundle: hasCloudBundle ? ((p.bundle && typeof p.bundle === 'object') ? p.bundle : null) : (prev?.bundle || null)
                    };
                });
                window.inventory = formattedProducts.filter(p => !deletedProd.includes(String(p.id)));
                window.SKM.safeSetItem(window.getBranchKey('inv_pro'), JSON.stringify(window.inventory));
                hasChanges = true;
            }

            // 5. Fetch Orders (គាំទ្រការលុបសល់ ០ ជួរលើ Cloud ដោយគ្មានទិន្នន័យខ្មោច)
            const orderFetchLimit = isAuto ? 250 : 1000;
            let { data: ordersData, error: ordersErr } = await window.supabaseClient.from('pos_orders').select('*').eq('branch_id', branchId).order('timestamp', { ascending: false }).limit(orderFetchLimit);
            if (!ordersErr && Array.isArray(ordersData)) {
                window.SKM._liveOrdersTruncated = ordersData.length >= orderFetchLimit;
                let deletedInv = JSON.parse(localStorage.getItem('deleted_invoices_tracker')) || [];
                let formattedOrders = ordersData.map(o => ({
                    id: o.id, invoiceNo: o.id, customerName: o.customer_name, customerPhone: o.customer_phone, totalAmount: o.total_amount, total: o.total_amount, paidUsd: o.paid_amount, paidAmount: o.paid_amount, status: o.status, seller: o.seller, items: o.order_data, note: o.note, timestamp: o.timestamp, date: new Date(o.timestamp).toLocaleString('km-KH')
                }));
                
                let cloudIds = formattedOrders.map(o => String(o.id).trim().toLowerCase());
                let nowTime = Date.now();
                
                if (!window.invoices) window.invoices = [];
                
                window.invoices = window.invoices.filter(localInv => {
                    let localId = String(localInv.id || localInv.invoiceNo).trim().toLowerCase();
                    let isVeryNew = isAuto && (nowTime - (localInv.timestamp || 0)) < 15000; 
                    return cloudIds.includes(localId) || isVeryNew;
                });
                
                formattedOrders.forEach(cInv => {
                    let tempId = String(cInv.id).trim().toLowerCase();
                    if (!deletedInv.includes(tempId)) {
                        let localInv = window.invoices.find(lInv => String(lInv.id || lInv.invoiceNo).trim().toLowerCase() === tempId);
                        if (!localInv) {
                            window.invoices.push(cInv);
                        } else {
                            Object.assign(localInv, cInv);
                        }
                    }
                });

                window.invoices = window.invoices.filter(i => !deletedInv.includes(String(i.id || i.invoiceNo).trim().toLowerCase()));
                window.invoices.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
                window.SKM.safeSetItem(window.getBranchKey('invoices_pro'), JSON.stringify(window.SKM.slimInvoicesForLocal(window.invoices)));
                hasChanges = true;
            }

            // 6. Fetch Universal Daily Summary Rollups (3M / 6M / 1Y / 3Y+ history for ALL branches!)
            if (window.SKM && window.SKM.dailySummary) {
                await window.SKM.dailySummary.fetchAllFromCloud();
                await window.SKM.dailySummary.syncCompleteLiveDays(false);
            }
            
            localStorage.setItem(`ks2_${branchId}_last_update`, cloudLastUpdate.toString());
        }

        if (!isAuto) {
            const now = new Date();
            window.setSyncStatus('synced', `Synced: ${now.toLocaleTimeString()}`);
            if (typeof window.showToast === 'function') window.showToast("✅ ទាញយកទិន្នន័យពី Cloud ជោគជ័យ!");
        }

        if (hasChanges || !isAuto) {
            if (typeof window.renderInventory === 'function') window.renderInventory();
            if (typeof window.renderUnpaid === 'function') window.renderUnpaid();
            if (typeof window.renderDashboard === 'function') window.renderDashboard();
            if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
            if (typeof window.renderHistory === 'function') window.renderHistory();
            if (typeof window.renderCustomers === 'function') window.renderCustomers();
            if (typeof window.renderExpenses === 'function') window.renderExpenses();
        }

    } catch(e) {
        console.error("Manual Sync Error:", e);
        if (!isAuto) window.setSyncStatus('error', 'Sync បរាជ័យ');
    } finally {
        window._isCloudSyncing = false;
    }
};

window.saveData = async function(userAccountsRef, renderAllCallback) {
    if (userAccountsRef) {
        window.userAccounts = userAccountsRef;
        localStorage.setItem(window.getBranchKey('auth_users_pro'), JSON.stringify(userAccountsRef));
    }
    
    if (window.inventory) window.SKM.safeSetItem(window.getBranchKey('inv_pro'), JSON.stringify(window.inventory));
    if (window.invoices) window.SKM.safeSetItem(window.getBranchKey('invoices_pro'), JSON.stringify(window.SKM.slimInvoicesForLocal(window.invoices)));
    if (window.SKM && window.SKM.dailySummary) window.SKM.dailySummary.scheduleLiveRollup();
    if (window.expenses) window.SKM.safeSetItem(window.getBranchKey('expenses_pro'), JSON.stringify(window.expenses));
    if (window.customers) window.SKM.safeSetItem(window.getBranchKey('customers_pro'), JSON.stringify(window.customers));

    if (!window.sysSettings) window.sysSettings = {};
    if (window.customPosScripts && Array.isArray(window.customPosScripts)) {
        window.customPosScripts = window.normalizeCustomScriptsList(window.customPosScripts);
        window.sysSettings.customPosScripts = window.customPosScripts;
    }

    try {
        if(window.supabaseClient && navigator.onLine) {
            const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
            
            const shopInfoPayload = {
                shopName: window.shopName || '',
                shopLogo: window.shopLogo || '',
                shopQR: window.shopQR || '',
                shopPhone: window.shopPhone || '',
                shopAddress: window.shopAddress || '',
                shopTelegram: window.shopTelegram || '',
                telegramBotToken: window.telegramBotToken || window.sysSettings?.telegramBotToken || '',
                telegramChatId: window.telegramChatId || window.sysSettings?.telegramChatId || '',
                bakongName: window.sysSettings?.bakongName || '',
                bakongId: window.sysSettings?.bakongId || ''
            };

            // មិន Sync POS Theme (posLuxuryTheme/customBrandTheme/seasonal) ទៅ Cloud ឡើយ
            const sysSettingsPayload = typeof window.stripLocalThemeForCloud === 'function'
                ? window.stripLocalThemeForCloud(window.sysSettings || {})
                : (window.sysSettings || {});
            const userAccountsPayload = userAccountsRef || window.userAccounts || [];
            
            const hasValidActivePlugins = window.sysSettings && window.sysSettings.activePlugins &&
                (Array.isArray(window.sysSettings.activePlugins.pos) || Array.isArray(window.sysSettings.activePlugins.menu));

            const nowIso = new Date().toISOString();
            localStorage.setItem(`ks2_${branchId}_last_update`, new Date(nowIso).getTime().toString());

            // ⚡ Low-Egress: រក្សាទុកតែ Column ស្អាតៗ (មិនចម្លង Base64 Logo/QR/sysSettings ស្ទួនចូល data_json ទេ)
            const branchStoreUpsert = { 
                branch_id: branchId, 
                shop_info: shopInfoPayload,
                sys_settings: sysSettingsPayload,
                user_accounts: userAccountsPayload,
                updated_at: nowIso
            };
            if (hasValidActivePlugins) {
                branchStoreUpsert.active_plugins = window.sysSettings.activePlugins;
            }
            await window.supabaseClient.from('branch_store').upsert(branchStoreUpsert, { onConflict: 'branch_id' });
        }
    } catch(e) { console.warn("Cloud Sync config saving failed:", e); }

    localStorage.setItem(window.getBranchKey('sys_settings'), JSON.stringify(window.sysSettings || {}));
    if (window.customPosScripts) {
        localStorage.setItem(window.getBranchKey('pos_scripts'), JSON.stringify(window.customPosScripts));
    }
    
    localStorage.setItem(window.getBranchKey('shop_name'), window.shopName || '');
    localStorage.setItem(window.getBranchKey('shop_logo'), window.shopLogo || '');
    localStorage.setItem(window.getBranchKey('shop_qr'), window.shopQR || '');
    localStorage.setItem(window.getBranchKey('shop_phone'), window.shopPhone || '');
    localStorage.setItem(window.getBranchKey('shop_address'), window.shopAddress || '');
    localStorage.setItem(window.getBranchKey('shop_telegram'), window.shopTelegram || '');
    localStorage.setItem(window.getBranchKey('telegram_bot_token'), window.telegramBotToken || '');
    localStorage.setItem(window.getBranchKey('telegram_chat_id'), window.telegramChatId || '');
 
    if(typeof renderAllCallback === 'function') renderAllCallback();
};

window.loadDataFromSupabase = async function(userAccountsRef) {
    if (!window.supabaseClient || !navigator.onLine) return;

    try {
        const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
        
        let { data, error } = await window.supabaseClient
            .from('branch_store')
            .select('shop_info, sys_settings, user_accounts, active_plugins, updated_at')
            .eq('branch_id', branchId)
            .maybeSingle();

        if (error) {
            console.error("Error loading branch data:", error);
            return;
        }

        if (data) {
            let dJson = {};
            if (!data.shop_info && !data.sys_settings) {
                let { data: leg } = await window.supabaseClient.from('branch_store').select('data_json').eq('branch_id', branchId).maybeSingle();
                if (leg && leg.data_json) dJson = leg.data_json;
            }
            const sInfo = Object.assign({}, {
                shopName: dJson.shopName,
                shopLogo: dJson.shopLogo,
                shopQR: dJson.shopQR,
                shopPhone: dJson.shopPhone,
                shopAddress: dJson.shopAddress,
                shopTelegram: dJson.shopTelegram,
                telegramBotToken: dJson.telegramBotToken,
                telegramChatId: dJson.telegramChatId
            }, data.shop_info || {});

            window.shopName = sInfo.shopName || window.shopName || '';
            window.shopLogo = sInfo.shopLogo || window.shopLogo || '';
            window.shopQR = sInfo.shopQR || window.shopQR || '';
            window.shopPhone = sInfo.shopPhone || window.shopPhone || '';
            window.shopAddress = sInfo.shopAddress || window.shopAddress || '';
            window.shopTelegram = sInfo.shopTelegram || window.shopTelegram || '';

            const localPosTheme = typeof window.getLocalPosTheme === 'function' ? window.getLocalPosTheme() : {};
            const rawCloudSys = Object.assign({}, dJson.sysSettings || {}, data.sys_settings || {});
            if (rawCloudSys.syncBranchTheme === true) {
                window.sysSettings = Object.assign({}, localPosTheme, rawCloudSys);
                if (typeof window.saveLocalPosTheme === 'function') {
                    const patch = {};
                    LOCAL_POS_THEME_KEYS.forEach(k => { if (rawCloudSys[k] !== undefined) patch[k] = rawCloudSys[k]; });
                    if (Object.keys(patch).length > 0) window.saveLocalPosTheme(patch);
                }
                if (typeof window.applyPosLuxuryTheme === 'function') window.applyPosLuxuryTheme(rawCloudSys.posLuxuryTheme || 'default');
            } else {
                const cloudSysClean = typeof window.stripLocalThemeForCloud === 'function'
                    ? window.stripLocalThemeForCloud(rawCloudSys)
                    : rawCloudSys;
                window.sysSettings = Object.assign({}, cloudSysClean, localPosTheme);
            }
            if (data.user_accounts && Array.isArray(data.user_accounts) && data.user_accounts.length > 0) {
                window.userAccounts = data.user_accounts;
            } else if (dJson.userAccounts && Array.isArray(dJson.userAccounts)) {
                window.userAccounts = dJson.userAccounts;
            }
            const resolvedPlugins = (data.active_plugins && (Array.isArray(data.active_plugins.pos) || Array.isArray(data.active_plugins.menu)))
                ? data.active_plugins
                : (window.sysSettings.activePlugins && (Array.isArray(window.sysSettings.activePlugins.pos) || Array.isArray(window.sysSettings.activePlugins.menu))
                    ? window.sysSettings.activePlugins
                    : null);
            if (resolvedPlugins) {
                window.activePlugins = resolvedPlugins;
                window.sysSettings.activePlugins = resolvedPlugins;
                if (typeof window.skmApplyActivePlugins === 'function') window.skmApplyActivePlugins(resolvedPlugins);
            }

            const cloudPosScripts = window.sysSettings.customPosScripts || dJson.customPosScripts;
            if (Array.isArray(cloudPosScripts)) {
                window.customPosScripts = window.normalizeCustomScriptsList(cloudPosScripts);
                window.sysSettings.customPosScripts = window.customPosScripts;
                localStorage.setItem(`ks2_${branchId}_pos_scripts`, JSON.stringify(window.customPosScripts));
                if (typeof window.injectPosScripts === 'function') window.injectPosScripts();
            }

            window.telegramBotToken = sInfo.telegramBotToken || window.sysSettings.telegramBotToken || '';
            window.telegramChatId = sInfo.telegramChatId || window.sysSettings.telegramChatId || '';

            localStorage.setItem(`ks2_${branchId}_sys_settings`, JSON.stringify(window.sysSettings));
            localStorage.setItem(`ks2_${branchId}_auth_users_pro`, JSON.stringify(window.userAccounts || []));
            localStorage.setItem(window.getBranchKey('shop_name'), window.shopName);
            localStorage.setItem(window.getBranchKey('shop_logo'), window.shopLogo);
            localStorage.setItem(window.getBranchKey('shop_qr'), window.shopQR);
            localStorage.setItem(window.getBranchKey('shop_phone'), window.shopPhone);
            localStorage.setItem(window.getBranchKey('shop_address'), window.shopAddress);
            localStorage.setItem(window.getBranchKey('shop_telegram'), window.shopTelegram);
            localStorage.setItem(window.getBranchKey('telegram_bot_token'), window.telegramBotToken);
            localStorage.setItem(window.getBranchKey('telegram_chat_id'), window.telegramChatId);

            // POS Theme stays local per device
            if (typeof window.applySidebarLogoSettings === 'function') window.applySidebarLogoSettings();
            if (typeof window.loadTableSettingsForPOS === 'function') window.loadTableSettingsForPOS();

            if (window.SKM && typeof window.SKM.loadActiveProPlugins === "function") window.SKM.loadActiveProPlugins();
            console.log("✅ Successfully loaded and mapped normalized data from Supabase!");
        }
    } catch (err) {
        console.error("Fetch exception:", err);
    }
};

// ==========================================
// 13. GLOBAL UI & APP FLOW METHODS
// ==========================================
window.switchTab = function(tabId, title, elem) {
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active')); 
    if(elem) elem.classList.add('active'); 

    localStorage.setItem('skm_last_active_tab', tabId);

    const lang = localStorage.getItem('app_lang') || 'km';
    const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};
    const titleMap = {
        dashboard: d.pageDash || '📊 ផ្ទាំងព័ត៌មានទូទៅ (Dashboard)',
        inventory: d.pageInv || '📦 គ្រប់គ្រងស្តុក (Inventory)',
        pos: d.pagePos || '🛒 ប្រព័ន្ធលក់ (Point of Sale)',
        customers: d.pageCust || '👥 គ្រប់គ្រងអតិថិជន (Customers)',
        unpaid: d.pageUnpaid || '📝 វិក្កយបត្រ & ទូទាត់ (Invoices)',
        expenses: d.pageExp || '📉 ការចំណាយ (Expenses)',
        history: d.pageHist || '📜 ប្រវត្តិប្រតិបត្តិការ (Activity Logs)',
        settings: d.pageSet || '⚙️ ការកំណត់ប្រព័ន្ធ (Settings)',
        about: d.pageAbout || 'ℹ️ អំពីប្រព័ន្ធ (About & Version)'
    };
    if(document.getElementById('pageTitle')) document.getElementById('pageTitle').innerText = titleMap[tabId] || title;
    
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active')); 
    if(document.getElementById('tab-' + tabId)) document.getElementById('tab-' + tabId).classList.add('active');
    
    const header = document.getElementById('topHeaderBar');
    if(header) header.classList.remove('hidden-header');

    if(window.innerWidth <= 768) { 
        if(document.getElementById('appSidebar')) document.getElementById('appSidebar').classList.remove('active-mobile'); 
        const overlay = document.querySelector('.sidebar-overlay');
        if(overlay) overlay.classList.remove('active'); 
    } 
    
    if (tabId === 'dashboard' && typeof window.renderDashboard === 'function') window.renderDashboard();
    if (tabId === 'inventory' && typeof window.renderInventory === 'function') window.renderInventory();
    if (tabId === 'pos' && typeof window.renderPOSProducts === 'function') {
        if (typeof window.loadTableSettingsForPOS === 'function') window.loadTableSettingsForPOS();
        window.renderPOSProducts();
    }
    if (tabId === 'customers' && typeof window.renderCustomers === 'function') window.renderCustomers();
    if (tabId === 'unpaid' && typeof window.renderUnpaid === 'function') window.renderUnpaid();
    if (tabId === 'expenses' && typeof window.renderExpenses === 'function') window.renderExpenses();
    if (tabId === 'history' && typeof window.renderHistory === 'function') window.renderHistory();
    if (tabId === 'about' && typeof window.displayLicenseInfo === 'function') window.displayLicenseInfo();
};

window.applyPermissions = function() {
    try {
        if (window.activeUser && window.activeUser.role) {
            window.currentRole = String(window.activeUser.role).toLowerCase().trim();
        } else {
            const rawSession = localStorage.getItem(window.getBranchKey('active_user_obj')) 
                            || localStorage.getItem(window.getBranchKey('auth_session_user')) 
                            || localStorage.getItem('auth_session_user');
            if (rawSession) {
                const sess = JSON.parse(rawSession);
                if (sess && sess.role) {
                    window.currentRole = String(sess.role).toLowerCase().trim();
                }
            }
        }
    } catch(e) {}

    if (!window.currentRole) window.currentRole = 'admin';

    const isAdmin = (window.currentRole === 'admin');
    const isManager = (window.currentRole === 'manager');
    const isSales = (window.currentRole === 'sales');
    const isWarehouse = (window.currentRole === 'warehouse');
    const isGuest = (window.currentRole === 'guest'); 

    let sDash = !isGuest && true;
    let sInv = !isGuest && (isAdmin || isManager || isWarehouse);
    let sPOS = !isGuest && (isAdmin || isManager || isSales);
    let sCust = !isGuest && (isAdmin || isManager || (isSales && (window.sysSettings?.cust !== false)));
    let sUnpaid = !isGuest && (isAdmin || isManager || (isSales && (window.sysSettings?.unpaid !== false)));
    let sExp = !isGuest && (isAdmin || isManager);
    let sHist = !isGuest && (isAdmin || isManager);
    let sSet = !isGuest && isAdmin;
    let sAbout = !isGuest && isAdmin;

    const setFlex = (id, show) => {
        const el = document.getElementById(id);
        if (el) el.style.setProperty('display', show ? 'flex' : 'none', 'important');
    };
    const setBlock = (id, show) => {
        const el = document.getElementById(id);
        if (el) el.style.setProperty('display', show ? 'block' : 'none', 'important');
    };

    setFlex('nav-dashboard', sDash);
    setFlex('nav-inventory', sInv);
    setFlex('nav-pos', sPOS);
    setFlex('nav-customers', sCust);
    setFlex('nav-unpaid', sUnpaid);
    setFlex('nav-expenses', sExp);
    setFlex('nav-history', sHist);
    setFlex('nav-settings', sSet);
    setFlex('nav-about', sAbout);

    setFlex('grid-btn-pos', sPOS);
    setFlex('grid-btn-inv', sInv);
    setFlex('grid-btn-unpaid', sUnpaid);
    setFlex('grid-btn-exp', sExp);
    setFlex('grid-btn-cust', sCust);
    setFlex('grid-btn-hist', sHist);

    const editIcon = document.getElementById('editShopIcon');
    if (editIcon) editIcon.style.display = isAdmin ? 'inline' : 'none';

    const showCost = (window.sysSettings?.cost !== false) && (isAdmin || isManager);
    setBlock('costPriceContainer', showCost);
    document.querySelectorAll('.p-cost').forEach(el => el.style.display = showCost ? 'inline' : 'none');

    setBlock('btnAddNewProduct', isAdmin || isManager);
    setFlex('inventoryExcelAction', isAdmin || isManager);
    setBlock('adminUserManagementBlock', isAdmin);
    setFlex('btnDashRecalcCogs', isAdmin || isManager);
    setBlock('branchThemeSyncBox', isAdmin);

    setFlex('posDiscountContainer', window.sysSettings?.discount !== false);
    if (document.getElementById('posTaxContainer')) {
        const showTax = window.sysSettings?.tax === true;
        document.getElementById('posTaxContainer').style.display = showTax ? 'flex' : 'none';
        if (document.getElementById('cartTaxRateDisplay')) {
            document.getElementById('cartTaxRateDisplay').innerText = window.sysSettings?.taxRate || 0;
        }
    }

    setFlex('posSellerRowContainer', window.sysSettings?.showSeller !== false);
    setBlock('posCustomerInputContainer', window.sysSettings?.cust !== false);
    setBlock('btnCheckoutUnpaid', window.sysSettings?.unpaid !== false);
    setBlock('btnCheckoutPreorder', window.sysSettings?.preorder === true);
    setBlock('pExpiryContainer', window.sysSettings?.expiry !== false);
    if (typeof window.syncHideIdentityVisibility === 'function') window.syncHideIdentityVisibility();

    if (isAdmin || isManager) {
        if (typeof window.renderUsersList === 'function') window.renderUsersList();
        if (typeof window.renderUnpaid === 'function') window.renderUnpaid();
        if (typeof window.renderExpenses === 'function') window.renderExpenses();
    }
};

window.renderUsersList = function() {
    if (!window.activeUser || (window.activeUser.role !== 'admin' && window.activeUser.role !== 'manager')) return; 
    const tbody = document.getElementById('userListTableBody');
    if (!tbody) return;
    const lang = localStorage.getItem('app_lang') || 'km';
    const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};

    tbody.innerHTML = (window.userAccounts || []).map(u => { 
        if (!u) return '';
        let badge = u.role === 'admin' ? '<span class="badge badge-admin">👑 Admin</span>' : 
                    (u.role === 'manager' ? '<span class="badge" style="background:rgba(139,92,246,0.15); color:#8b5cf6; border:1px solid rgba(139,92,246,0.3);">💼 Manager</span>' :
                    (u.role === 'sales' ? '<span class="badge badge-sales">🛒 Sales</span>' : '<span class="badge badge-warehouse">📦 Warehouse</span>')); 
                    
        let deleteBtn = `<button class="btn-danger" style="border:none; padding:4px 8px; border-radius:4px; cursor:pointer;" onclick="window.deleteUserAccount('${u.id}')">${d.btnDelete || '🗑️ លុប'}</button>`; 
        let editBtn = `<button class="btn-outline" style="border:none; padding:4px 8px; border-radius:4px; cursor:pointer; color:var(--warning);" onclick="window.editUserAccount('${u.id}')">${d.btnEdit || '✏️ កែប្រែ'}</button>`; 
        if (u.username === 'admin') deleteBtn = `<span style="color:var(--text-muted); font-size:var(--fs-11);">${d.cantDeleteAdmin || 'មិនអាចលុប'}</span>`; 
        return `<tr><td data-sort="${u.fullName||''}"><span style="font-weight:bold;">${u.fullName||'-'}</span></td><td data-sort="${u.username}"><span style="color:var(--primary);">${u.username}</span></td><td data-sort="${u.role}">${badge}</td><td data-sort="${u.pin||''}"><span style="background:rgba(128,128,128,0.1); padding:2px 5px; border-radius:4px; font-family:monospace; letter-spacing:2px;">${u.pin||'0000'}</span></td><td style="text-align: center;"><div style="display: inline-flex; gap: 5px; justify-content: center;">${editBtn}${deleteBtn}</div></td></tr>`; 
    }).join('');
    if (typeof window.filterTable === 'function') window.filterTable('mainUserTable');
};

window.loadSettingsToUI = function() { 
    if(!window.sysSettings) return;
    const savedRate = parseFloat(window.sysSettings.exchangeRate || localStorage.getItem(window.getBranchKey('exchange_rate')) || 4000) || 4000;
    const rateEl = document.getElementById('globalExchangeRate');
    if (rateEl) rateEl.value = savedRate;
    window.cartRate = savedRate;
    if(document.getElementById('setSyncBranchTheme')) document.getElementById('setSyncBranchTheme').checked = Boolean(window.sysSettings.syncBranchTheme === true);
    if(document.getElementById('setCust')) document.getElementById('setCust').checked = window.sysSettings.cust; 
    if(document.getElementById('setUnpaid')) document.getElementById('setUnpaid').checked = window.sysSettings.unpaid; 
    if(document.getElementById('setLogs')) document.getElementById('setLogs').checked = window.sysSettings.logs; 
    if(document.getElementById('setCost')) document.getElementById('setCost').checked = window.sysSettings.cost; 
    if(document.getElementById('setDiscount')) document.getElementById('setDiscount').checked = window.sysSettings.discount; 
    if(document.getElementById('setShowSeller')) document.getElementById('setShowSeller').checked = window.sysSettings.showSeller !== false; 
    if(document.getElementById('setTax')) document.getElementById('setTax').checked = window.sysSettings.tax; 
    if(document.getElementById('setTaxRate')) document.getElementById('setTaxRate').value = window.sysSettings.taxRate ? window.sysSettings.taxRate : 10; 
    
    if(document.getElementById('setEnableSound')) document.getElementById('setEnableSound').checked = window.sysSettings.enableSound !== false; 
    if(document.getElementById('setReceiptFooter')) document.getElementById('setReceiptFooter').value = window.sysSettings.receiptFooter || 'សូមអរគុណ! សូមអញ្ជើញមកម្តងទៀត។';
    
    if(document.getElementById('setCondition')) document.getElementById('setCondition').checked = window.sysSettings.condition || false;
    if(document.getElementById('conditionListContainer')) document.getElementById('conditionListContainer').style.display = window.sysSettings.condition ? 'block' : 'none';
    if(document.getElementById('setConditionList')) document.getElementById('setConditionList').value = window.sysSettings.conditionList || 'MISB, Loose, New, Used';
    if(document.getElementById('setPreorder')) document.getElementById('setPreorder').checked = window.sysSettings.preorder || false;
    if(document.getElementById('setDeliveryFee')) document.getElementById('setDeliveryFee').value = window.sysSettings.deliveryFee !== undefined ? window.sysSettings.deliveryFee : 1.5;

    if(document.getElementById('setExpiry')) document.getElementById('setExpiry').checked = window.sysSettings.expiry !== false;

    if(document.getElementById('setStorePin')) {
        document.getElementById('setStorePin').value = window.sysSettings.storePin || '1234';
    }
    
    if(document.getElementById('setTickerText')) {
        document.getElementById('setTickerText').value = window.sysSettings.tickerNews || window.sysSettings.tickerText || '';
    }
    
    const receiptSel = document.getElementById('setReceiptSize');
    if (receiptSel) {
        receiptSel.querySelectorAll('option[data-custom-preset="true"]').forEach(o => o.remove());
        if (Array.isArray(window.sysSettings.customPrinterPresets)) {
            window.sysSettings.customPrinterPresets.forEach(p => {
                if (p && p.id && p.name) {
                    const opt = document.createElement('option');
                    opt.value = p.id;
                    opt.setAttribute('data-custom-preset', 'true');
                    opt.textContent = `🖨️ ${p.name} (${p.paperMm}mm)`;
                    receiptSel.appendChild(opt);
                }
            });
        }
        if (window.sysSettings.receiptSize === 'custom' && ![...receiptSel.options].some(o => o.value === 'custom')) {
            const cOpt = document.createElement('option');
            cOpt.value = 'custom';
            cOpt.setAttribute('data-custom-preset', 'true');
            cOpt.textContent = '⚙️ ខ្នាតសេរេផ្ទាល់ខ្លួន (Custom)';
            receiptSel.appendChild(cOpt);
        }
        receiptSel.value = window.sysSettings.receiptSize || '80mm';
    }
};

window.saveSysSettings = async function() { 
    const lang = localStorage.getItem('app_lang') || 'km';
    const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};

    if(window.currentRole !== 'admin') {
        if(typeof window.ksMsg==='function') return window.ksMsg(d.errNoPermission || 'គ្មានសិទ្ធិ', d.errNoPermission || 'គ្មានសិទ្ធិ'); 
        else if(typeof window.showToast==='function') return window.showToast(d.errNoPermission || 'គ្មានសិទ្ធិ', true);
        return;
    }
    
    if (!window.sysSettings) window.sysSettings = {};
    let currentSavedPin = window.sysSettings.storePin || '1234';
    let pinInputEl = document.getElementById('setStorePin');
    let newStorePin = pinInputEl ? pinInputEl.value.trim() : currentSavedPin;
    if (!newStorePin || newStorePin === '') {
        newStorePin = currentSavedPin; 
    }

    const adminAccount = window.userAccounts ? window.userAccounts.find(x => x.username === 'admin') : null;
    if (adminAccount && String(adminAccount.pin).trim() === newStorePin && newStorePin !== '1234') {
        if(typeof window.ksMsg==='function') return window.ksMsg("❌ លេខកូដហាង (Store PIN) មិនអាចដូចលេខ PIN របស់ Admin បានទេ! សូមជ្រើសរើសលេខផ្សេង។", "បម្រាមសុវត្ថិភាព");
        else if(typeof window.showToast==='function') return window.showToast("❌ លេខកូដហាង (Store PIN) មិនអាចដូចលេខ PIN របស់ Admin បានទេ!", true);
        return;
    }

    window.sysSettings.storePin = newStorePin;
    
    try {
        localStorage.setItem(window.getBranchKey('store_pin'), newStorePin);
        localStorage.setItem('store_pin', newStorePin);
    } catch(e){}

    if(document.getElementById('setTickerText')) {
        const tickerVal = document.getElementById('setTickerText').value.trim();
        window.sysSettings.tickerNews = tickerVal;
        window.sysSettings.tickerText = tickerVal;
        if (tickerVal) window.sysSettings.toggleTicker = true;
    }

    if(document.getElementById('setCust')) window.sysSettings.cust = document.getElementById('setCust').checked; 
    if(document.getElementById('setUnpaid')) window.sysSettings.unpaid = document.getElementById('setUnpaid').checked; 
    if(document.getElementById('setLogs')) window.sysSettings.logs = document.getElementById('setLogs').checked; 
    if(document.getElementById('setCost')) window.sysSettings.cost = document.getElementById('setCost').checked; 
    if(document.getElementById('setDiscount')) window.sysSettings.discount = document.getElementById('setDiscount').checked; 
    if(document.getElementById('setShowSeller')) window.sysSettings.showSeller = document.getElementById('setShowSeller').checked; 
    if(document.getElementById('setTax')) window.sysSettings.tax = document.getElementById('setTax').checked; 
    if(document.getElementById('setTaxRate')) window.sysSettings.taxRate = parseFloat(document.getElementById('setTaxRate').value) || 0; 
    
    if(document.getElementById('setEnableSound')) window.sysSettings.enableSound = document.getElementById('setEnableSound').checked;
    if(document.getElementById('setReceiptFooter')) window.sysSettings.receiptFooter = document.getElementById('setReceiptFooter').value.trim();
    
    if(document.getElementById('setReceiptSize')) {
        const selSize = document.getElementById('setReceiptSize').value || '80mm';
        window.sysSettings.receiptSize = selSize;
        const defaultPresets = {
            '80mm': { mode: '80mm', paperMm: 80, bodyMm: 76, padMm: 4, downloadWidthPx: 380, downloadScale: 2, fontPx: 12, titlePx: 16, logoPx: 100, qrPx: 170 },
            '58mm': { mode: '58mm', paperMm: 57, bodyMm: 54, padMm: 2, downloadWidthPx: 260, downloadScale: 2, fontPx: 10, titlePx: 13, logoPx: 65, qrPx: 125 },
            'A4':   { mode: 'A4', paperMm: 210, bodyMm: 190, padMm: 10, downloadWidthPx: 780, downloadScale: 2, fontPx: 16, titlePx: 26, logoPx: 88, qrPx: 108 }
        };
        if (defaultPresets[selSize]) {
            window.sysSettings.customReceiptConfig = defaultPresets[selSize];
        } else if (selSize.startsWith('preset_') && Array.isArray(window.sysSettings.customPrinterPresets)) {
            const foundPreset = window.sysSettings.customPrinterPresets.find(p => p && p.id === selSize);
            if (foundPreset) window.sysSettings.customReceiptConfig = { ...foundPreset, mode: selSize };
        }
    }

    if(document.getElementById('setCondition')) window.sysSettings.condition = document.getElementById('setCondition').checked;
    if(document.getElementById('setConditionList')) window.sysSettings.conditionList = document.getElementById('setConditionList').value || 'MISB, Loose, New, Used';
    if(document.getElementById('setPreorder')) window.sysSettings.preorder = document.getElementById('setPreorder').checked;
    if(document.getElementById('setDeliveryFee')) window.sysSettings.deliveryFee = parseFloat(document.getElementById('setDeliveryFee').value) || 0;

    if(document.getElementById('setExpiry')) window.sysSettings.expiry = document.getElementById('setExpiry').checked;

    if(document.getElementById('conditionListContainer')) document.getElementById('conditionListContainer').style.display = window.sysSettings.condition ? 'block' : 'none';
    
    if(typeof window.updateCategories === 'function') window.updateCategories(); 
    if(typeof window.applyPermissions === 'function') window.applyPermissions(); 
    if(typeof window.renderDashboard === 'function') window.renderDashboard();
    if(typeof window.saveData === 'function') await window.saveData(window.userAccounts); 
    if(typeof window.ksMsg==='function') window.ksMsg(d.msgShopSaved || "ការកំណត់ និងសេចក្តីជូនដំណឹងត្រូវបានរក្សាទុក!", d.successTitle || "ជោគជ័យ"); 
};

window.toggleDesktopSidebar = function() { 
    const sidebar = document.getElementById('appSidebar'); 
    if(!sidebar) return;
    if(window.innerWidth > 768) { 
        sidebar.classList.toggle('collapsed'); 
    } else { 
        sidebar.classList.toggle('active-mobile'); 
        const overlay = document.querySelector('.sidebar-overlay');
        if(overlay) overlay.classList.toggle('active'); 
    } 
};

// ==========================================
// 14. DATABASE LICENSE SYSTEM & DISPLAY (v12.48 Bulletproof — Anti-MultiRow & Offline/Slow-Net Safe)
// ==========================================
window._skmFetchBranchLicenses = async function(branchId, licenseKey = null) {
    const cleanBranch = String(branchId || window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    const runQuery = async (useIlike) => {
        let q = window.supabaseClient
            .from('branch_licenses')
            .select('*');
        q = useIlike ? q.ilike('branch_id', cleanBranch) : q.eq('branch_id', cleanBranch);
        if (licenseKey) q = q.eq('license_key', String(licenseKey).trim());
        else q = q.eq('is_active', true);
        return await q.order('expires_at', { ascending: false }).limit(10);
    };

    // ប្រើ limit(10) + order('expires_at', desc) ជំនួស .maybeSingle() ដើម្បីកុំឱ្យ Error បើមាន License លើសពី ១ ជួរ
    let { data, error } = await runQuery(false);
    if (!error && (!Array.isArray(data) || data.length === 0)) {
        const fb = await runQuery(true);
        if (!fb.error && Array.isArray(fb.data) && fb.data.length > 0) {
            data = fb.data;
        }
    }
    return { rows: Array.isArray(data) ? data : [], error };
};

window._skmPickBestLicense = function(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const activeRows = rows.filter(r => r && r.is_active !== false);
    const pool = activeRows.length > 0 ? activeRows : rows.filter(Boolean);
    pool.sort((a, b) => (new Date(b.expires_at || 0).getTime() || 0) - (new Date(a.expires_at || 0).getTime() || 0));
    return pool[0] || null;
};

window._skmCacheLicenseLocally = function(lic) {
    if (!lic) return;
    try {
        if (lic.license_key) localStorage.setItem(window.getBranchKey('license_key'), lic.license_key);
        if (lic.expires_at) localStorage.setItem(window.getBranchKey('license_expiry'), lic.expires_at);
        localStorage.setItem(window.getBranchKey('license_data'), JSON.stringify(lic));
    } catch (_) {}
};

window._skmCanUseCachedLicense = function() {
    try {
        const savedKey = localStorage.getItem(window.getBranchKey('license_key'));
        if (!savedKey) return false;
        const savedExp = localStorage.getItem(window.getBranchKey('license_expiry'));
        if (savedExp) {
            const expMs = new Date(savedExp).getTime();
            if (!isNaN(expMs) && expMs <= Date.now()) return false;
        }
        const rawData = localStorage.getItem(window.getBranchKey('license_data'));
        if (rawData) {
            try {
                const parsed = JSON.parse(rawData);
                if (parsed && parsed.expires_at) window.activeLicenseData = parsed;
            } catch (_) {}
        }
        return true;
    } catch (_) {
        return false;
    }
};

window.checkLicense = async function() { 
    const lockScreen = document.getElementById('licenseLockScreen'); 
    const sidebar = document.getElementById('appSidebar');
    const branchId = String(window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();

    const unlockUI = () => {
        if (lockScreen) lockScreen.style.display = 'none';
        if (sidebar) sidebar.style.pointerEvents = 'auto';
    };
    const lockUI = () => {
        if (lockScreen) lockScreen.style.display = 'flex';
        if (sidebar) sidebar.style.pointerEvents = 'none';
    };

    // Offline ឬមិនទាន់មាន Supabase Client -> ប្រើ Cache ក្នុងម៉ាស៊ីនបើមាន
    if (!navigator.onLine || !window.supabaseClient) {
        if (window._skmCanUseCachedLicense()) {
            unlockUI();
            return true;
        }
        lockUI();
        return false;
    }

    try { 
        let res = await window._skmFetchBranchLicenses(branchId);

        // បើបណ្តាញយឺត/Error លើកទី១ -> សាកម្តងទៀត ១ ដង (១.២ វិនាទី) មុនសម្រេចចិត្ត
        if (res.error) {
            await new Promise(r => setTimeout(r, 1200));
            res = await window._skmFetchBranchLicenses(branchId);
        }

        // បើនៅតែ Error បណ្តាញ/Server -> អនុញ្ញាតឱ្យប្រើតាម Cache ក្នុងម៉ាស៊ីនសិន កុំចាក់សោររំខានភ្ញៀវ
        if (res.error) {
            console.warn('License network check failed, falling back to local cache:', res.error);
            if (window._skmCanUseCachedLicense()) {
                unlockUI();
                return true;
            }
            lockUI();
            if (typeof window.showToast === 'function') {
                window.showToast('⚠️ បណ្តាញអ៊ីនធឺណិតយឺត មិនអាចផ្ទៀងផ្ទាត់ License បានទេ — សូមចុច "ផ្ទៀងផ្ទាត់ម្តងទៀត"!', true);
            }
            return false;
        }

        const data = window._skmPickBestLicense(res.rows);
        if (!data) { 
            lockUI();
            return false; 
        } 

        const expiry = new Date(data.expires_at).getTime();
        if (isNaN(expiry) || expiry <= Date.now()) { 
            try { localStorage.setItem(window.getBranchKey('license_expiry'), data.expires_at || ''); } catch (_) {}
            lockUI();
            if(typeof window.ksMsg==='function') window.ksMsg('❌ សិទ្ធិប្រើប្រាស់ប្រព័ន្ធ (License) របស់សាខានេះបានផុតកំណត់ហើយ!', 'ផុតកំណត់'); 
            return false; 
        } 

        window._skmCacheLicenseLocally(data);
        unlockUI();
        window.activeLicenseData = data; 
        return true;

    } catch (e) { 
        if (window._skmCanUseCachedLicense()) {
            unlockUI();
            return true;
        }
        lockUI();
        return false; 
    } 
};

window.retryCheckLicense = async function() {
    const ok = await window.checkLicense();
    if (ok) {
        if (typeof window.showToast === 'function') window.showToast('✅ ផ្ទៀងផ្ទាត់សិទ្ធិប្រើប្រាស់ជោគជ័យ!');
        if (typeof window.manualCloudSync === 'function') await window.manualCloudSync(true);
        if (typeof window.loadSettingsToUI === 'function') window.loadSettingsToUI();
        if (typeof window.applyPermissions === 'function') window.applyPermissions();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
    } else if (typeof window.showToast === 'function') {
        window.showToast('⚠️ នៅមិនទាន់ឃើញ License សកម្មសម្រាប់សាខានេះទេ!', true);
    }
};

window.verifyAndSaveLicense = async function() { 
    const inputEl = document.getElementById('licenseInputBox') || document.querySelector('#licenseLockScreen input');
    const inputKey = inputEl ? inputEl.value.trim() : '';
    const lockScreen = document.getElementById('licenseLockScreen'); 
    const sidebar = document.getElementById('appSidebar'); 
    const btnUnlock = document.querySelector('#licenseLockScreen button.btn-primary') || document.querySelector('#licenseLockScreen button');

    if(!inputKey) {
        if(typeof window.ksMsg==='function') return window.ksMsg('សូមបញ្ចូលលេខកូដ (License Key)!'); 
        else if(typeof window.showToast==='function') return window.showToast('សូមបញ្ចូលលេខកូដ (License Key)!', true);
        return;
    }

    if (btnUnlock) {
        btnUnlock.innerText = '⏳ កំពុងផ្ទៀងផ្ទាត់...';
        btnUnlock.disabled = true;
    }

    try { 
        const { rows, error } = await window._skmFetchBranchLicenses(window.SHOP_BRANCH_ID, inputKey);
        const data = window._skmPickBestLicense(rows);

        if (error || !data) { 
            if (btnUnlock) { btnUnlock.innerText = '🔓 បើកដំណើរការ'; btnUnlock.disabled = false; }
            if(typeof window.ksMsg==='function') return window.ksMsg('❌ លេខកូដ License មិនត្រឹមត្រូវ ឬមិនទាន់ត្រូវបានបើកសិទ្ធិ!', 'បរាជ័យ'); 
            return;
        }

        if (data.is_active === false) {
            if (btnUnlock) { btnUnlock.innerText = '🔓 បើកដំណើរការ'; btnUnlock.disabled = false; }
            if(typeof window.ksMsg==='function') return window.ksMsg('❌ លេខកូដ License នេះត្រូវបានបិទ!', 'បរាជ័យ');
            return;
        }

        const expiry = new Date(data.expires_at).getTime();
        if (isNaN(expiry) || expiry <= Date.now()) { 
            if (btnUnlock) { btnUnlock.innerText = '🔓 បើកដំណើរការ'; btnUnlock.disabled = false; }
            if(typeof window.ksMsg==='function') return window.ksMsg('❌ លេខកូដ License នេះបានផុតកំណត់ហើយ!', 'បរាជ័យ'); 
            return;
        }

        window._skmCacheLicenseLocally(data);
        window.activeLicenseData = data; 

        if (lockScreen) lockScreen.style.display = 'none'; 
        if (sidebar) sidebar.style.pointerEvents = 'auto'; 
        if (btnUnlock) { btnUnlock.innerText = '🔓 បើកដំណើរការ'; btnUnlock.disabled = false; }

        if(typeof window.manualCloudSync==='function') await window.manualCloudSync(true);
        if(typeof window.loadSettingsToUI==='function') window.loadSettingsToUI(); 
        if(typeof window.applyPermissions==='function') window.applyPermissions(); 
        if(typeof window.updateCategories==='function') window.updateCategories();
        if(typeof window.renderDashboard==='function') window.renderDashboard(); 

        if(typeof window.showToast==='function') window.showToast("✅ សិទ្ធិប្រើប្រាស់ត្រូវបានបើកដំណើរការជោគជ័យ!");

    } catch(e) { 
        if (btnUnlock) { btnUnlock.innerText = '🔓 បើកដំណើរការ'; btnUnlock.disabled = false; }
        if(typeof window.ksMsg==='function') window.ksMsg('❌ មិនអាចភ្ជាប់ទៅកាន់ Server ដើម្បីផ្ទៀងផ្ទាត់ License បានទេ!', 'បរាជ័យ'); 
    } 
};

window.verifyAndSaveLicenseFromAbout = async function() { 
    const inputEl = document.getElementById('aboutLicenseInput') || document.querySelector('#tab-about input');
    const inputKey = inputEl ? inputEl.value.trim() : ''; 
    if(!inputKey) {
        if(typeof window.ksMsg==='function') return window.ksMsg('សូមបញ្ចូលលេខកូដ (License Key)!'); 
        return;
    }

    try { 
        const { rows, error } = await window._skmFetchBranchLicenses(window.SHOP_BRANCH_ID, inputKey);
        const data = window._skmPickBestLicense(rows);

        if (error || !data || data.is_active === false) { 
            if(typeof window.ksMsg==='function') return window.ksMsg('❌ លេខកូដ License មិនត្រឹមត្រូវ ឬមិនទាន់ត្រូវបានបើកសិទ្ធិ!', 'បរាជ័យ'); 
            return;
        }

        const expiry = new Date(data.expires_at).getTime();
        if (isNaN(expiry) || expiry <= Date.now()) { 
            if(typeof window.ksMsg==='function') return window.ksMsg('❌ លេខកូដ License នេះបានផុតកំណត់ហើយ!', 'បរាជ័យ'); 
            return;
        }

        window._skmCacheLicenseLocally(data);
        window.activeLicenseData = data;
        if (inputEl) inputEl.value = '';
        const lang = localStorage.getItem('app_lang') || 'km';
        const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};
        if(typeof window.ksMsg==='function') {
            window.ksMsg('✅ សិទ្ធិប្រើប្រាស់ត្រូវបានធ្វើបច្ចុប្បន្នភាពជោគជ័យ!', d.successTitle || 'ជោគជ័យ', false, () => { 
                location.reload(); 
            }); 
        } else {
            location.reload();
        }

    } catch(e) { 
        if(typeof window.ksMsg==='function') window.ksMsg('❌ មិនអាចភ្ជាប់ទៅកាន់ Server ដើម្បីផ្ទៀងផ្ទាត់ License បានទេ!', 'បរាជ័យ'); 
    } 
};

window.displayLicenseInfo = async function() { 
    const aboutTab = document.getElementById('tab-about');
    if (!aboutTab) return;

    const lang = localStorage.getItem('app_lang') || 'km';
    const labels = {
        km: { branch: '🏢 សាខា (Branch)៖', active: '✅ កំពុងដំណើរការ', expired: '❌ ផុតកំណត់ហើយ', days: 'ថ្ងៃ', expire: '⏳ ផុតកំណត់នៅថ្ងៃ៖' },
        en: { branch: '🏢 Branch:', active: '✅ Active', expired: '❌ Expired', days: 'days left', expire: '⏳ Expires on:' },
        zh: { branch: '🏢 分店 (Branch):', active: '✅ 正常运行', expired: '❌ 已过期', days: '天后到期', expire: '⏳ 到期时间：' }
    };
    const t = labels[lang] || labels.km;

    let targetCard = Array.from(aboutTab.querySelectorAll('div')).find(el => el.innerText && (el.innerText.includes('License Status') || el.innerText.includes('ព័ត៌មានសិទ្ធិប្រើប្រាស់') || el.innerText.includes('授权信息')));
    if (!targetCard) targetCard = aboutTab.querySelector('.card') || aboutTab;

    let infoBox = document.getElementById('customLicenseStatusBox');
    if (!infoBox) {
        infoBox = document.createElement('div');
        infoBox.id = 'customLicenseStatusBox';
        targetCard.prepend(infoBox);
    }

    try {
        let license = window.activeLicenseData;
        if ((!license || !license.expires_at) && window.supabaseClient && navigator.onLine) {
            const { rows } = await window._skmFetchBranchLicenses(window.SHOP_BRANCH_ID);
            const best = window._skmPickBestLicense(rows);
            if (best) {
                license = best;
                window.activeLicenseData = best;
                window._skmCacheLicenseLocally(best);
            }
        }
        if (!license || !license.expires_at) {
            try {
                const raw = localStorage.getItem(window.getBranchKey('license_data'));
                if (raw) license = JSON.parse(raw);
            } catch (_) {}
        }

        if (license && license.expires_at) {
            const expiry = new Date(license.expires_at).getTime(); 
            const expireDate = new Date(expiry); 
            const diffDays = Math.ceil((expiry - Date.now()) / (1000 * 60 * 60 * 24)); 
            const isValid = diffDays > 0;
            let statusBadge = isValid
                ? `<span style="display: inline-flex; align-items: center; gap: 4px; color: #059669; font-weight: bold; background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.3); padding: 4px 12px; border-radius: 20px; font-size: 13px;">${t.active} (${diffDays} ${t.days})</span>`
                : `<span style="display: inline-flex; align-items: center; gap: 4px; color: #dc2626; font-weight: bold; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); padding: 4px 12px; border-radius: 20px; font-size: 13px;">${t.expired}</span>`; 

            infoBox.innerHTML = `
                <div style="background: rgba(0,0,0,0.15); border: 1px solid var(--border); padding: 18px; border-radius: 12px; margin-bottom: 20px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); color: var(--text-main);">
                    <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1px dashed var(--border); padding-bottom: 12px; margin-bottom: 14px; flex-wrap: wrap; gap: 10px;">
                        <div style="font-size: 15px; font-weight: bold; color: var(--text-main);">
                            ${t.branch} <span style="color: #38bdf8; font-weight: 900; background: rgba(56, 189, 248, 0.1); border: 1px solid rgba(56, 189, 248, 0.3); padding: 3px 8px; border-radius: 6px;">${license.branch_id || window.SHOP_BRANCH_ID}</span>
                        </div>
                        <div>${statusBadge}</div>
                    </div>
                    
                    <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
                        <div style="font-size: 14px; font-weight: bold; color: var(--text-muted);">
                            ${t.expire}
                        </div>
                        <div style="font-size: 14px; font-weight: 800; color: #b45309; background: #fef3c7; border: 1px solid #fde68a; padding: 6px 14px; border-radius: 8px; box-shadow: 0 2px 5px rgba(245, 158, 11, 0.1);">
                            📅 ${expireDate.toLocaleDateString(lang === 'km' ? 'km-KH' : (lang === 'zh' ? 'zh-CN' : 'en-US'), { year: 'numeric', month: 'long', day: 'numeric' })} ${expireDate.toLocaleTimeString()}
                        </div>
                    </div>
                </div>`;
            return;
        }
    } catch(e) {}
};

// ==========================================
// 15. SHOP SETTINGS & ASSETS
// ==========================================
window.openShopNameModal = function() { 
    const lang = localStorage.getItem('app_lang') || 'km';
    const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};
    if(window.currentRole !== 'admin') {
        if(typeof window.ksMsg==='function') return window.ksMsg(d.errAdminOnlyLogo || 'មានតែ Admin ប៉ុណ្ណោះដែលអាចប្តូរឈ្មោះបាន!', d.errNoPermission || 'គ្មានសិទ្ធិ'); 
        return;
    }
    document.getElementById('newShopNameInput').value = window.shopName || ''; 
    document.getElementById('newShopPhoneInput').value = window.shopPhone || ''; 
    document.getElementById('newShopAddressInput').value = window.shopAddress || ''; 
    document.getElementById('newShopTelegramInput').value = window.shopTelegram || ''; 
    document.getElementById('newBotTokenInput').value = window.telegramBotToken || window.sysSettings?.telegramBotToken || ''; 
    document.getElementById('newChatIdInput').value = window.telegramChatId || window.sysSettings?.telegramChatId || ''; 
    
    const preview = document.getElementById('shopLogoPreview'); 
    if(window.shopLogo) { preview.src = window.shopLogo; preview.style.display = 'block'; } else preview.style.display = 'none'; 
    
    const qrPreview = document.getElementById('shopQRPreview'); 
    if(window.shopQR) { qrPreview.src = window.shopQR; qrPreview.style.display = 'block'; } else qrPreview.style.display = 'none'; 
    
    if(document.getElementById('newBakongIdInput') && window.sysSettings) {
        document.getElementById('newBakongIdInput').value = window.sysSettings.bakongId || '';
        document.getElementById('newBakongNameInput').value = window.sysSettings.bakongName || '';
    }
    
    if(typeof window.changeAppLanguage==='function') window.changeAppLanguage(lang);
    document.getElementById('shopNameModal').style.display = 'flex'; 
};

window.closeShopNameModal = function() { 
    document.getElementById('shopNameModal').style.display = 'none'; 
};

window.skmUploadCanvasToCloud = async function(canvas, folder = 'branding', prefix = 'img', quality = 0.76) {
    const blobObj = await new Promise((resolve) => {
        canvas.toBlob((b) => {
            if (b && b.type === 'image/webp') return resolve({ blob: b, mime: 'image/webp', ext: 'webp' });
            canvas.toBlob((jb) => resolve({ blob: jb, mime: 'image/jpeg', ext: 'jpg' }), 'image/jpeg', quality);
        }, 'image/webp', quality);
    });
    const kb = blobObj.blob ? Math.max(1, Math.round(blobObj.blob.size / 1024)) : 10;
    let cloudErr = '';
    if (window.supabaseClient && navigator.onLine && blobObj.blob) {
        try {
            const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
            const path = `${folder}/${branchId}_${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${blobObj.ext}`;
            const { error } = await window.supabaseClient.storage
                .from('shop_assets')
                .upload(path, blobObj.blob, { contentType: blobObj.mime, cacheControl: '31536000', upsert: true });
            if (!error) {
                const { data } = window.supabaseClient.storage.from('shop_assets').getPublicUrl(path);
                if (data && data.publicUrl) return { url: data.publicUrl, cloud: true, kb, error: '' };
            } else {
                cloudErr = error.message || String(error);
                console.warn('[SKM Storage Upload Error]', cloudErr);
            }
        } catch (err) {
            cloudErr = err?.message || String(err);
            console.warn('[SKM Storage Upload Exception]', cloudErr);
        }
    }
    let dataUrl = '';
    try {
        const w = canvas.toDataURL('image/webp', Math.min(0.68, quality));
        dataUrl = (w && w.startsWith('data:image/webp')) ? w : canvas.toDataURL('image/jpeg', Math.min(0.68, quality));
    } catch (e) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    return { url: dataUrl, cloud: false, kb: Math.max(1, Math.round((dataUrl.length * 0.75) / 1024)), error: cloudErr };
};

window.skmUploadDataUrlToCloud = async function(dataUrl, folder = 'branding', prefix = 'migrated', maxPx = 360) {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/') || dataUrl.startsWith('data:image/svg+xml')) {
        return { url: dataUrl, cloud: false, skipped: true };
    }
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = async () => {
            const canvas = document.createElement('canvas');
            let w = img.width || maxPx, h = img.height || maxPx;
            if (w > h) { if (w > maxPx) { h = Math.round(h * (maxPx / w)); w = maxPx; } }
            else { if (h > maxPx) { w = Math.round(w * (maxPx / h)); h = maxPx; } }
            canvas.width = Math.max(1, w);
            canvas.height = Math.max(1, h);
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const res = await window.skmUploadCanvasToCloud(canvas, folder, prefix, 0.72);
            resolve(res);
        };
        img.onerror = () => resolve({ url: dataUrl, cloud: false, error: 'Image decode failed' });
        img.src = dataUrl;
    });
};

window.handleShopLogo = function(e) { 
    const file = e.target.files[0]; if(!file) return; 
    if (typeof window.showToast === 'function') window.showToast('⏳ កំពុងបង្ហាប់ និងផ្ទុកឡូហ្គោចូល Cloud...');
    const reader = new FileReader(); 
    reader.onload = (ev) => { 
        const img = new Image(); 
        img.onload = async () => { 
            const canvas = document.createElement('canvas'); const max = 300; let w = img.width, h = img.height; 
            if(w>h) { if(w>max) { h = Math.round(h * (max/w)); w = max; } } else { if(h>max) { w = Math.round(w * (max/h)); h = max; } } 
            canvas.width = w; canvas.height = h; 
            const ctx = canvas.getContext('2d'); 
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h); 
            const prevLogo = window.shopLogo || '';
            const res = await window.skmUploadCanvasToCloud(canvas, 'branding', 'logo', 0.8);
            globalThis.shopLogo = res.url; 
            const prevEl = document.getElementById('shopLogoPreview');
            if (prevEl) { prevEl.src = res.url; prevEl.style.display = 'block'; }
            if (res.cloud && prevLogo && prevLogo !== res.url && typeof window.skmDeleteOldCloudImage === 'function') {
                window.skmDeleteOldCloudImage(prevLogo);
            }
            if (typeof window.showToast === 'function') {
                window.showToast(
                    res.cloud ? `☁️ ឡូហ្គោ Upload ចូល Cloud ជោគជ័យ! (${res.kb} KB • URL ខ្លី)` : `⚠️ រក្សាទុកជា Base64 (${res.kb} KB) — ${res.error || 'សូមបើក Bucket shop_assets លើ Supabase'}`,
                    !res.cloud
                );
            }
        }; 
        img.src = ev.target.result; 
    }; 
    reader.readAsDataURL(file); 
    e.target.value = '';
};

window.handleShopQR = function(e) { 
    const file = e.target.files[0]; if(!file) return; 
    if (typeof window.showToast === 'function') window.showToast('⏳ កំពុងបង្ហាប់ និងផ្ទុករូប QR ចូល Cloud...');
    const reader = new FileReader(); 
    reader.onload = (ev) => { 
        const img = new Image(); 
        img.onload = async () => { 
            const canvas = document.createElement('canvas'); const max = 420; let w = img.width, h = img.height; 
            if(w>h) { if(w>max) { h = Math.round(h * (max/w)); w = max; } } else { if(h>max) { w = Math.round(w * (max/h)); h = max; } } 
            canvas.width = w; canvas.height = h; 
            const ctx = canvas.getContext('2d'); 
            ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); 
            ctx.drawImage(img, 0, 0, w, h); 
            const prevQr = window.shopQR || '';
            const res = await window.skmUploadCanvasToCloud(canvas, 'branding', 'qr', 0.82);
            globalThis.shopQR = res.url; 
            const prevEl = document.getElementById('shopQRPreview');
            if (prevEl) { prevEl.src = res.url; prevEl.style.display = 'block'; }
            if (res.cloud && prevQr && prevQr !== res.url && typeof window.skmDeleteOldCloudImage === 'function') {
                window.skmDeleteOldCloudImage(prevQr);
            }
            if (typeof window.showToast === 'function') {
                window.showToast(
                    res.cloud ? `☁️ QR Code Upload ចូល Cloud ជោគជ័យ! (${res.kb} KB • URL ខ្លី)` : `⚠️ រក្សាទុកជា Base64 (${res.kb} KB) — ${res.error || 'សូមបើក Bucket shop_assets លើ Supabase'}`,
                    !res.cloud
                );
            }
        }; 
        img.src = ev.target.result; 
    }; 
    reader.readAsDataURL(file); 
    e.target.value = '';
};

window.migrateAllBase64ImagesToCloud = async function() {
    if (!window.supabaseClient || !navigator.onLine) {
        return typeof window.showToast === 'function' && window.showToast('⚠️ ត្រូវការអ៊ីនធឺណិតដើម្បីបម្លែងរូបទៅ Cloud!', true);
    }
    const isB64 = (s) => typeof s === 'string' && s.startsWith('data:image/') && !s.startsWith('data:image/svg+xml');
    const br = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
    let converted = 0, failed = 0, savedBytes = 0;
    let lastErr = '';

    if (typeof window.showToast === 'function') window.showToast('⏳ កំពុងបម្លែងរូបភាព Base64 ទាំងអស់ទៅ Cloud URL ខ្លី...');

    // 1. Shop Logo & Shop QR & Menu QR
    let shopChanged = false;
    if (isB64(window.shopLogo)) {
        const beforeLen = window.shopLogo.length;
        const r = await window.skmUploadDataUrlToCloud(window.shopLogo, 'branding', 'logo', 300);
        if (r.cloud) {
            window.shopLogo = r.url;
            globalThis.shopLogo = r.url;
            localStorage.setItem(window.getBranchKey('shop_logo'), r.url);
            savedBytes += Math.max(0, beforeLen - r.url.length);
            converted++; shopChanged = true;
        } else { failed++; lastErr = r.error || lastErr; }
    }
    if (isB64(window.shopQR)) {
        const beforeLen = window.shopQR.length;
        const r = await window.skmUploadDataUrlToCloud(window.shopQR, 'branding', 'qr', 420);
        if (r.cloud) {
            window.shopQR = r.url;
            globalThis.shopQR = r.url;
            localStorage.setItem(window.getBranchKey('shop_qr'), r.url);
            savedBytes += Math.max(0, beforeLen - r.url.length);
            converted++; shopChanged = true;
        } else { failed++; lastErr = r.error || lastErr; }
    }
    if (window.sysSettings && isB64(window.sysSettings.menuQR)) {
        const beforeLen = window.sysSettings.menuQR.length;
        const r = await window.skmUploadDataUrlToCloud(window.sysSettings.menuQR, 'branding', 'menuqr', 420);
        if (r.cloud) {
            window.sysSettings.menuQR = r.url;
            savedBytes += Math.max(0, beforeLen - r.url.length);
            converted++; shopChanged = true;
        } else { failed++; lastErr = r.error || lastErr; }
    }

    // 2. All Inventory Product Images
    const invArr = Array.isArray(window.inventory) ? window.inventory : [];
    const updatedProds = [];
    for (const p of invArr) {
        if (!p || !isB64(p.image)) continue;
        const beforeLen = p.image.length;
        const r = await window.skmUploadDataUrlToCloud(p.image, 'products', 'p', 360);
        if (r.cloud) {
            p.image = r.url;
            savedBytes += Math.max(0, beforeLen - r.url.length);
            updatedProds.push(p);
            converted++;
        } else {
            failed++;
            lastErr = r.error || lastErr;
            if (failed >= 3 && converted === 0) break; // Stop early if bucket/policy isn't enabled
        }
    }

    if (updatedProds.length > 0) {
        localStorage.setItem(window.getBranchKey('inv_pro'), JSON.stringify(invArr));
        const nowIso = new Date().toISOString();
        for (const p of updatedProds) {
            try {
                await window.supabaseClient.from('pos_products')
                    .update({ image: p.image, updated_at: nowIso })
                    .eq('id', String(p.id)).eq('branch_id', br);
            } catch (_) {}
        }
    }
    if (shopChanged || updatedProds.length > 0) {
        if (typeof window.applySidebarLogoSettings === 'function') window.applySidebarLogoSettings();
        if (typeof window.saveData === 'function') await window.saveData(window.userAccounts);
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
    }

    const savedKb = Math.round(savedBytes / 1024);
    if (converted === 0 && failed === 0) {
        if (typeof window.ksMsg === 'function') window.ksMsg('✅ រូបភាពទាំងអស់របស់សាខានេះជា Cloud URL ខ្លីរួចហើយ (គ្មានរូប Base64 សល់ក្នុង Database ទេ)!', 'ស្អាតរួចរាល់');
    } else if (converted > 0) {
        if (typeof window.ksMsg === 'function') window.ksMsg(`☁️ បម្លែងរូបភាព <b>${converted} សន្លឹក</b> ទៅ Cloud URL ជោគជ័យ! (សន្សំទំហំ Database បាន ~${savedKb.toLocaleString()} KB)${failed > 0 ? `<br><small style="color:var(--warning);">បរាជ័យ ${failed} សន្លឹក</small>` : ''}`, 'ជោគជ័យ');
    } else {
        if (typeof window.ksMsg === 'function') window.ksMsg(`❌ មិនអាច Upload ទៅ Bucket <b>shop_assets</b> បានទេ!<br><small>${lastErr || 'សូមពិនិត្យ SQL Policy របស់ shop_assets លើ Supabase'}</small>`, 'បរាជ័យ');
    }
};

window.saveShopName = async function() { 
    const lang = localStorage.getItem('app_lang') || 'km';
    const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};

    const newName = document.getElementById('newShopNameInput').value.trim(); 
    const newPhone = document.getElementById('newShopPhoneInput').value.trim(); 
    const newAddress = document.getElementById('newShopAddressInput').value.trim(); 
    const newTelegram = document.getElementById('newShopTelegramInput').value.trim(); 
    const newBotToken = document.getElementById('newBotTokenInput').value.trim(); 
    const newChatId = document.getElementById('newChatIdInput').value.trim(); 
    
    let bakongId = '';
    let bakongName = '';
    if (document.getElementById('newBakongIdInput')) {
        bakongId = document.getElementById('newBakongIdInput').value.trim();
        bakongName = document.getElementById('newBakongNameInput').value.trim().toUpperCase();
    }
    
    if(newName !== "") { 
        window.shopName = newName;
        if(globalThis.shopLogo !== undefined) window.shopLogo = globalThis.shopLogo;
        if(globalThis.shopQR !== undefined) window.shopQR = globalThis.shopQR;
        if (typeof window.skmUploadDataUrlToCloud === 'function' && window.supabaseClient && navigator.onLine) {
            if (typeof window.shopLogo === 'string' && window.shopLogo.startsWith('data:image/') && !window.shopLogo.startsWith('data:image/svg+xml')) {
                const upLogo = await window.skmUploadDataUrlToCloud(window.shopLogo, 'branding', 'logo', 300);
                if (upLogo.cloud) { window.shopLogo = upLogo.url; globalThis.shopLogo = upLogo.url; }
            }
            if (typeof window.shopQR === 'string' && window.shopQR.startsWith('data:image/') && !window.shopQR.startsWith('data:image/svg+xml')) {
                const upQr = await window.skmUploadDataUrlToCloud(window.shopQR, 'branding', 'qr', 420);
                if (upQr.cloud) { window.shopQR = upQr.url; globalThis.shopQR = upQr.url; }
            }
        }
        window.shopPhone = newPhone;
        window.shopAddress = newAddress;
        window.shopTelegram = newTelegram;
        window.telegramBotToken = newBotToken;
        window.telegramChatId = newChatId;

        const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
        localStorage.setItem(`ks2_${branchId}_shop_phone`, newPhone);
        localStorage.setItem(`ks2_${branchId}_shop_address`, newAddress);

        if(typeof window.updateShopInfo === 'function') {
            window.updateShopInfo(
                newName, 
                window.shopLogo, 
                window.shopQR, 
                newPhone, 
                newAddress, 
                newTelegram, 
                newBotToken, 
                newChatId
            );
        }

        if (!window.sysSettings) window.sysSettings = {};
        if (window.shopQR && !window.sysSettings.menuQR) window.sysSettings.menuQR = window.shopQR;
        window.sysSettings.telegramBotToken = newBotToken;
        window.sysSettings.orderTelegramBotToken = newBotToken;
        window.sysSettings.telegramChatId = newChatId;
        window.sysSettings.orderTelegramChatId = newChatId;
        
        if (bakongId) window.sysSettings.bakongId = bakongId;
        if (bakongName) window.sysSettings.bakongName = bakongName;
        
        const dispName = document.getElementById('displayShopName');
        if(dispName) dispName.innerHTML = `${window.shopName} <i id="editShopIcon" style="font-size:var(--fs-12); color:var(--text-muted); font-style: normal;">✏️</i>`; 
        
        const sideLogo = document.getElementById('sidebarLogo');
        if(window.shopLogo && sideLogo) { 
            sideLogo.src = window.shopLogo; 
            sideLogo.style.display = 'block'; 
        } 
        if(typeof window.saveData==='function') await window.saveData(window.userAccounts); 
        window.closeShopNameModal(); 
        if(typeof window.ksMsg==='function') window.ksMsg(d.msgShopSaved || 'រក្សាទុកជោគជ័យ', d.successTitle || 'ជោគជ័យ'); 
    } else {
        if(typeof window.ksMsg==='function') window.ksMsg("សូមបញ្ចូលឈ្មោះហាងសិន!"); 
    }
};

window.renderAll = function() { 
    // Handled dynamically per active tab via switchTab
};

window.resetDashboardDate = function() { 
    document.getElementById('dashDateFrom').value = ''; 
    document.getElementById('dashDateTo').value = ''; 
    if (typeof window._highlightDashPresetBtn === 'function') window._highlightDashPresetBtn('all');
    if(typeof window.renderDashboard==='function') window.renderDashboard(); 
};

window._highlightDashPresetBtn = function(preset) {
    document.querySelectorAll('[data-dash-preset]').forEach(b => {
        const on = b.getAttribute('data-dash-preset') === preset;
        b.style.background = on ? 'var(--primary)' : '';
        b.style.color = on ? '#ffffff' : '';
        b.style.borderColor = on ? 'var(--primary)' : '';
    });
};

window.setDashboardDatePreset = function(preset) {
    const fEl = document.getElementById('dashDateFrom');
    const tEl = document.getElementById('dashDateTo');
    if (!fEl || !tEl) return;
    if (preset === 'all') {
        fEl.value = '';
        tEl.value = '';
    } else {
        const now = new Date();
        const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
        const iso = dt => window.SKM.dailySummary.toIsoDate(dt);
        tEl.value = iso(now);
        if (preset === 'today') fEl.value = iso(now);
        else if (preset === 'month') fEl.value = iso(new Date(y, m, 1));
        else if (preset === '3m') fEl.value = iso(new Date(y, m - 3, d));
        else if (preset === '6m') fEl.value = iso(new Date(y, m - 6, d));
        else if (preset === '1y') fEl.value = iso(new Date(y - 1, m, d));
        else if (preset === '3y') fEl.value = iso(new Date(y - 3, m, d));
    }
    window._highlightDashPresetBtn(preset);
    if (typeof window.renderDashboard === 'function') window.renderDashboard();
};

// ==========================================
// 16. DASHBOARD & REPORTING
// ==========================================
window.renderDashboard = function() {
    try {
        let tItems = (window.inventory || []).length;
        let tQty = 0, estRev = 0, lowItems = [], expItems = []; 
        const nowMs = Date.now();

        (window.inventory || []).forEach(p => { 
            if(!p) return; 
            let q = parseInt(p.qty) || 0;
            tQty += q;
            let priceVal = parseFloat(p.price) || 0;
            if (priceVal <= 0 && Array.isArray(p.variants) && p.variants.length > 0) {
                const dashRate = parseFloat(window.cartRate || 4000) || 4000;
                p.variants.forEach(v => {
                    if (!v || typeof v !== 'object') return;
                    const vu = parseFloat(v.price) > 0 ? parseFloat(v.price) : ((parseFloat(v.riel) || 0) / dashRate);
                    const vq = Math.max(0, parseInt(v.qty) || 0);
                    estRev += (vu * vq);
                });
            } else {
                estRev += (priceVal * q);
            } 
            if(q <= 5) lowItems.push(p); 

            if (window.sysSettings && window.sysSettings.expiry !== false && p.expiry) {
                const expDateObj = new Date(p.expiry);
                if (!isNaN(expDateObj.getTime())) {
                    const expEndMs = new Date(p.expiry + 'T23:59:59').getTime();
                    const diffDays = Math.ceil((expEndMs - nowMs) / (1000 * 60 * 60 * 24));
                    if (diffDays <= 30) {
                        expItems.push({ ...p, diffDays });
                    }
                }
            }
        });
        
        const dateFrom = document.getElementById('dashDateFrom');
        const dateTo = document.getElementById('dashDateTo'); 
        const parseBoundMs = (val, isEnd) => {
            if (!val) return isEnd ? Infinity : 0;
            const s = String(val).trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
                return new Date(s + (isEnd ? 'T23:59:59.999' : 'T00:00:00.000')).getTime();
            }
            return new Date(s).getTime();
        };
        const fromTime = parseBoundMs(dateFrom && dateFrom.value, false);
        const toTime = parseBoundMs(dateTo && dateTo.value, true);
        const merged = (window.SKM && window.SKM.dailySummary)
            ? window.SKM.dailySummary.getMergedRangeStats(fromTime, toTime)
            : { totalSalesRevenue: 0, totalUnpaid: 0, totalExpenses: 0, totalCOGS: 0, salesMap: {}, summaryDaysUsed: 0, totalSummaryDays: 0 };
        const totalSalesRevenue = merged.totalSalesRevenue;
        const totalUnpaid = merged.totalUnpaid;
        const totalExpenses = merged.totalExpenses;
        const totalCOGS = merged.totalCOGS;
        const salesMap = merged.salesMap || {};

        const rollupBadge = document.getElementById('dashRollupStatusBadge');
        if (rollupBadge) {
            if (merged.totalSummaryDays > 0) {
                rollupBadge.style.display = 'inline-flex';
                rollupBadge.textContent = merged.summaryDaysUsed > 0
                    ? `📚 រួមបញ្ចូលប្រវត្តិសង្ខេប ${merged.summaryDaysUsed} ថ្ងៃ (សរុប ${merged.totalSummaryDays} ថ្ងៃ)`
                    : `📚 ប្រវត្តិសង្ខេប Cloud៖ ${merged.totalSummaryDays} ថ្ងៃ`;
            } else {
                rollupBadge.style.display = 'none';
            }
        }

        let netProfit = totalSalesRevenue - totalCOGS - totalExpenses;
        
        if(document.getElementById('dashTotalItems')) document.getElementById('dashTotalItems').innerText = tItems.toLocaleString(); 
        if(document.getElementById('dashTotalQty')) document.getElementById('dashTotalQty').innerText = tQty.toLocaleString(); 
        if(document.getElementById('dashEstRevenue')) document.getElementById('dashEstRevenue').innerText = typeof window.fMoney==='function'?window.fMoney(estRev):`$${estRev}`; 
        if(document.getElementById('dashTotalRevenue')) document.getElementById('dashTotalRevenue').innerText = typeof window.fMoney==='function'?window.fMoney(totalSalesRevenue):`$${totalSalesRevenue}`; 
        if(document.getElementById('dashTotalExpenses')) document.getElementById('dashTotalExpenses').innerText = typeof window.fMoney==='function'?window.fMoney(totalExpenses):`$${totalExpenses}`;
        if(document.getElementById('dashTotalUnpaid')) document.getElementById('dashTotalUnpaid').innerText = typeof window.fMoney==='function'?window.fMoney(totalUnpaid):`$${totalUnpaid}`;
        let netProfitEl = document.getElementById('dashNetProfit');
        if(netProfitEl) {
            netProfitEl.innerText = typeof window.fMoney==='function'?window.fMoney(netProfit):`$${netProfit}`;
            netProfitEl.style.color = netProfit >= 0 ? 'var(--success)' : 'var(--danger)';
            const card = netProfitEl.closest('.stat-card');
            if (card) {
                let fixHint = document.getElementById('dashNetProfitFixHint');
                const canFix = (window.currentRole === 'admin' || window.currentRole === 'manager');
                if (canFix && netProfit < 0 && totalCOGS > totalSalesRevenue) {
                    if (!fixHint) {
                        fixHint = document.createElement('button');
                        fixHint.id = 'dashNetProfitFixHint';
                        fixHint.type = 'button';
                        fixHint.style.cssText = 'margin-top:6px; padding:4px 9px; font-size:11px; font-weight:800; border-radius:999px; border:1px solid rgba(239,68,68,0.45); background:rgba(239,68,68,0.14); color:#f87171; cursor:pointer; display:inline-flex; align-items:center; gap:4px;';
                        fixHint.onclick = () => window.openRecalculateCogsModal && window.openRecalculateCogsModal();
                        card.appendChild(fixHint);
                    }
                    fixHint.style.display = 'inline-flex';
                    fixHint.textContent = '🔧 កែថ្លៃដើមវិក្កយបត្រចាស់ (COGS: ' + (typeof window.fMoney==='function' ? window.fMoney(totalCOGS) : '$' + totalCOGS.toFixed(2)) + ')';
                } else if (fixHint) {
                    fixHint.style.display = 'none';
                }
            }
        }
        
        const lang = localStorage.getItem('app_lang') || 'km';
        const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};

        const expSection = document.getElementById('expiryAlertSection');
        const expTbody = document.getElementById('expiryAlertTable');
        if (expSection && expTbody) {
            if (window.sysSettings && window.sysSettings.expiry !== false && expItems.length > 0) {
                expItems.sort((a, b) => a.diffDays - b.diffDays);
                expSection.style.display = 'block';
                expTbody.innerHTML = expItems.map(p => {
                    let catStr = p.category ? p.category : '-';
                    let nameStr = p.name ? String(p.name).replace(/'/g, "\\'") : '';
                    let expDateFormatted = window.formatDateDMY(p.expiry);
                    let statusBadge = p.diffDays < 0 
                        ? `<span class="badge" style="background:rgba(225,29,72,0.15); color:var(--danger); border:1px solid var(--danger);">${d.statusExpired || '❌ ផុតកំណត់ហើយ'} (${Math.abs(p.diffDays)}${d.daysAgoUnit || ' ថ្ងៃមុន'})</span>`
                        : `<span class="badge" style="background:rgba(245,158,11,0.15); color:var(--warning); border:1px solid var(--warning);">${d.statusNearExpiry || '⚠️ សល់ '}${p.diffDays}${d.daysUnit || ' ថ្ងៃទៀត'}</span>`;
                    return `<tr>
                        <td style="font-weight:bold;">${p.name}</td>
                        <td>${catStr}</td>
                        <td style="font-weight:bold; color:${p.diffDays < 0 ? 'var(--danger)' : 'var(--warning)'};">${expDateFormatted}</td>
                        <td>${statusBadge}</td>
                        <td><button class="btn btn-outline" style="padding:4px 8px; font-size:var(--fs-12);" onclick="window.switchTab('inventory','📦 Inventory', document.getElementById('nav-inventory')); document.getElementById('searchInput').value='${nameStr}'; window.renderInventory();">${d.btnViewItem || 'មើល'}</button></td>
                    </tr>`;
                }).join('');
            } else {
                expSection.style.display = 'none';
                expTbody.innerHTML = '';
            }
        }

        const tbody = document.getElementById('lowStockTable'); 
        if(tbody) { 
            tbody.innerHTML = lowItems.length === 0 ? `<tr><td colspan="4" style="text-align:center;">${d.noLowStock || 'មិនមានទំនិញជិតអស់ទេ'}</td></tr>` : lowItems.map(p => { 
                let catStr = p.category ? p.category : '-'; 
                let nameStr = p.name ? String(p.name).replace(/'/g, "\\'") : ''; 
                return `<tr><td>${p.name}</td><td>${catStr}</td><td style="color:${p.qty<=0?'var(--danger)':'var(--warning)'}; font-weight:bold;">${p.qty}</td><td><button class="btn btn-outline" style="padding:4px 8px; font-size:var(--fs-12);" onclick="window.switchTab('inventory','📦 Inventory', document.getElementById('nav-inventory')); document.getElementById('searchInput').value='${nameStr}'; window.renderInventory();">${d.btnViewItem || 'មើល'}</button></td></tr>`; 
            }).join(''); 
        }
        
        let topSellers = Object.values(salesMap).sort((a, b) => b.qty - a.qty).slice(0, 5); 
        const topBody = document.getElementById('topSellingTable');

        if (topBody) { 
            topBody.innerHTML = topSellers.length === 0 ? `<tr><td colspan="4" style="text-align:center;">${d.noTopSell || 'មិនទាន់មានទិន្នន័យលក់ទេ'}</td></tr>` : topSellers.map((item, index) => {
                let rankLabel = index === 0 ? (d.rank1||'🥇 1st') : index === 1 ? (d.rank2||'🥈 2nd') : index === 2 ? (d.rank3||'🥉 3rd') : ((d.rankN||'No. ') + (index + 1));
                return `<tr><td style="font-weight:bold; color:var(--primary);">${rankLabel}</td><td>${item.name}</td><td style="font-weight:bold;">${item.qty}</td><td style="color:var(--success); font-weight:bold;">${typeof window.fMoney==='function'?window.fMoney(item.revenue):`$${item.revenue}`}</td></tr>`;
            }).join(''); 
        }
    } catch(e) {
        console.error("Dashboard render error:", e);
    }
};

// ==========================================
// 16.5 HISTORY LOG WITH PAGINATION
// ==========================================
window.histCurrentPage = 1;
window.histItemsPerPage = 20;

window.changeHistoryItemsPerPage = function(val) {
    window.histItemsPerPage = val === 'all' ? 'all' : parseInt(val);
    window.histCurrentPage = 1; 
    window.renderHistory();
};

window.changeHistoryPage = function(page) {
    window.histCurrentPage = page;
    window.renderHistory();
    const container = document.getElementById('mainScroller');
    if(container) container.scrollTo({top: 0, behavior: 'smooth'});
};

window.renderHistory = function() {
    const searchVal = document.getElementById('historySearch') ? document.getElementById('historySearch').value.toLowerCase() : ''; 
    const dateFrom = document.getElementById('historyDateFrom'); 
    const dateTo = document.getElementById('historyDateTo'); 
    const pageContainer = document.getElementById('historyPagination');
    const fromTime = (dateFrom && dateFrom.value) ? new Date(dateFrom.value).getTime() : 0; 
    const toTime = (dateTo && dateTo.value) ? new Date(dateTo.value).getTime() : Infinity; 
    
    const lang = localStorage.getItem('app_lang') || 'km';
    const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};

    let filtered = (window.historyLog || []).filter(h => 
        (String(h.itemName).toLowerCase().includes(searchVal) || (h.note && String(h.note).toLowerCase().includes(searchVal))) && 
        (h.id >= fromTime && h.id <= toTime)
    );

    const hTable = document.getElementById('historyTable');
    if (!hTable) return;

    if (filtered.length === 0) {
        hTable.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:20px; color:var(--text-muted);">${d.noHistData || 'មិនមានទិន្នន័យទេ'}</td></tr>`;
        if (pageContainer) pageContainer.innerHTML = '';
        return;
    }

    let totalItems = filtered.length;
    let totalPages = 1;
    let displayItems = filtered;

    if (window.histItemsPerPage !== 'all') {
        totalPages = Math.ceil(totalItems / window.histItemsPerPage) || 1;
        if (window.histCurrentPage > totalPages) window.histCurrentPage = totalPages;
        if (window.histCurrentPage < 1) window.histCurrentPage = 1;

        let startIndex = (window.histCurrentPage - 1) * window.histItemsPerPage;
        let endIndex = startIndex + window.histItemsPerPage;
        displayItems = filtered.slice(startIndex, endIndex);
    }

    let fHtml = '';
    displayItems.forEach(h => { 
        let tName = h.type === 'sale' ? (d.logSale||'លក់ចេញ') : (h.type === 'add' ? (d.logAdd||'នាំចូលថ្មី') : (d.logUpdate||'កែប្រែទិន្នន័យ')); 
        let bClass = h.type === 'sale' ? 'badge-sale' : (h.type === 'add' ? 'badge-add' : 'badge-update'); 
        let catStr = '-', unitStr = ''; 
        const pItem = (window.inventory || []).find(i => i && i.name === h.itemName); 
        if(pItem) { catStr = pItem.category||'-'; unitStr = pItem.unit ? ' ' + pItem.unit : ''; }
        
        let qtyDisplay = h.qty === 0 ? '0' : `${h.qty > 0 ? '+' : (h.type === 'sale'?'-':'')}${Math.abs(h.qty)}${unitStr}`; 
        fHtml += `<tr><td data-sort="${h.id}" style="font-size:var(--fs-12); color:var(--text-muted);">${h.date}</td><td data-sort="${tName}"><span class="badge ${bClass}">${tName}</span></td><td data-sort="${h.itemName}" style="font-weight:bold; color:var(--text-main);">${h.itemName}</td><td data-sort="${catStr}" style="font-size:var(--fs-12); color:var(--text-muted);">${catStr}</td><td data-sort="${h.qty}" style="font-weight:bold; color:${h.type === 'sale' ? 'var(--warning)' : (h.qty > 0 ? 'var(--success)' : 'var(--text-main)')};">${qtyDisplay}</td><td data-sort="${h.note||''}" style="font-size:var(--fs-12);">${h.note||''}</td></tr>`; 
    });
    
    hTable.innerHTML = fHtml;
    
    if (pageContainer) {
        if (window.histItemsPerPage === 'all' || totalItems <= window.histItemsPerPage) {
            pageContainer.innerHTML = '';
        } else {
            let pageHtml = `<button class="btn btn-outline" ${window.histCurrentPage === 1 ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : `onclick="window.changeHistoryPage(${window.histCurrentPage - 1})"`}>◀ មុន</button>`;
            pageHtml += `<span style="font-weight:bold; font-size:var(--fs-14);">ទំព័រ ${window.histCurrentPage} នៃ ${totalPages} <small style="color:var(--text-muted); font-weight:normal;">(សរុប ${totalItems} កំណត់ត្រា)</small></span>`;
            pageHtml += `<button class="btn btn-outline" ${window.histCurrentPage === totalPages ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : `onclick="window.changeHistoryPage(${window.histCurrentPage + 1})"`}>បន្ទាប់ ▶</button>`;
            pageContainer.innerHTML = pageHtml;
        }
    }

    if(typeof window.filterTable === 'function') setTimeout(() => window.filterTable('mainHistoryTable'), 50);
};

window.clearHistory = function() { 
    const lang = localStorage.getItem('app_lang') || 'km';
    const d = window.sysI18n ? window.sysI18n[lang] || window.sysI18n.km : {};
    if(typeof window.ksMsg==='function') {
        window.ksMsg(d.confirmClearHistory || 'តើអ្នកពិតជាចង់លុបប្រវត្តិប្រតិបត្តិការទាំងអស់មែនទេ?', d.confirmDeleteTitle || 'បញ្ជាក់ការលុប', true, async () => { 
            window.historyLog.length = 0; 
            localStorage.setItem('history_cleared_time', Date.now());
            if(typeof window.saveData==='function') await window.saveData(window.userAccounts); 
            
            if (window.supabaseClient && navigator.onLine) {
                try {
                    const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
                    await window.supabaseClient.from('pos_history_logs').delete().eq('branch_id', branchId);
                } catch(e) {}
            }
            window.renderHistory();
        }); 
    }
};

// ==========================================
// 17. EXPORT & IMPORT UTILITIES (JSON BACKUP)
// ==========================================
window.exportData = function() { 
    const dataToBackup = { 
        inventory: window.inventory, 
        historyLog: window.historyLog, 
        invoices: window.invoices, 
        expenses: window.expenses, 
        shopName: window.shopName, 
        shopLogo: window.shopLogo, 
        shopQR: window.shopQR, 
        shopPhone: window.shopPhone, 
        shopAddress: window.shopAddress, 
        shopTelegram: window.shopTelegram,
        telegramBotToken: window.telegramBotToken,
        telegramChatId: window.telegramChatId,
        customers: window.customers, 
        sysSettings: window.sysSettings, 
        userAccounts: window.userAccounts, 
        customPosScripts: window.customPosScripts || [],
        invoiceCounter: JSON.parse(localStorage.getItem(window.getBranchKey('invoice_counter'))) 
    }; 
    const a = document.createElement("a"); 
    a.href = URL.createObjectURL(new Blob([JSON.stringify(dataToBackup, null, 2)], { type: "application/json" })); 
    a.download = `SKM_INTEGRATE_${window.SHOP_BRANCH_ID}_Backup.json`; 
    a.click(); 
};

window.importData = function(e) {
    const file = e.target.files[0]; if (!file) return; 
    const r = new FileReader();
    r.onload = async (ev) => {
        try {
            const data = JSON.parse(ev.target.result);
            if(data.inventory) { 
                window.inventory.splice(0, window.inventory.length, ...(data.inventory||[])); 
                window.historyLog.splice(0, window.historyLog.length, ...(data.historyLog||[])); 
                window.invoices.splice(0, window.invoices.length, ...(data.invoices||[])); 
                window.customers.splice(0, window.customers.length, ...(data.customers||[])); 
                window.expenses.splice(0, window.expenses.length, ...(data.expenses||[]));
                
                if(data.shopName) window.shopName = data.shopName; 
                if(data.shopLogo) window.shopLogo = data.shopLogo; 
                if(data.shopQR) window.shopQR = data.shopQR; 
                if(data.shopPhone) window.shopPhone = data.shopPhone; 
                if(data.shopAddress) window.shopAddress = data.shopAddress;
                if(data.shopTelegram) window.shopTelegram = data.shopTelegram;
                if(data.telegramBotToken) window.telegramBotToken = data.telegramBotToken;
                if(data.telegramChatId) window.telegramChatId = data.telegramChatId;
                
                if(data.sysSettings) Object.assign(window.sysSettings, data.sysSettings); 
                if(data.userAccounts) window.userAccounts.splice(0, window.userAccounts.length, ...data.userAccounts); 
                if(data.customPosScripts) window.customPosScripts = data.customPosScripts;
                
                if(data.invoiceCounter) localStorage.setItem(window.getBranchKey('invoice_counter'), JSON.stringify(data.invoiceCounter));
            } else if(Array.isArray(data)) {
                window.inventory.splice(0, window.inventory.length, ...data);
            }
            
            if (window.supabaseClient && navigator.onLine) {
                try {
                    const bId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
                    const nowIso = new Date().toISOString();
                    if (Array.isArray(window.inventory) && window.inventory.length > 0) {
                        const prodRows = window.inventory.filter(Boolean).map(p => ({
                            id: String(p.id), branch_id: bId, name: p.name || '', category: p.category || '',
                            cost: parseFloat(p.cost) || 0, price: parseFloat(p.price) || 0, riel: parseFloat(p.riel) || 0,
                            qty: parseInt(p.qty) || 0, unit: p.unit || '', condition: p.condition || '',
                            expiry: p.expiry || '', image: p.image || '', description: p.description || p.desc || '',
                            custom_id: p.customId || p.id, updated_at: nowIso
                        }));
                        for (let k = 0; k < prodRows.length; k += 100) {
                            await window.supabaseClient.from('pos_products').upsert(prodRows.slice(k, k + 100), { onConflict: 'id' });
                        }
                    }
                    if (Array.isArray(window.invoices) && window.invoices.length > 0) {
                        const ordRows = window.invoices.filter(Boolean).map(o => ({
                            id: String(o.id || o.invoiceNo), branch_id: bId, customer_name: o.customerName || o.customer || 'អតិថិជនទូទៅ',
                            customer_phone: o.customerPhone || o.phone || '', total_amount: parseFloat(o.totalAmount || o.total || 0),
                            paid_amount: parseFloat(o.paidUsd || o.paidAmount || 0), status: o.status || 'unpaid',
                            seller: o.seller || '', order_data: o.items || [], note: o.note || '', timestamp: o.timestamp || Date.now()
                        }));
                        for (let k = 0; k < ordRows.length; k += 100) {
                            await window.supabaseClient.from('pos_orders').upsert(ordRows.slice(k, k + 100), { onConflict: 'id' });
                        }
                    }
                    if (Array.isArray(window.customers) && window.customers.length > 0) {
                        const custRows = window.customers.filter(Boolean).map(c => ({
                            id: String(c.id), branch_id: bId, name: c.name || '', phone: c.phone || ''
                        }));
                        for (let k = 0; k < custRows.length; k += 100) {
                            await window.supabaseClient.from('pos_customers').upsert(custRows.slice(k, k + 100), { onConflict: 'id' });
                        }
                    }
                    if (Array.isArray(window.expenses) && window.expenses.length > 0) {
                        const expRows = window.expenses.filter(Boolean).map(ex => ({
                            id: String(ex.id), branch_id: bId, category: ex.category || 'ចំណាយផ្សេងៗ',
                            amount: parseFloat(ex.amount) || 0, note: ex.note || '', timestamp: ex.timestamp || Date.now(), date: ex.date || ''
                        }));
                        for (let k = 0; k < expRows.length; k += 100) {
                            await window.supabaseClient.from('pos_expenses').upsert(expRows.slice(k, k + 100), { onConflict: 'id' });
                        }
                    }
                } catch(syncErr) {
                    console.warn("Restore Cloud table sync warning:", syncErr);
                }
            }
            if(typeof window.saveData==='function') await window.saveData(window.userAccounts); 
            localStorage.setItem(window.getBranchKey('auth_users_pro'), JSON.stringify(window.userAccounts)); 
            
            const dShopName = document.getElementById('displayShopName');
            if(dShopName) dShopName.innerHTML = `${window.shopName} <i id="editShopIcon" style="font-size:var(--fs-12); color:var(--text-muted); font-style: normal;">✏️</i>`; 
            
            const sLogo = document.getElementById('sidebarLogo');
            if(window.shopLogo && sLogo) { 
                sLogo.src = window.shopLogo; 
                sLogo.style.display = 'block'; 
            }
            
            if(typeof window.loadSettingsToUI==='function') window.loadSettingsToUI(); 
            if(typeof window.applyPermissions==='function') window.applyPermissions(); 
            if(typeof window.renderDashboard==='function') window.renderDashboard();
            if(typeof window.ksMsg==='function') window.ksMsg('ទិន្នន័យទាំងអស់ត្រូវបាន Restore ជោគជ័យ!', 'ជោគជ័យ');
        } catch(err) { 
            if(typeof window.ksMsg==='function') window.ksMsg('ឯកសារមិនត្រឹមត្រូវតាមទម្រង់ទេ!', 'បរាជ័យ'); 
        } 
        e.target.value = '';
    }; 
    r.readAsText(file);
};

window.toggleLowStockSection = function() {
    const container = document.getElementById('lowStockCardContainer');
    if (!container) return;
    if (container.style.display === 'none') {
        container.style.display = 'block';
    } else {
        container.style.display = 'none';
    }
};

window.runSmartDatabaseMaintenance = async function() {
    try {
        // 1. Auto-purge legacy bloated skm_auto_backup_* keys from 5MB localStorage
        const legacyKeys = [];
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith('skm_auto_backup_')) legacyKeys.push(k);
        }
        legacyKeys.forEach(k => localStorage.removeItem(k));

        // 2. Store daily auto-backup safely in IndexedDB (keeps last 7 days, 0 localStorage bloat!)
        const br = window.SKM.getBranchId();
        const today = new Date().toISOString().split('T')[0];
        const lastKey = `skm_${br}_last_idb_backup_date`;
        if (localStorage.getItem(lastKey) !== today && window.SKM && window.SKM.idb) {
            const backupData = {
                branchId: br,
                inventory: window.inventory || [],
                invoices: window.invoices || [],
                customers: window.customers || [],
                expenses: window.expenses || [],
                historyLog: (window.historyLog || []).slice(0, 300),
                date: today
            };
            await window.SKM.idb.set(`backup_${br}_${today}`, backupData);
            localStorage.setItem(lastKey, today);

            const allKeys = await window.SKM.idb.keys();
            const now = Date.now();
            for (const k of allKeys) {
                if (typeof k === 'string' && k.startsWith(`backup_${br}_`)) {
                    const dStr = k.slice(`backup_${br}_`.length);
                    const ts = Date.parse(dStr);
                    if (ts && ((now - ts) / 86400000) > 7) {
                        await window.SKM.idb.del(k);
                    }
                }
            }
            console.log("✅ Daily IndexedDB Auto-Backup Completed (0 localStorage used).");
        }

        if (window.invoices && window.invoices.length > 3000) {
            if (window.currentRole === 'admin') {
                setTimeout(() => {
                    const lang = localStorage.getItem('app_lang') || 'km';
                    const msg = lang === 'en' ? "⚠️ Database is getting large (>3000 invoices). Please go to About > Backup & Restore to Archive old data and speed up the system." : "⚠️ ទិន្នន័យវិក្កយបត្រកើនឡើងដល់ជាង ៣០០០ កំណត់ត្រាហើយ! សូមចូលទៅកាន់ផ្ទាំង អំពីប្រព័ន្ធ > Backup ដើម្បីរក្សាទុកទិន្នន័យចាស់ៗ។";
                    if(typeof window.ksMsg === 'function') window.ksMsg(msg, "ប្រព័ន្ធជូនដំណឹង (Database Alert)");
                }, 5000);
            }
        }
    } catch (e) {
        console.warn("Auto Maintenance Error:", e);
    }
};

// ==========================================
// 18. APP ENTRY POINT (Window.onload)
// ==========================================
window.onload = async () => {
    if(typeof window.loadThemeSettings==='function') window.loadThemeSettings();
    if(typeof window.applyPosLuxuryTheme==='function') window.applyPosLuxuryTheme();
    
    window.inventory = JSON.parse(localStorage.getItem(window.getBranchKey('inv_pro'))) || [];
    window.invoices = JSON.parse(localStorage.getItem(window.getBranchKey('invoices_pro'))) || [];
    window.expenses = JSON.parse(localStorage.getItem(window.getBranchKey('expenses_pro'))) || [];
    window.customers = JSON.parse(localStorage.getItem(window.getBranchKey('customers_pro'))) || [];

    const savedLang = localStorage.getItem('app_lang') || 'km';
    const langSel = document.getElementById('globalLangSelect');
    if (langSel) langSel.value = savedLang;
    if(typeof window.changeAppLanguage==='function') window.changeAppLanguage(savedLang);

    if(typeof window.checkAuthentication==='function') {
        window.checkAuthentication(); 
    }
    
    if(typeof window.checkLicense==='function') {
        const isLicenseValid = await window.checkLicense();
        if (!isLicenseValid) return; 
    }

    // ⚡ Low-Egress Startup: Sync តែ ១ ដងគត់ពេលបើក App (មិនទាញជាន់គ្នា ២ ដងទេ)
    if (typeof window.manualCloudSync === 'function') {
        await window.manualCloudSync(true);
    }

    setInterval(() => {
        const dateEl = document.getElementById('currentDate');
        if(dateEl && typeof window.fDate === 'function') dateEl.innerText = window.fDate();
    }, 1000);

    try { 
        window.currentInventoryView = localStorage.getItem(window.getBranchKey('inv_view_mode')) || 'grid'; 
        window.currentPOSView = localStorage.getItem(window.getBranchKey('pos_view_mode')) || 'grid'; 
    } catch(e) {}
    
    window.shopName = localStorage.getItem(window.getBranchKey('shop_name')) || '';
    window.shopLogo = localStorage.getItem(window.getBranchKey('shop_logo')) || '';
    window.shopQR = localStorage.getItem(window.getBranchKey('shop_qr')) || '';
    window.shopPhone = localStorage.getItem(window.getBranchKey('shop_phone')) || '';
    window.shopAddress = localStorage.getItem(window.getBranchKey('shop_address')) || '';
    window.shopTelegram = localStorage.getItem(window.getBranchKey('shop_telegram')) || '';
    window.telegramBotToken = localStorage.getItem(window.getBranchKey('telegram_bot_token')) || '';
    window.telegramChatId = localStorage.getItem(window.getBranchKey('telegram_chat_id')) || '';

    const dispName = document.getElementById('displayShopName');
    if(dispName) dispName.innerHTML = `${window.shopName || 'SKM INTEGRATE'} <i id="editShopIcon" style="font-size:var(--fs-12); color:var(--text-muted); font-style: normal;">✏️</i>`; 
    
    const sideLogo = document.getElementById('sidebarLogo');
    if(window.shopLogo && sideLogo) { 
        sideLogo.src = window.shopLogo; 
        sideLogo.style.display = 'block'; 
    } 
    
    if(typeof window.loadSettingsToUI==='function') window.loadSettingsToUI(); 
    if(typeof window.applyPermissions==='function') window.applyPermissions(); 
    if(typeof window.updateCategories==='function') window.updateCategories(); 
    if(typeof window.setInventoryView==='function') window.setInventoryView(window.currentInventoryView, true); 
    if(typeof window.setPOSView==='function') window.setPOSView(window.currentPOSView, true); 
    
    const savedTab = localStorage.getItem('skm_last_active_tab') || 'dashboard';
    const navElem = document.getElementById('nav-' + savedTab);
    if (typeof window.switchTab === 'function') {
        window.switchTab(savedTab, '', navElem);
    } else if(typeof window.renderDashboard === 'function') {
        window.renderDashboard();
    }

    const header = document.getElementById('topHeaderBar'); 
    if (header) { header.classList.remove('hidden-header'); } 
    window.lastInvoiceCount = window.invoices ? window.invoices.length : 0; 
    
    // ⚡ Auto-Sync រៀងរាល់ ៦០ វិនាទី (ឆែកតែ updated_at ~50 bytes និងផ្អាកពេលបិទ Tab)
    setInterval(() => {
        if (typeof window.manualCloudSync === 'function' && !document.hidden) {
            window.manualCloudSync(true);
        }
    }, 60000);

    window.skmRefreshSettingsFromLocal = function() {
        try {
            const bId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
            const rawSys = localStorage.getItem(`ks2_${bId}_sys_settings`);
            if (rawSys) {
                const parsed = JSON.parse(rawSys);
                if (parsed && typeof parsed === 'object') window.sysSettings = parsed;
            }
            const sName = localStorage.getItem(`ks2_${bId}_shop_name`);
            const sLogo = localStorage.getItem(`ks2_${bId}_shop_logo`);
            const sQR = localStorage.getItem(`ks2_${bId}_shop_qr`);
            const sPhone = localStorage.getItem(`ks2_${bId}_shop_phone`);
            const sAddr = localStorage.getItem(`ks2_${bId}_shop_address`);
            if (sName !== null) window.shopName = sName;
            if (sLogo !== null) window.shopLogo = sLogo;
            if (sQR !== null) window.shopQR = sQR;
            if (sPhone !== null) window.shopPhone = sPhone;
            if (sAddr !== null) window.shopAddress = sAddr;

            const dispNameEl = document.getElementById('displayShopName');
            if (dispNameEl && window.shopName) {
                dispNameEl.innerHTML = `${window.shopName} <i id="editShopIcon" style="font-size:var(--fs-12); color:var(--text-muted); font-style: normal;">✏️</i>`;
            }
            if (typeof window.applySidebarLogoSettings === 'function') window.applySidebarLogoSettings();
            if (typeof window.loadTableSettingsForPOS === 'function') window.loadTableSettingsForPOS();
            if (typeof window.loadSettingsToUI === 'function') window.loadSettingsToUI();
            if (typeof window.updateReceiptDropdownOptions === 'function') window.updateReceiptDropdownOptions();
            if (typeof window.applyPermissions === 'function') window.applyPermissions();
            if (window.SKM && typeof window.SKM.loadActiveProPlugins === 'function') window.SKM.loadActiveProPlugins();
            if (typeof window.syncAdvancedPosButtons === 'function') window.syncAdvancedPosButtons();
            if (typeof window.syncHideIdentityVisibility === 'function') window.syncHideIdentityVisibility();
        } catch (err) {
            console.warn('skmRefreshSettingsFromLocal warning:', err);
        }
    };

    window.addEventListener('storage', (ev) => {
        const bId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
        if (ev && ev.key && ev.key.startsWith(`ks2_${bId}_`)) {
            if (ev.key.endsWith('_sys_settings') || ev.key.endsWith('_shop_name') || ev.key.endsWith('_shop_logo') || ev.key.endsWith('_shop_qr') || ev.key.endsWith('_shop_phone') || ev.key.endsWith('_shop_address')) {
                window.skmRefreshSettingsFromLocal();
            }
        }
    });

    let lastVisibilityCheck = Date.now();
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
            window.skmRefreshSettingsFromLocal();
            if ((Date.now() - lastVisibilityCheck) > 15000) {
                lastVisibilityCheck = Date.now();
                if (typeof window.manualCloudSync === 'function') window.manualCloudSync(true);
            }
        }
    }); 

    setTimeout(() => {
        if(typeof window.runSmartDatabaseMaintenance === 'function') {
            window.runSmartDatabaseMaintenance();
        }
    }, 5000);

    setTimeout(() => {
        if(typeof window.sendExpiryTelegramAlert === 'function') {
            window.sendExpiryTelegramAlert(true);
        }
    }, 8500);
};

// ==========================================
// 19. Z-REPORT PRINT (End of Day)
// ==========================================
// 📊 UNIFIED X / Y / Z REPORT ENGINE (Cash $ / Cash ៛ / Bank-KHQR / Split / Unpaid + Staff Breakdown)
window._skmBuildXYZReportData = function(fromTime, toTime) {
    let totalSalesRevenue = 0, totalUnpaid = 0, totalExpenses = 0, totalDiscount = 0, invoiceCount = 0;
    let cashUsdTotal = 0, cashRielTotal = 0, bankTotalUsd = 0, splitCount = 0;
    const bySeller = {};
    const rate = parseFloat(window.cartRate || window.sysSettings?.exchangeRate || 4000) || 4000;

    (window.invoices || []).forEach(inv => {
        if (!inv) return;
        const st = String(inv.status || 'unpaid').toLowerCase();
        if (st === 'void' || st === 'cancelled' || st === 'refunded') return;
        const ts = Number(inv.timestamp) || parseInt(String(inv.id || '').split('_')[1]) || Date.parse(inv.date || '') || 0;
        if (ts < fromTime || ts > toTime) return;

        invoiceCount++;
        const totAmt = parseFloat(inv.totalAmount !== undefined ? inv.totalAmount : (inv.total || 0)) || 0;
        const paid = st === 'paid' ? totAmt : (parseFloat(inv.paidUsd || inv.paidAmount || 0) || 0);
        const rem = Math.max(0, totAmt - paid);
        totalSalesRevenue += paid;
        totalUnpaid += rem;
        totalDiscount += parseFloat(inv.discount || 0) || 0;

        // Payment channel breakdown
        const pm = String(inv.paymentMethod || 'cash').toLowerCase();
        const bd = inv.paymentBreakdown || null;
        if (pm === 'bank') {
            bankTotalUsd += paid;
        } else if (pm === 'split' && bd) {
            splitCount++;
            const bPart = parseFloat(bd.bankUsd) || 0;
            bankTotalUsd += bPart;
            const cPart = Math.max(0, paid - bPart);
            cashUsdTotal += cPart;
        } else {
            const rRiel = parseFloat(inv.receivedRiel) || 0;
            if (rRiel > 0 && !(parseFloat(inv.receivedUsd) > 0)) {
                cashRielTotal += Math.round(paid * rate);
            } else {
                cashUsdTotal += paid;
            }
        }

        const seller = (inv.seller || 'Admin').trim() || 'Admin';
        if (!bySeller[seller]) bySeller[seller] = { count: 0, rev: 0, unpaid: 0 };
        bySeller[seller].count++;
        bySeller[seller].rev += paid;
        bySeller[seller].unpaid += rem;
    });

    (window.expenses || []).forEach(exp => {
        if (!exp) return;
        const ts = Number(exp.timestamp) || Date.parse(exp.date || '') || 0;
        if (ts >= fromTime && ts <= toTime) totalExpenses += (parseFloat(exp.amount) || 0);
    });

    // If Daily Summary has archived days in range, merge totals
    if (window.SKM && window.SKM.dailySummary && typeof window.SKM.dailySummary.getMergedRangeStats === 'function') {
        const merged = window.SKM.dailySummary.getMergedRangeStats(fromTime, toTime);
        if (merged && merged.invoiceCount > invoiceCount) {
            totalSalesRevenue = merged.totalSalesRevenue;
            totalUnpaid = merged.totalUnpaid;
            totalExpenses = merged.totalExpenses;
            totalDiscount = merged.totalDiscount;
            invoiceCount = merged.invoiceCount;
        }
    }

    return {
        invoiceCount, totalSalesRevenue, totalUnpaid, totalExpenses, totalDiscount,
        netCash: totalSalesRevenue - totalExpenses,
        cashUsdTotal, cashRielTotal, bankTotalUsd, splitCount, bySeller, rate
    };
};

window._skmPrintReportType = function(reportType) {
    const dateFrom = document.getElementById('dashDateFrom');
    const dateTo = document.getElementById('dashDateTo');
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const endOfDay = startOfDay + 86400000 - 1;
    const parseB = (val, fb, isEnd) => {
        if (!val) return fb;
        const s = String(val).trim();
        return /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + (isEnd ? 'T23:59:59.999' : 'T00:00:00.000')).getTime() : new Date(s).getTime();
    };
    const fromTime = (reportType === 'X') ? startOfDay : parseB(dateFrom && dateFrom.value, startOfDay, false);
    const toTime = (reportType === 'X') ? endOfDay : parseB(dateTo && dateTo.value, endOfDay, true);
    const fmtD = (d) => (typeof window.formatDateDMY === 'function' ? window.formatDateDMY(d) : d.toLocaleDateString('km-KH'));
    const reportDateStr = (reportType === 'X' || !(dateFrom && dateFrom.value)) ? fmtD(new Date()) : `${fmtD(new Date(fromTime))} - ${fmtD(new Date(toTime))}`;

    const esc = (typeof window.escapeHTML === 'function')
        ? window.escapeHTML
        : (s) => String(s == null ? '' : s).replace(/[&<>'"]/g, t => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;' }[t]));

    const d = window._skmBuildXYZReportData(fromTime, toTime);
    const titles = {
        X: 'របាយការណ៍ឆែកកណ្តាលវេន (X-Report)',
        Y: 'របាយការណ៍សង្ខេបតាមបុគ្គលិក (Y-Report)',
        Z: 'របាយការណ៍បិទបញ្ជីប្រចាំថ្ងៃ (Z-Report)'
    };
    const titleKm = titles[reportType] || titles.Z;
    const staffRows = Object.keys(d.bySeller).map(nm => {
        const s = d.bySeller[nm];
        return `<tr><td style="padding:4px 0; font-weight:700; color:#000;">• ${esc(nm)} (${s.count} បុង)</td><td class="skm-rcpt-nowrap" style="text-align:right; font-weight:800; color:#000;">${window.fMoney(s.rev)}</td></tr>`;
    }).join('');

    const shape = window.sysSettings?.logoShape || 'circle';
    const radius = shape === 'circle' ? '50%' : '10px';
    const fit = shape === 'circle' ? 'cover' : 'contain';

    let html = `<div class="skm-thermal-receipt-root" style="background:#ffffff; color:#000000; font-family:'Kantumruy Pro','Battambang',sans-serif; font-size:13px; font-weight:700; line-height:1.45; width:100%;">`;
    html += `<div style="text-align:center; margin-bottom:8px;">`;
    if (window.shopLogo) {
        html += `<div style="width:86px; height:86px; margin:0 auto 6px; border-radius:${radius}; overflow:hidden; display:flex; align-items:center; justify-content:center; background:#ffffff;">
            <img class="receipt-logo" crossorigin="anonymous" src="${window.shopLogo}" style="width:100%; height:100%; object-fit:${fit}; border-radius:${radius}; display:block;">
        </div>`;
    }
    html += `<h2 style="margin:0 0 3px; font-size:17px; font-weight:900; color:#000;">${esc(window.shopName || 'SKM INTEGRATE')}</h2>
        <p style="margin:2px 0; font-size:13.5px; font-weight:800; color:#000;">${titleKm}</p>
        <p style="margin:2px 0; font-size:12px; font-weight:700; color:#000;">កាលបរិច្ឆេទ: ${esc(reportDateStr)}</p>
        <p style="margin:2px 0; font-size:12px; font-weight:700; color:#000;">អ្នកព្រីន: ${esc(window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'Admin')} | ${new Date().toLocaleTimeString('km-KH')}</p>
        <div style="border-bottom:1.5px dashed #000000; margin:8px 0;"></div></div>
        <table style="width:100%; border-collapse:collapse; table-layout:auto; font-size:13px; font-weight:700; color:#000;">
            <tr><td style="padding:4px 0; font-weight:700;">• ចំនួនវិក្កយបត្រលក់:</td><td class="skm-rcpt-nowrap" style="text-align:right; font-weight:800;">${d.invoiceCount}</td></tr>
            <tr><td style="padding:4px 0; font-weight:700;">• សាច់ប្រាក់ដុល្លារ ($):</td><td class="skm-rcpt-nowrap" style="text-align:right; font-weight:800;">${window.fMoney(d.cashUsdTotal)}</td></tr>
            ${d.cashRielTotal > 0 ? `<tr><td style="padding:4px 0; font-weight:700;">• សាច់ប្រាក់រៀល (៛):</td><td class="skm-rcpt-nowrap" style="text-align:right; font-weight:800;">${d.cashRielTotal.toLocaleString()} ៛</td></tr>` : ''}
            <tr><td style="padding:4px 0; font-weight:700;">• ធនាគារ / ABA-KHQR:</td><td class="skm-rcpt-nowrap" style="text-align:right; font-weight:800;">${window.fMoney(d.bankTotalUsd)}</td></tr>
            ${d.splitCount > 0 ? `<tr><td style="padding:4px 0; font-weight:700;">• វិក្កយបត្របំបែក (Split):</td><td class="skm-rcpt-nowrap" style="text-align:right; font-weight:800;">${d.splitCount} បុង</td></tr>` : ''}
            <tr><td style="padding:4px 0; font-weight:700;">• បញ្ចុះតម្លៃសរុប:</td><td class="skm-rcpt-nowrap" style="text-align:right; font-weight:800;">${window.fMoney(d.totalDiscount)}</td></tr>
            <tr><td style="padding:4px 0; font-weight:700;">• ប្រាក់ជំពាក់ (Unpaid):</td><td class="skm-rcpt-nowrap" style="text-align:right; font-weight:800;">${window.fMoney(d.totalUnpaid)}</td></tr>
            <tr><td style="padding:4px 0; font-weight:700;">• ចំណាយសរុប (Expense):</td><td class="skm-rcpt-nowrap" style="text-align:right; font-weight:800;">-${window.fMoney(d.totalExpenses)}</td></tr>
            <tr><td colspan="2"><div style="border-bottom:1.5px dashed #000000; margin:6px 0;"></div></td></tr>
            <tr><td style="padding:5px 0; font-weight:900; font-size:14.5px;">ចំណូលលក់បានសរុប:</td><td class="skm-rcpt-nowrap" style="text-align:right; font-weight:900; font-size:14.5px;">${window.fMoney(d.totalSalesRevenue)}</td></tr>
            <tr><td style="padding:5px 0; font-weight:900; font-size:15.5px;">សាច់ប្រាក់សុទ្ធ (Net):</td><td class="skm-rcpt-nowrap" style="text-align:right; font-weight:900; font-size:15.5px;">${window.fMoney(d.netCash)}</td></tr>
        </table>`;

    if ((reportType === 'Y' || reportType === 'Z') && staffRows) {
        html += `<div style="border-top:1.5px dashed #000000; margin-top:8px; padding-top:7px;">
            <div style="font-size:13px; font-weight:800; margin-bottom:4px; color:#000;">សង្ខេបតាមបុគ្គលិកលក់៖</div>
            <table style="width:100%; border-collapse:collapse; font-size:12.5px; font-weight:700; color:#000;">${staffRows}</table>
        </div>`;
    }
    html += `<div style="text-align:center; margin-top:12px; font-size:12px; font-weight:800; color:#000; border-top:1.5px dashed #000000; padding-top:7px;">SKM INTEGRATE POS — ${reportType}-Report</div>`;
    html += `</div>`;

    if (typeof window.executePrint === 'function') {
        window.executePrint(html, `${reportType}-Report`);
    } else if (typeof window._skmPrintThermalVectorHtml === 'function') {
        window._skmPrintThermalVectorHtml(html, `${reportType}-Report`);
    } else {
        const w = window.open('', '', 'width=340,height=620');
        if (w) {
            w.document.write(`<html><head><title>${reportType}-Report</title><style>@media print{@page{margin:0;} body{width:72mm;padding:2mm 3mm 4mm 8mm;font-family:'Kantumruy Pro','Battambang',sans-serif;font-weight:700;color:#000;}}</style></head><body>${html}</body></html>`);
            w.document.close();
            setTimeout(() => { w.print(); w.close(); }, 400);
        }
    }
};

window.printXReport = function() { window._skmPrintReportType('X'); };
window.printYReport = function() { window._skmPrintReportType('Y'); };
window.printZReport = function() { window._skmPrintReportType('Z'); };

// ==========================================
// 20. UI/UX PATCHES & BUG FIXES (Import/Export UI & PIN Pad)
// ==========================================
(function applyGlobalFixes() {
    const styleFix = document.createElement('style');
    styleFix.innerHTML = `
        #inventoryExcelAction {
            display: inline-flex !important;
            flex-direction: row !important;
            flex-wrap: wrap !important;
            gap: 8px !important;
            width: auto !important;
            padding: 0 !important;
        }
        #inventoryExcelAction button {
            flex: 0 0 auto !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 6px !important;
            padding: 8px 14px !important;
            white-space: nowrap !important;
            position: relative !important;
            overflow: hidden !important;
            min-width: auto !important;
            border-radius: 8px !important;
        }
        @media (max-width: 640px) {
            #inventoryExcelAction { width: 100% !important; }
            #inventoryExcelAction button { flex: 1 !important; }
            #inventoryActionButtonsGroup #btnAddNewProduct { width: 100% !important; justify-content: center !important; }
        }
        #inventoryExcelAction button img,
        #inventoryExcelAction button i,
        #inventoryExcelAction button svg {
            position: static !important;
            left: auto !important;
            right: auto !important;
            top: auto !important;
            margin: 0 !important;
            transform: none !important;
            display: block !important;
        }
    `;
    document.head.appendChild(styleFix);

    const fixPinInputs = () => {
        const pinInputs = document.querySelectorAll('input[type="password"], input[id*="pin" i], input[id*="Pin" i]');
        pinInputs.forEach(input => {
            input.setAttribute('autocomplete', 'new-password');
            input.setAttribute('spellcheck', 'false');
        });
    };

    let lastClickTime = 0;
    document.addEventListener('click', function(e) {
        const btn = e.target.closest('button');
        if (btn && btn.innerText) {
            let txt = btn.innerText.trim();
            if (txt.length === 1 || txt === 'X' || txt === '⌫' || txt.includes('Del')) {
                const now = Date.now();
                if (now - lastClickTime < 50) { 
                    e.preventDefault();
                    e.stopPropagation();
                    return false;
                }
                lastClickTime = now;
            }
        }
    }, true);

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', fixPinInputs);
    } else {
        fixPinInputs();
    }
})();

// ==========================================
// 🌟 មុខងារកាត់ស្តុកផ្ទាល់ពី Cloud (ការពារស្តុកជាន់គ្នា ១០០% - Single Atomic Path)
// ==========================================
window.realtimeCloudDeduct = async function(soldItems, invoiceId = null) {
    if (!window.supabaseClient || !navigator.onLine || !Array.isArray(soldItems)) return;
    window.__skmDeductedInvoices = window.__skmDeductedInvoices || new Set();
    if (invoiceId && window.__skmDeductedInvoices.has(invoiceId)) {
        console.log("🛡️ ទប់ស្កាត់ការកាត់ស្តុកជាន់គ្នាសម្រាប់វិក្កយបត្រ:", invoiceId);
        return;
    }
    if (invoiceId) window.__skmDeductedInvoices.add(invoiceId);

    const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
    
    try {
        for (let item of soldItems) {
            let targetId = (item.skmVariantMeta && item.skmVariantMeta.parentId) || (item.skmBundleMeta && item.skmBundleMeta.parentId) || item.id;
            let mult = (item.skmBundleMeta && parseInt(item.skmBundleMeta.deductQty)) || (item.skmVariantMeta && parseInt(item.skmVariantMeta.deductQty)) || 1;
            let soldQty = parseInt(item.cartQty || item.qty || 1) * Math.max(1, mult);
            const { error: rpcError } = await window.supabaseClient.rpc('deduct_stock_safely', {
                p_product_id: targetId,
                p_branch_id: branchId,
                deduct_qty: soldQty
            });

            if (rpcError) {
                let { data: cloudData } = await window.supabaseClient
                    .from('pos_products')
                    .select('qty')
                    .eq('id', targetId)
                    .eq('branch_id', branchId)
                    .maybeSingle();
                    
                if (cloudData) {
                    let currentCloudQty = parseInt(cloudData.qty) || 0;
                    let newQty = Math.max(0, currentCloudQty - soldQty);
                    await window.supabaseClient
                        .from('pos_products')
                        .update({ qty: newQty })
                        .eq('id', targetId)
                        .eq('branch_id', branchId);
                    let localItem = (window.inventory || []).find(i => String(i.id) === String(targetId));
                    if (localItem) localItem.qty = newQty;
                }
            }
        }
        
        window.SKM.safeSetItem(window.getBranchKey('inv_pro'), JSON.stringify(window.inventory));
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
        
    } catch (err) {
        console.error("Cloud Deduction Error:", err);
    }
};

window.updateReceiptDropdownOptions = function() {
    const select = document.getElementById('setReceiptSize');
    if (!select) return;

    select.innerHTML = `
        <option value="80mm">📄 ខ្នាត 80mm (ម៉ាស៊ីនព្រីនធំស្តង់ដារ)</option>
        <option value="58mm">🧾 ខ្នាត 57x40mm / 58mm (ម៉ាស៊ីនព្រីនតូច)</option>
        <option value="A4">📋 ខ្នាតក្រដាសធម្មតា A4 (វិក្កយបត្រធំ)</option>
        <option value="custom">⚙️ សរសេរទំហំខ្លួនឯងតាមចិត្ត (Custom)</option>
    `;

    if (window.sysSettings && Array.isArray(window.sysSettings.customPrinterPresets)) {
        window.sysSettings.customPrinterPresets.forEach(preset => {
            if (preset && preset.id) {
                const opt = document.createElement('option');
                opt.value = preset.id;
                opt.text = `🖨️ ${preset.name || 'Custom Preset'} (${preset.paperMm}mm | ${preset.downloadWidthPx}px)`;
                select.appendChild(opt);
            }
        });
    }

    if (window.sysSettings && window.sysSettings.receiptSize) {
        select.value = window.sysSettings.receiptSize;
    }
};

window.addEventListener('DOMContentLoaded', () => {
    setTimeout(window.updateReceiptDropdownOptions, 500);
});
window.addEventListener('visibilitychange', function() {
    if (!document.hidden) setTimeout(window.updateReceiptDropdownOptions, 500);
});


// ==========================================
// 21. MOBILE-FIRST BULLETPROOF INVOICE PNG EXPORT ENGINE (v12.19)
// Fixes: CORS Tainted Canvas (Supabase/QR URLs), Mobile Scroll Clipping,
// Mobile Canvas OOM, Android/iOS/WebView Download Block & Native Share API
// ==========================================
window._skmEnsureHtml2Canvas = function() {
    if (typeof window.html2canvas === 'function') return Promise.resolve(window.html2canvas);
    const urls = [
        'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
        'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'
    ];
    return new Promise((resolve, reject) => {
        let idx = 0;
        const tryNext = () => {
            if (typeof window.html2canvas === 'function') return resolve(window.html2canvas);
            if (idx >= urls.length) return reject(new Error('មិនអាចផ្ទុកបណ្ណាល័យ html2canvas បានទេ'));
            const sc = document.createElement('script');
            sc.src = urls[idx++];
            sc.async = true;
            sc.onload = () => {
                if (typeof window.html2canvas === 'function') resolve(window.html2canvas);
                else tryNext();
            };
            sc.onerror = tryNext;
            document.head.appendChild(sc);
        };
        tryNext();
    });
};

window.__skmInlineImgCache = window.__skmInlineImgCache || {};

window._skmInlineImageForCanvas = async function(imgEl) {
    const src = imgEl ? (imgEl.getAttribute('src') || imgEl.src || '').trim() : '';
    if (!src || src.startsWith('data:') || src.startsWith('blob:')) return true;
    const cs = window.getComputedStyle(imgEl);
    if (cs.display === 'none' || cs.visibility === 'hidden') return true;

    if (window.__skmInlineImgCache[src]) {
        imgEl.removeAttribute('crossorigin');
        imgEl.src = window.__skmInlineImgCache[src];
        return true;
    }

    const withTimeout = (p, ms = 1800) => Promise.race([
        p,
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))
    ]);

    // Method A: Fetch with CORS -> DataURL (works for Supabase Storage & api.qrserver.com)
    try {
        const resp = await withTimeout(fetch(src, { mode: 'cors', credentials: 'omit' }), 1800);
        if (resp && resp.ok) {
            const blob = await resp.blob();
            const dataUrl = await new Promise((res, rej) => {
                const fr = new FileReader();
                fr.onload = () => res(fr.result);
                fr.onerror = rej;
                fr.readAsDataURL(blob);
            });
            if (dataUrl) {
                window.__skmInlineImgCache[src] = dataUrl;
                imgEl.removeAttribute('crossorigin');
                imgEl.src = dataUrl;
                return true;
            }
        }
    } catch (_) {}

    // Method B: Fresh Image with crossOrigin="anonymous" + cache-bust -> temp canvas
    try {
        const sep = src.includes('?') ? '&' : '?';
        const dataUrl = await withTimeout(new Promise((res, rej) => {
            const im = new Image();
            im.crossOrigin = 'anonymous';
            im.onload = () => {
                try {
                    const c = document.createElement('canvas');
                    c.width = im.naturalWidth || im.width || 200;
                    c.height = im.naturalHeight || im.height || 200;
                    c.getContext('2d').drawImage(im, 0, 0);
                    res(c.toDataURL('image/png'));
                } catch (err) { rej(err); }
            };
            im.onerror = rej;
            im.src = src + sep + '_skmcors=' + Date.now();
        }), 1800);
        if (dataUrl) {
            window.__skmInlineImgCache[src] = dataUrl;
            imgEl.removeAttribute('crossorigin');
            imgEl.src = dataUrl;
            return true;
        }
    } catch (_) {}

    // Fallback: Hide un-exportable third-party image in clone so canvas NEVER taints/crashes
    imgEl.style.display = 'none';
    return false;
};

window._skmTriggerBlobDownload = function(blob, dataUrl, fileName) {
    try {
        // Native Android APK Bridge if present
        if (window.SKMAndroidBridge && typeof window.SKMAndroidBridge.saveBase64Image === 'function') {
            window.SKMAndroidBridge.saveBase64Image(dataUrl, fileName);
            return true;
        }
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = fileName;
        a.rel = 'noopener';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
            a.remove();
            try { URL.revokeObjectURL(blobUrl); } catch (_) {}
        }, 15000);
        return true;
    } catch (err) {
        console.warn('Blob download fallback:', err);
        return false;
    }
};

window._skmOpenMobilePngSaveModal = function(blob, dataUrl, fileName) {
    let modal = document.getElementById('skmMobilePngSaveModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'skmMobilePngSaveModal';
        modal.style.cssText = 'position:fixed; inset:0; z-index:1000010; background:rgba(15,23,42,0.82); backdrop-filter:blur(6px); display:flex; align-items:center; justify-content:center; padding:14px;';
        modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
        modal.innerHTML = `
            <div style="background:var(--bg-card,#ffffff); color:var(--text-main,#0f172a); width:100%; max-width:430px; max-height:92vh; border-radius:18px; overflow:hidden; display:flex; flex-direction:column; box-shadow:0 24px 60px rgba(0,0,0,0.45); border:1px solid var(--border,#cbd5e1);">
                <div style="padding:13px 16px; border-bottom:1px solid var(--border,#e2e8f0); display:flex; align-items:center; justify-content:space-between;">
                    <strong style="font-size:15px;">🖼️ រូបវិក្កយបត្រ (PNG)</strong>
                    <button type="button" onclick="document.getElementById('skmMobilePngSaveModal').style.display='none'" style="border:none; background:rgba(148,163,184,0.2); color:inherit; width:32px; height:32px; border-radius:50%; font-size:16px; font-weight:800; cursor:pointer;">✕</button>
                </div>
                <div style="padding:14px; overflow-y:auto; flex:1; text-align:center; background:#cbd5e1;">
                    <img id="skmMobilePngImg" src="" alt="Invoice PNG" style="max-width:100%; height:auto; border-radius:10px; box-shadow:0 8px 24px rgba(0,0,0,0.22); background:#fff; display:block; margin:0 auto; -webkit-touch-callout:default;">
                    <div style="margin-top:10px; font-size:12px; color:#1e293b; font-weight:700; background:rgba(255,255,255,0.88); padding:8px 10px; border-radius:10px;">
                        💡 <b>គន្លឹះលើទូរស័ព្ទ៖</b> ចុចប៊ូតុង <b>«ចែករំលែក / រក្សាទុក»</b> ខាងក្រោម ឬ <b>ចុចសង្កត់លើរូបភាព ➔ ទាញយករូបភាព (Save Image)</b>
                    </div>
                </div>
                <div style="padding:12px 14px; border-top:1px solid var(--border,#e2e8f0); display:flex; flex-direction:column; gap:8px;">
                    <button type="button" id="skmMobilePngShareBtn" class="btn btn-success" style="width:100%; padding:12px; font-size:14px; font-weight:800; justify-content:center;">📤 ចែករំលែក / រក្សាទុកចូលទូរស័ព្ទ (Share / Save)</button>
                    <div style="display:flex; gap:8px;">
                        <button type="button" id="skmMobilePngDlBtn" class="btn btn-primary" style="flex:1.4; padding:10px; font-size:13px; justify-content:center;">⬇️ ទាញយក PNG</button>
                        <button type="button" class="btn btn-outline" style="flex:1; padding:10px; font-size:13px; justify-content:center;" onclick="document.getElementById('skmMobilePngSaveModal').style.display='none'">បិទ</button>
                    </div>
                </div>
            </div>`;
        document.body.appendChild(modal);
    }

    window.__skmLastPngExport = { blob, dataUrl, fileName };
    const imgEl = document.getElementById('skmMobilePngImg');
    if (imgEl) imgEl.src = dataUrl;

    const shareBtn = document.getElementById('skmMobilePngShareBtn');
    const canShareFiles = Boolean(navigator.share && typeof File === 'function' && (!navigator.canShare || (() => {
        try { return navigator.canShare({ files: [new File([blob], fileName, { type: 'image/png' })] }); } catch (_) { return false; }
    })()));

    if (shareBtn) {
        shareBtn.style.display = canShareFiles ? 'flex' : 'none';
        shareBtn.onclick = async () => {
            const cur = window.__skmLastPngExport;
            if (!cur) return;
            try {
                const file = new File([cur.blob], cur.fileName, { type: 'image/png' });
                await navigator.share({ files: [file], title: cur.fileName });
            } catch (e) {
                if (e && e.name !== 'AbortError' && typeof window.showToast === 'function') {
                    window.showToast('💡 សូមចុចសង្កត់លើរូបភាព ➔ ទាញយករូបភាព!', false);
                }
            }
        };
    }

    const dlBtn = document.getElementById('skmMobilePngDlBtn');
    if (dlBtn) {
        dlBtn.onclick = () => {
            const cur = window.__skmLastPngExport;
            if (!cur) return;
            window._skmTriggerBlobDownload(cur.blob, cur.dataUrl, cur.fileName);
            if (typeof window.showToast === 'function') window.showToast('⬇️ កំពុងទាញយក ' + cur.fileName);
        };
    }

    modal.style.display = 'flex';
};

window.downloadInvoicePNG = async function() {
    const captureArea = document.getElementById('invoiceCaptureArea');
    if (!captureArea) {
        if (typeof window.showToast === 'function') window.showToast('❌ រកមិនឃើញផ្ទាំងវិក្កយបត្រទេ!', true);
        return;
    }

    if (typeof window.showToast === 'function') window.showToast('⏳ កំពុងបង្កើតរូបភាពវិក្កយបត្រ PNG...');

    let offscreenHost = null;
    try {
        const h2c = await window._skmEnsureHtml2Canvas();
        if (document.fonts && document.fonts.ready) {
            try { await document.fonts.ready; } catch (_) {}
        }

        const cfg = (typeof window.getActiveReceiptConfig === 'function')
            ? window.getActiveReceiptConfig()
            : { downloadWidthPx: 380, downloadScale: 2, fontPx: 12 };

        const isMobileDevice = /Android|iPhone|iPad|iPod|Mobile|wv/i.test(navigator.userAgent || '')
            || (window.innerWidth <= 820 && ('ontouchstart' in window || navigator.maxTouchPoints > 0));

        const isA4Mode = cfg.mode === 'A4' || (parseFloat(cfg.paperMm) || 80) >= 150;
        const targetWidth = Math.max(260, Math.min(parseInt(cfg.downloadWidthPx) || (isA4Mode ? 760 : 380), isA4Mode ? 960 : (isMobileDevice ? 480 : 900)));
        let safeScale = parseInt(cfg.downloadScale) || 2;
        if (isMobileDevice) safeScale = Math.min(safeScale, 2);

        if (typeof window._skmEnsureThermalReceiptResetCss === 'function') window._skmEnsureThermalReceiptResetCss();
        // Clone offscreen so mobile scroll containers & narrow viewports NEVER clip the receipt!
        offscreenHost = document.createElement('div');
        if (!isA4Mode) offscreenHost.className = 'skm-thermal-receipt-root';
        const hostPad = isA4Mode ? 28 : 18;
        offscreenHost.style.cssText = `position:fixed; left:-99999px; top:0; width:${targetWidth}px; background:#ffffff; color:#000000; padding:${hostPad}px; box-sizing:border-box; z-index:-1;`;
        const hideId = Boolean(typeof window.isHideReceiptIdentityAllowed === 'function' && window.isHideReceiptIdentityAllowed() && window.__skmViewHideIdentity === true);
        const curInvObj = (typeof window._skmFindCurrentViewingInvoice === 'function') ? window._skmFindCurrentViewingInvoice() : null;
        let clone = null;
        if (isA4Mode && curInvObj && typeof window._skmBuildFormalA4InvoiceHTML === 'function') {
            clone = document.createElement('div');
            clone.style.cssText = 'width:100%; background:#ffffff; color:#000000;';
            clone.innerHTML = window._skmBuildFormalA4InvoiceHTML(curInvObj, { hideIdentity: hideId });
            offscreenHost.appendChild(clone);
            document.body.appendChild(offscreenHost);
        } else if (!isA4Mode && curInvObj && typeof window._skmBuildPngStyledReceiptHTML === 'function') {
            clone = document.createElement('div');
            clone.style.cssText = 'width:100%; background:#ffffff; color:#000000;';
            clone.innerHTML = window._skmBuildPngStyledReceiptHTML(curInvObj, { hideIdentity: hideId });
            offscreenHost.appendChild(clone);
            document.body.appendChild(offscreenHost);
        } else {
            clone = captureArea.cloneNode(true);
            clone.removeAttribute('id');
            clone.style.cssText = 'width:100%; max-width:100%; background:#ffffff !important; color:#000000 !important; border:none !important; box-shadow:none !important; padding:0 !important; margin:0 !important; overflow:visible !important;';
            offscreenHost.appendChild(clone);
            document.body.appendChild(offscreenHost);
            if (typeof window._skmScaleReceiptDomForConfig === 'function') {
                window._skmScaleReceiptDomForConfig(clone, cfg);
            } else {
                clone.querySelectorAll('*').forEach(el => { if (el.tagName !== 'IMG') el.style.color = '#000000'; });
            }
        }

        // Pre-inline all external images (Supabase Logo, QR Code, Dynamic KHQR) to eliminate CORS tainted canvas
        const imgs = Array.from(clone.querySelectorAll('img'));
        await Promise.all(imgs.map(im => window._skmInlineImageForCanvas(im)));

        // Clamp canvas scale if receipt is very tall so mobile browsers never crash with OOM
        const estHeight = offscreenHost.scrollHeight || 600;
        if (estHeight * safeScale > 4000) {
            safeScale = Math.max(1, Math.floor((4000 / estHeight) * 10) / 10);
        }

        const canvas = await h2c(offscreenHost, {
            backgroundColor: '#ffffff',
            scale: safeScale,
            useCORS: true,
            allowTaint: false,
            logging: false,
            width: targetWidth,
            height: estHeight,
            windowWidth: targetWidth,
            scrollX: 0,
            scrollY: 0
        });

        const invIdTxt = (document.getElementById('viewInvoiceIdDisplay')?.innerText || '')
            .replace(/[^a-zA-Z0-9_-]/g, '')
            .slice(-24) || String(Date.now());
        const fileName = `SKM_Receipt_${invIdTxt}.png`;

        const dataUrl = canvas.toDataURL('image/png');
        const blob = await new Promise((resolve) => {
            if (canvas.toBlob) {
                canvas.toBlob((b) => resolve(b), 'image/png');
            } else {
                resolve(null);
            }
        }) || await (await fetch(dataUrl)).blob();

        if (isMobileDevice) {
            // Try direct download + always open Mobile Preview/Share Modal (100% reliable on Android/iOS/WebView)
            window._skmTriggerBlobDownload(blob, dataUrl, fileName);
            window._skmOpenMobilePngSaveModal(blob, dataUrl, fileName);
            if (typeof window.showToast === 'function') window.showToast('✅ បង្កើតរូប PNG រួចរាល់ — អាចចែករំលែក ឬរក្សាទុកបានភ្លាម!');
        } else {
            const ok = window._skmTriggerBlobDownload(blob, dataUrl, fileName);
            if (!ok) window._skmOpenMobilePngSaveModal(blob, dataUrl, fileName);
            else if (typeof window.showToast === 'function') window.showToast('✅ ទាញយករូបវិក្កយបត្រ PNG ជោគជ័យ!');
        }
    } catch (err) {
        console.error('[SKM PNG Export Error]', err);
        if (typeof window.showToast === 'function') {
            window.showToast('❌ មិនអាចបង្កើតរូប PNG បានទេ៖ ' + (err?.message || 'Error'), true);
        }
    } finally {
        if (offscreenHost && offscreenHost.parentNode) {
            offscreenHost.parentNode.removeChild(offscreenHost);
        }
    }
};


// ==========================================
// 22. AUTO & MANUAL PHARMACY EXPIRY TELEGRAM ALERT (v12.21)
// Sends daily DD/MM/YYYY summary of Expired & Near-Expiry items to Owner Telegram
// ==========================================
window.sendExpiryTelegramAlert = async function(isAuto = false) {
    try {
        const sys = window.sysSettings || {};
        const pf = sys.proFeatures || {};
        if (sys.expiry === false) return false;
        if (isAuto && !(pf.pharmacyPro === true || pf.expiryAlerts === true)) return false;

        const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
        const todayIso = new Date().toISOString().slice(0, 10);
        const autoGuardKey = `ks2_${branchId}_expiry_tg_last_date`;
        if (isAuto && localStorage.getItem(autoGuardKey) === todayIso) return false;

        const botToken = String(sys.orderTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
        const chatId = String(sys.antiFraudTelegramChatId || sys.orderTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
        if (!botToken || !chatId) {
            if (!isAuto && typeof window.showToast === 'function') {
                window.showToast('⚠️ សូមដាក់ Bot Token និង Chat ID ក្នុងការកំណត់ហាងជាមុនសិន!', true);
            }
            return false;
        }
        if (!navigator.onLine) {
            if (!isAuto && typeof window.showToast === 'function') window.showToast('⚠️ គ្មានអ៊ីនធឺណិតទេ!', true);
            return false;
        }

        const warnDays = Math.max(1, parseInt(sys.expiryWarnDays) || 30);
        const nowMs = Date.now();
        const expiredList = [];
        const nearList = [];

        (window.inventory || []).forEach(p => {
            if (!p || !p.expiry) return;
            const dObj = new Date(p.expiry);
            if (isNaN(dObj.getTime())) return;
            const expEndMs = new Date(p.expiry + 'T23:59:59').getTime();
            const diffDays = Math.ceil((expEndMs - nowMs) / 86400000);
            if (diffDays < 0) expiredList.push({ p, diffDays });
            else if (diffDays <= warnDays) nearList.push({ p, diffDays });
        });

        expiredList.sort((a, b) => a.diffDays - b.diffDays);
        nearList.sort((a, b) => a.diffDays - b.diffDays);

        if (expiredList.length === 0 && nearList.length === 0) {
            if (!isAuto && typeof window.showToast === 'function') {
                window.showToast('✅ គ្មានថ្នាំ ឬទំនិញផុតកំណត់ ឬជិតផុតកំណត់ទេ!');
            }
            return false;
        }

        const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>]/g, t => ({ '&':'&amp;','<':'&lt;','>':'&gt;' }[t]));
        const fmt = (d) => (typeof window.formatDateDMY === 'function' ? window.formatDateDMY(d) : d);
        const shopTitle = window.shopName || branchId;

        const lines = [
            `🚨 <b>របាយការណ៍ដាស់តឿនទំនិញផុតកំណត់ (${escHtml(shopTitle)})</b>`,
            `📅 កាលបរិច្ឆេទ៖ <b>${fmt(new Date())}</b> | កម្រិតដាស់តឿន៖ ≤ ${warnDays} ថ្ងៃ`,
            `❌ ផុតកំណត់ហើយ៖ <b>${expiredList.length} មុខ</b> | ⚠️ ជិតផុតកំណត់៖ <b>${nearList.length} មុខ</b>`,
            `──────────────`
        ];

        if (expiredList.length > 0) {
            lines.push(`<b>❌ ផុតកំណត់ហើយ (ហាមលក់)៖</b>`);
            expiredList.slice(0, 15).forEach(({ p, diffDays }, idx) => {
                lines.push(`${idx + 1}. <b>${escHtml(p.name)}</b> — ${fmt(p.expiry)} (ហួស ${Math.abs(diffDays)} ថ្ងៃ | ស្តុក: ${p.qty || 0})`);
            });
            if (expiredList.length > 15) lines.push(`... និង ${expiredList.length - 15} មុខទៀត`);
        }

        if (nearList.length > 0) {
            lines.push(``);
            lines.push(`<b>⚠️ ជិតផុតកំណត់ (≤ ${warnDays} ថ្ងៃ)៖</b>`);
            nearList.slice(0, 15).forEach(({ p, diffDays }, idx) => {
                lines.push(`${idx + 1}. <b>${escHtml(p.name)}</b> — ${fmt(p.expiry)} (សល់ ${diffDays} ថ្ងៃ | ស្តុក: ${p.qty || 0})`);
            });
            if (nearList.length > 15) lines.push(`... និង ${nearList.length - 15} មុខទៀត`);
        }

        const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text: lines.join('\n'), parse_mode: 'HTML' })
        });
        const resJson = await resp.json().catch(() => ({}));
        if (resp.ok && resJson.ok) {
            localStorage.setItem(autoGuardKey, todayIso);
            if (!isAuto && typeof window.showToast === 'function') {
                window.showToast(`📲 ផ្ញើរបាយការណ៍ផុតកំណត់ (${expiredList.length + nearList.length} មុខ) ចូល Telegram ជោគជ័យ!`);
            }
            return true;
        } else if (!isAuto && typeof window.showToast === 'function') {
            window.showToast('❌ Telegram Error: ' + (resJson.description || 'Check Bot Token / Chat ID'), true);
        }
        return false;
    } catch (err) {
        console.warn('Expiry Telegram Alert error:', err);
        if (!isAuto && typeof window.showToast === 'function') window.showToast('❌ ផ្ញើ Telegram បរាជ័យ!', true);
        return false;
    }
};


// ==========================================
// 23. FORMAL BOXED A4 INVOICE + THERMAL PNG PRINT ENGINE (v12.36)
// - A4 Mode: Executive Boxed Table (ល.រ, បរិយាយ, ចំនួន, តម្លៃរាយ, សរុប — NO Expire Date),
//   Boxed Summary (សរុបរង / បញ្ចុះតម្លៃ / ត្រូវបង់ / ទូទាត់), 3 Signatures,
//   AND Crisp Vector Multi-Page Print (thead repeats on Page 2+, ZERO cut-in-half rows!)
// - Thermal 80mm / 58mm Mode: Print-Exact-Like-PNG (Crisp Khmer & QR)
// ==========================================

// ==========================================
// 🕶️ HIDE LOGO & SHOP IDENTITY ON PRINT / PNG (v12.57 — Admin Settings Tab 8 Default OFF)
// ==========================================
window.__skmHideReceiptIdentity = false;
window.__skmViewHideIdentity = false;

window.isHideReceiptIdentityAllowed = function() {
    return Boolean(window.sysSettings && window.sysSettings.allowHideReceiptIdentity === true);
};

window.syncHideIdentityVisibility = function() {
    const allowed = window.isHideReceiptIdentityAllowed();
    const posRow = document.getElementById('posCartHideIdentityRow');
    const chkRow = document.getElementById('checkoutHideIdentityRow');
    const viewBar = document.getElementById('viewInvoiceHideIdentityBar');
    if (posRow) posRow.style.display = allowed ? 'flex' : 'none';
    if (chkRow) chkRow.style.display = allowed ? 'flex' : 'none';
    if (viewBar) viewBar.style.display = allowed ? 'flex' : 'none';
    if (!allowed) {
        window.__skmHideReceiptIdentity = false;
        window.__skmViewHideIdentity = false;
        ['chkPosHideIdentity', 'chkCheckoutHideIdentity', 'chkViewHideIdentity'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.checked = false;
        });
    }
};

window.syncHideIdentityToggles = function(checked) {
    const val = Boolean(window.isHideReceiptIdentityAllowed() && checked);
    window.__skmHideReceiptIdentity = val;
    const posChk = document.getElementById('chkPosHideIdentity');
    const modalChk = document.getElementById('chkCheckoutHideIdentity');
    if (posChk && posChk.checked !== val) posChk.checked = val;
    if (modalChk && modalChk.checked !== val) modalChk.checked = val;
};

window._skmRenderViewInvoiceModalPreview = function() {
    try {
        const cfg = (typeof window.getActiveReceiptConfig === 'function') ? window.getActiveReceiptConfig() : {};
        const isA4 = cfg.mode === 'A4' || (parseFloat(cfg.paperMm) || 80) >= 150;
        const hideId = Boolean(window.isHideReceiptIdentityAllowed() && window.__skmViewHideIdentity === true);
        const modalBox = document.querySelector('#invoiceViewModal .modal');
        const capArea = document.getElementById('invoiceCaptureArea');
        const legacyHdr = capArea ? capArea.firstElementChild : null;
        const viewContent = document.getElementById('invoiceViewContent');
        const inv = window._skmFindCurrentViewingInvoice();

        const badge = document.getElementById('viewHideIdentityBadge');
        if (badge) {
            badge.textContent = hideId ? '🕶️ កំពុងលាក់ Logo & អត្តសញ្ញាណ' : 'បង្ហាញធម្មតា';
            badge.style.background = hideId ? 'rgba(16,185,129,0.22)' : 'rgba(148,163,184,0.22)';
            badge.style.color = hideId ? '#34d399' : '#cbd5e1';
        }

        if (inv && viewContent) {
            if (isA4) {
                if (modalBox) { modalBox.style.maxWidth = '880px'; modalBox.style.width = '96%'; }
                if (capArea) capArea.classList.add('skm-a4-mode');
                if (legacyHdr && legacyHdr.id !== 'invoiceViewContent') legacyHdr.style.display = 'none';
                viewContent.innerHTML = window._skmBuildFormalA4InvoiceHTML(inv, { hideIdentity: hideId });
            } else {
                if (modalBox) { modalBox.style.maxWidth = '500px'; modalBox.style.width = ''; }
                if (capArea) capArea.classList.remove('skm-a4-mode');
                if (hideId) {
                    if (legacyHdr && legacyHdr.id !== 'invoiceViewContent') legacyHdr.style.display = 'none';
                    viewContent.innerHTML = window._skmBuildPngStyledReceiptHTML(inv, { hideIdentity: true });
                } else {
                    if (legacyHdr && legacyHdr.id !== 'invoiceViewContent') legacyHdr.style.display = '';
                    viewContent.innerHTML = window._skmBuildPngStyledReceiptHTML(inv, { hideIdentity: false });
                    if (legacyHdr && legacyHdr.id !== 'invoiceViewContent') legacyHdr.style.display = 'none';
                }
            }
        } else if (capArea && legacyHdr && legacyHdr.id !== 'invoiceViewContent') {
            if (modalBox) { modalBox.style.maxWidth = '500px'; modalBox.style.width = ''; }
            capArea.classList.remove('skm-a4-mode');
            legacyHdr.style.display = '';
            const lImg = document.getElementById('viewInvoiceLogo');
            const sNm = document.getElementById('viewShopName');
            const sCt = document.getElementById('viewShopContact');
            if (lImg) lImg.style.display = hideId ? 'none' : (lImg.src ? 'block' : 'none');
            if (sNm) sNm.style.display = hideId ? 'none' : '';
            if (sCt) sCt.style.display = hideId ? 'none' : '';
        }
    } catch (err) {
        console.warn('[SKM View Preview Render]', err);
    }
};

window.toggleViewInvoiceHideIdentity = function(checked) {
    window.__skmViewHideIdentity = Boolean(window.isHideReceiptIdentityAllowed() && checked);
    window._skmRenderViewInvoiceModalPreview();
};

window._skmFindCurrentViewingInvoice = function() {
    const invs = Array.isArray(window.invoices) ? window.invoices : [];
    if (window.__skmViewingInvoiceId) {
        const direct = invs.find(i => i && (String(i.id) === String(window.__skmViewingInvoiceId) || String(i.invoiceNo) === String(window.__skmViewingInvoiceId)));
        if (direct) return direct;
    }
    const rawIdTxt = (document.getElementById('viewInvoiceIdDisplay')?.innerText || '').trim();
    if (rawIdTxt) {
        const cleaned = rawIdTxt.replace(/^.*?(?:លេខវិក្កយបត្រ|Invoice|ID|No\.?)\s*[:#]?\s*/i, '').trim();
        const found = invs.find(i => i && (String(i.id) === cleaned || String(i.invoiceNo) === cleaned || rawIdTxt.includes(String(i.id || ''))));
        if (found) return found;
    }
    return null;
};

window._skmFormatA4InvoiceDate = function(inv) {
    const ts = parseInt(inv && inv.timestamp) || 0;
    if (ts > 0) {
        const d = new Date(ts);
        if (!isNaN(d.getTime())) {
            const dd = String(d.getDate()).padStart(2, '0');
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const yyyy = d.getFullYear();
            let hrs = d.getHours();
            const ampm = hrs >= 12 ? 'PM' : 'AM';
            hrs = hrs % 12 || 12;
            const mins = String(d.getMinutes()).padStart(2, '0');
            return `${dd}/${mm}/${yyyy} • ${String(hrs).padStart(2, '0')}:${mins} ${ampm}`;
        }
    }
    return (inv && inv.date) || (typeof window.fDate === 'function' ? window.fDate() : new Date().toLocaleString('km-KH'));
};

window._skmBuildFormalA4InvoiceHTML = function(inv, opts = {}) {
    const hideIdentity = Boolean(opts && opts.hideIdentity === true);
    const esc = (typeof window.escapeHTML === 'function')
        ? window.escapeHTML
        : (s) => String(s == null ? '' : s).replace(/[&<>'"]/g, t => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;' }[t]));
    const fM = (typeof window.fMoney === 'function')
        ? window.fMoney
        : (n) => '$' + (parseFloat(n) || 0).toFixed(2);
    const cfg = (typeof window.getActiveReceiptConfig === 'function')
        ? window.getActiveReceiptConfig()
        : { mode: 'A4', paperMm: 210, bodyMm: 190, padMm: 10, fontPx: 16, titlePx: 26, logoPx: 88, qrPx: 108 };

    const fontPx = Math.max(12, Math.min(28, parseInt(cfg.fontPx) || 16));
    const titlePx = Math.max(18, Math.min(42, parseInt(cfg.titlePx) || 26));
    const logoPx = Math.max(52, Math.min(116, parseInt(cfg.logoPx) || 82));
    const qrPx = Math.max(78, Math.min(140, parseInt(cfg.qrPx) || 100));
    const metaPx = Math.max(12, fontPx - 2);
    const subPx = Math.max(10, fontPx - 4);
    const itemRowPx = Math.min(30, fontPx + 3);
    const itemNamePx = Math.min(32, fontPx + 4);
    const unitPriceCss = "color:#111827; font-weight:600; font-variant-numeric:tabular-nums;";
    const amtPriceCss = "color:#000000; font-weight:700; font-variant-numeric:tabular-nums;";

    const status = String(inv.status || 'unpaid').toLowerCase();
    const docKm = status === 'paid' ? 'វិក្កយបត្រ / បង្កាន់ដៃ' : (status === 'preorder' ? 'បង្កាន់ដៃកក់ប្រាក់' : 'វិក្កយបត្រ');
    const docEn = status === 'paid' ? 'INVOICE / RECEIPT' : (status === 'preorder' ? 'PRE-ORDER RECEIPT' : 'INVOICE');

    const pillStyle = status === 'paid'
        ? 'background:#ecfdf5; color:#047857; border:1px solid #6ee7b7;'
        : (status === 'preorder'
            ? 'background:#f5f3ff; color:#6d28d9; border:1px solid #c4b5fd;'
            : 'background:#fffbeb; color:#b45309; border:1px solid #fcd34d;');
    const pillLabel = status === 'paid'
        ? ''
        : (status === 'preorder' ? '● កក់មុន • PRE-ORDER' : '● រង់ចាំទូទាត់ • UNPAID');

    const shopNm = window.shopName || 'SKM INTEGRATE';
    const shopPh = window.shopPhone || '';
    const shopAddr = window.shopAddress || '';
    const custName = inv.customerName || inv.customer || 'អតិថិជនទូទៅ';
    const custPhone = inv.customerPhone || inv.phone || '-';
    const sellerName = inv.seller || 'Admin';
    const invDate = window._skmFormatA4InvoiceDate(inv);
    const invId = inv.id || inv.invoiceNo || '';
    const rate = parseFloat(inv.rate || window.cartRate || window.sysSettings?.exchangeRate || 4000) || 4000;

    let logoHtml = '';
    if (window.shopLogo) {
        const shape = window.sysSettings?.logoShape || 'circle';
        const scale = parseFloat(window.sysSettings?.logoScale) || 1;
        const radius = shape === 'circle' ? '50%' : '12px';
        const fit = shape === 'circle' ? 'cover' : 'contain';
        logoHtml = `<div style="width:${logoPx}px; height:${logoPx}px; flex-shrink:0; border-radius:${radius}; overflow:hidden; border:1px solid #e2e8f0; background:#ffffff; padding:3px; display:flex; align-items:center; justify-content:center; box-shadow:0 2px 8px rgba(15,23,42,0.06);">
            <img crossorigin="anonymous" src="${window.shopLogo}" style="width:100%; height:100%; object-fit:${fit}; border-radius:${radius}; transform:scale(${scale}); display:block;">
        </div>`;
    }

    const items = Array.isArray(inv.items) ? inv.items.filter(Boolean) : [];
    let itemsSubtotalUsd = 0;
    let totalUnitsCount = 0;

    const rowsHtml = items.map((it, idx) => {
        const qty = parseFloat(it.cartQty !== undefined ? it.cartQty : it.qty) || 1;
        totalUnitsCount += qty;
        const unitPrice = parseFloat(it.price) || 0;
        const pRiel = parseFloat(it.riel) || 0;
        let uStr = '', lStr = '', lineUsd = 0;
        if (unitPrice > 0 || it.isCombo || it.isFoc) {
            lineUsd = unitPrice * qty;
            uStr = fM(unitPrice);
            lStr = fM(lineUsd);
        } else if (pRiel > 0) {
            lineUsd = (pRiel * qty) / rate;
            uStr = pRiel.toLocaleString() + ' ៛';
            lStr = Math.round(pRiel * qty).toLocaleString() + ' ៛';
        } else {
            uStr = fM(0);
            lStr = fM(0);
        }
        itemsSubtotalUsd += lineUsd;

        const safeName = esc(it.name || 'ទំនិញ')
            + (it.isTakeaway ? ` <span style="display:inline-block; padding:1px 6px; border-radius:4px; background:#fff7ed; color:#c2410c; border:1px solid #fed7aa; font-size:${subPx}px; font-weight:800;">ខ្ចប់</span>` : '')
            + (it.isFoc ? ` <span style="display:inline-block; padding:1px 6px; border-radius:4px; background:#ecfdf5; color:#047857; border:1px solid #a7f3d0; font-size:${subPx}px; font-weight:800;">ថែម FOC</span>` : '');
        const safeUnit = esc(it.unit || '');
        const extraLines = [
            it.serialNo ? `S/N: ${esc(it.serialNo)}` : '',
            it.kitchenNote ? `📝 ${esc(it.kitchenNote)}` : ''
        ].filter(Boolean).map(x => `<div style="font-size:${subPx}px; color:#64748b; margin-top:2px;">${x}</div>`).join('');

        const rowBg = (idx % 2 === 1) ? '#f8fafc' : '#ffffff';
        return `<tr style="background:${rowBg}; break-inside:avoid; page-break-inside:avoid;">
            <td style="border-bottom:1px solid #e2e8f0; border-right:1px solid #e2e8f0; padding:8px 6px; text-align:center; font-size:${itemRowPx}px; font-weight:600; color:#475569; vertical-align:top;">${idx + 1}</td>
            <td style="border-bottom:1px solid #e2e8f0; border-right:1px solid #e2e8f0; padding:8px 11px; text-align:left; vertical-align:top; white-space:normal; word-break:break-word;">
                <div style="font-size:${itemNamePx}px; font-weight:700; color:#0f172a; line-height:1.38;">${safeName}</div>
                ${extraLines}
            </td>
            <td style="border-bottom:1px solid #e2e8f0; border-right:1px solid #e2e8f0; padding:8px 8px; text-align:center; font-size:${itemRowPx}px; font-weight:600; color:#0f172a; vertical-align:top; white-space:nowrap;">${qty}${safeUnit ? ' ' + safeUnit : ''}</td>
            <td class="skm-ink-price" style="border-bottom:1px solid #e2e8f0; border-right:1px solid #e2e8f0; padding:8px 10px; text-align:right; font-size:${itemRowPx}px; ${unitPriceCss} vertical-align:top; white-space:nowrap;">${uStr}</td>
            <td class="skm-ink-price" style="border-bottom:1px solid #e2e8f0; padding:8px 10px; text-align:right; font-size:${itemRowPx}px; ${amtPriceCss} vertical-align:top; white-space:nowrap;">${lStr}</td>
        </tr>`;
    }).join('');

    const totalUsd = parseFloat(inv.totalAmount !== undefined ? inv.totalAmount : (inv.total || itemsSubtotalUsd)) || 0;
    const totalRiel = inv.totalRiel !== undefined ? Math.round(inv.totalRiel) : Math.round(totalUsd * rate);
    const taxRate = parseFloat(inv.taxRate) || 0;

    const rUsd = parseFloat(inv.receivedUsd) || 0;
    const rRiel = parseFloat(inv.receivedRiel) || 0;
    const cUsd = parseFloat(inv.changeUsd) || 0;
    const cRiel = parseFloat(inv.changeRiel) || 0;
    const paidUsd = status === 'paid'
        ? totalUsd
        : (parseFloat(inv.paidUsd !== undefined ? inv.paidUsd : (inv.paidAmount || 0)) || (rUsd + rRiel / rate));
    const remUsd = Math.max(0, totalUsd - paidUsd);

    let payBlockHtml = '';
    if (status === 'paid') {
        const recvTxt = (rUsd > 0 || rRiel > 0)
            ? [rUsd > 0 ? fM(rUsd) : '', rRiel > 0 ? Math.round(rRiel).toLocaleString() + ' ៛' : ''].filter(Boolean).join(' + ')
            : fM(totalUsd);
        payBlockHtml += `<div style="display:flex; justify-content:space-between; align-items:center; padding:8px 14px; border-top:1px solid #e2e8f0; font-size:${metaPx}px; color:#334155;">
            <span style="font-weight:600;">ទឹកប្រាក់ត្រូវបង់</span>
            <span class="skm-ink-price" style="font-size:${fontPx}px; ${amtPriceCss}">${recvTxt}</span>
        </div>`;
        if (cUsd > 0.005 || cRiel > 50) {
            payBlockHtml += `<div style="display:flex; justify-content:space-between; align-items:center; padding:7px 14px; border-top:1px solid #e2e8f0; font-size:${metaPx}px; color:#334155;">
                <span style="font-weight:600;">ប្រាក់អាប់ (Change)</span>
                <span class="skm-ink-price" style="font-size:${metaPx + 1}px; ${unitPriceCss}">${fM(cUsd)} | ${Math.round(cRiel).toLocaleString()} ៛</span>
            </div>`;
        }
    } else {
        payBlockHtml += `<div style="display:flex; justify-content:space-between; align-items:center; padding:8px 14px; border-top:1px solid #e2e8f0; font-size:${metaPx}px; color:#334155;">
            <span style="font-weight:600;">បានទូទាត់ (Paid)</span>
            <span class="skm-ink-price" style="font-size:${fontPx}px; ${amtPriceCss}">${fM(paidUsd)}</span>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; padding:9px 14px; border-top:1px solid #fecaca; background:#fef2f2; font-size:${metaPx}px; color:#b91c1c;">
            <span style="font-weight:700;">ប្រាក់នៅខ្វះ (Balance Due)</span>
            <span style="font-weight:700; font-size:${fontPx + 1}px; font-variant-numeric:tabular-nums;">${fM(remUsd)}</span>
        </div>`;
    }

    const rcptBakongId = (window.sysSettings && window.sysSettings.bakongId) ? String(window.sysSettings.bakongId).trim() : '';
    const rcptBakongName = (window.sysSettings && window.sysSettings.bakongName) ? window.sysSettings.bakongName : shopNm;
    const rcptQrUrl = hideIdentity
        ? ''
        : ((rcptBakongId && navigator.onLine && totalUsd > 0 && typeof window.getBakongQrImageUrl === 'function')
            ? window.getBakongQrImageUrl(rcptBakongId, rcptBakongName, totalUsd, 'USD')
            : (window.shopQR || window.sysSettings?.menuQR || ''));

    const footerText = hideIdentity
        ? 'សូមអរគុណ!'
        : ((window.sysSettings && window.sysSettings.receiptFooter)
            ? esc(window.sysSettings.receiptFooter).replace(/\n/g, '<br>')
            : 'សូមអរគុណ! សូមអញ្ជើញមកម្តងទៀត។');

    const a4HeaderHtml = hideIdentity
        ? `<div class="skm-a4-no-break" style="text-align:center; padding-bottom:14px; margin-bottom:14px; border-bottom:1.5px solid #e2e8f0;">
            <div style="font-size:${Math.max(10, subPx)}px; font-weight:800; letter-spacing:1.4px; color:#0f766e; text-transform:uppercase;">${docEn}</div>
            <div style="font-size:${Math.max(22, Math.round(titlePx * 0.9))}px; font-weight:900; color:#0f172a; line-height:1.25; margin:2px 0 6px;">${docKm}</div>
            ${pillLabel ? `<span style="display:inline-block; padding:4px 12px; border-radius:999px; font-weight:800; font-size:${Math.max(11, subPx)}px; ${pillStyle}">${pillLabel}</span>` : ''}
        </div>`
        : `<div class="skm-a4-no-break" style="display:flex; justify-content:space-between; align-items:flex-start; gap:16px; padding-bottom:14px; margin-bottom:14px; border-bottom:1.5px solid #e2e8f0;">
            <div style="display:flex; align-items:center; gap:13px; min-width:0; flex:1.3;">
                ${logoHtml}
                <div style="min-width:0;">
                    <div style="font-size:${titlePx}px; font-weight:900; color:#0f172a; line-height:1.2; letter-spacing:-0.2px;">${esc(shopNm)}</div>
                    ${shopAddr ? `<div style="font-size:${metaPx}px; color:#475569; margin-top:4px; line-height:1.38;">📍 ${esc(shopAddr)}</div>` : ''}
                    ${shopPh ? `<div style="font-size:${metaPx}px; color:#0f172a; font-weight:700; margin-top:2px;">📞 ${esc(shopPh)}</div>` : ''}
                </div>
            </div>
            <div style="text-align:right; flex-shrink:0;">
                <div style="font-size:${Math.max(10, subPx)}px; font-weight:800; letter-spacing:1.4px; color:#0f766e; text-transform:uppercase;">${docEn}</div>
                <div style="font-size:${Math.max(20, Math.round(titlePx * 0.85))}px; font-weight:900; color:#0f172a; line-height:1.2; margin:2px 0 7px;">${docKm}</div>
                ${pillLabel ? `<span style="display:inline-block; padding:4px 12px; border-radius:999px; font-weight:800; font-size:${Math.max(11, subPx)}px; ${pillStyle}">${pillLabel}</span>` : ''}
            </div>
        </div>`;

    return `<div class="skm-a4-invoice" style="background:#ffffff; color:#0f172a; font-family:'Kantumruy Pro','Battambang',sans-serif; font-size:${fontPx}px; line-height:1.48; width:100%; padding:2px; box-sizing:border-box;">
        <!-- 0. MODERN TOP GRADIENT ACCENT BAR -->
        <div style="height:5px; width:100%; border-radius:999px; background:linear-gradient(90deg, #0f172a 0%, #0f766e 55%, #0ea5e9 100%); margin-bottom:14px;"></div>

        <!-- 1. MODERN BRAND & DOCUMENT HEADER -->
        ${a4HeaderHtml}

        <!-- 2. TWO SEPARATE ROUNDED METADATA CARDS (MODERN SAAS LAYOUT) -->
        <div class="skm-a4-no-break" style="display:flex; gap:12px; align-items:stretch; margin-bottom:14px; font-size:${metaPx}px;">
            <div style="flex:1; background:#f8fafc; border:1px solid #e2e8f0; border-left:3.5px solid #0f766e; border-radius:10px; padding:10px 14px;">
                <div style="font-size:${Math.max(10, subPx)}px; font-weight:800; color:#0f766e; text-transform:uppercase; letter-spacing:0.6px; margin-bottom:6px;">ព័ត៌មានអតិថិជន • BILL TO</div>
                <div style="display:flex; gap:8px; margin-bottom:3px;"><span style="color:#64748b; min-width:78px;">អតិថិជន</span><span style="font-weight:800; color:#0f172a;">: ${esc(custName)}</span></div>
                <div style="display:flex; gap:8px;"><span style="color:#64748b; min-width:78px;">ទូរស័ព្ទ</span><span style="font-weight:700; color:#334155;">: ${esc(custPhone)}</span></div>
            </div>
            <div style="flex:1; background:#f8fafc; border:1px solid #e2e8f0; border-left:3.5px solid #0f172a; border-radius:10px; padding:10px 14px;">
                <div style="font-size:${Math.max(10, subPx)}px; font-weight:800; color:#0f172a; text-transform:uppercase; letter-spacing:0.6px; margin-bottom:6px;">ព័ត៌មានវិក្កយបត្រ • INVOICE INFO</div>
                <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:3px;"><span style="color:#64748b;">លេខវិក្កយបត្រ</span><span style="font-weight:800; color:#0f172a;">${esc(invId)}</span></div>
                <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:3px;"><span style="color:#64748b;">កាលបរិច្ឆេទ</span><span style="font-weight:700; color:#334155;">${esc(invDate)}</span></div>
                ${hideIdentity ? '' : `<div style="display:flex; justify-content:space-between; gap:8px;"><span style="color:#64748b;">អ្នកលក់ / តំណាង</span><span style="font-weight:700; color:#334155;">${esc(sellerName)}</span></div>`}
            </div>
        </div>

        <!-- 3. MODERN CRISP ITEMS TABLE (5 CLEAN COLUMNS, ZERO EMPTY FILLER ROWS) -->
        <table style="width:100%; border-collapse:collapse; border:1px solid #cbd5e1; border-top:2.5px solid #0f172a; font-size:${fontPx}px;">
            <thead style="display:table-header-group;">
                <tr style="background:#f1f5f9; color:#0f172a;">
                    <th style="border-bottom:1.5px solid #0f172a; border-right:1px solid #cbd5e1; padding:9px 6px; width:7%; text-align:center; font-weight:800; line-height:1.25;">ល.រ<br><span style="font-size:${subPx}px; font-weight:600; color:#64748b;">No.</span></th>
                    <th style="border-bottom:1.5px solid #0f172a; border-right:1px solid #cbd5e1; padding:9px 11px; width:46%; text-align:left; font-weight:800; line-height:1.25;">បរិយាយមុខទំនិញ<br><span style="font-size:${subPx}px; font-weight:600; color:#64748b;">Items Description</span></th>
                    <th style="border-bottom:1.5px solid #0f172a; border-right:1px solid #cbd5e1; padding:9px 8px; width:14%; text-align:center; font-weight:800; line-height:1.25;">ចំនួន<br><span style="font-size:${subPx}px; font-weight:600; color:#64748b;">Qty</span></th>
                    <th style="border-bottom:1.5px solid #0f172a; border-right:1px solid #cbd5e1; padding:9px 10px; width:15%; text-align:right; font-weight:800; line-height:1.25;">តម្លៃរាយ<br><span style="font-size:${subPx}px; font-weight:600; color:#64748b;">Unit Price</span></th>
                    <th style="border-bottom:1.5px solid #0f172a; padding:9px 10px; width:18%; text-align:right; font-weight:800; line-height:1.25;">សរុប<br><span style="font-size:${subPx}px; font-weight:600; color:#64748b;">Amount</span></th>
                </tr>
            </thead>
            <tbody>
                ${rowsHtml || `<tr><td colspan="5" style="padding:18px; text-align:center; color:#64748b;">គ្មានទំនិញ</td></tr>`}
            </tbody>
        </table>

        <!-- 4. PERFECTLY ALIGNED 2-CARD FOOTER (ZERO COLLIDING BORDERS, NO DISCOUNT ROW) -->
        <div class="skm-a4-no-break" style="display:flex; gap:12px; align-items:stretch; margin-top:14px;">
            <!-- LEFT CARD: NOTE + SUMMARY META + COMPACT QR -->
            <div style="flex:1.1; background:#f8fafc; border:1px solid #cbd5e1; border-radius:10px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; gap:12px; font-size:${metaPx}px;">
                <div style="flex:1; min-width:0;">
                    <div style="font-size:${Math.max(10, subPx)}px; font-weight:800; color:#0f766e; text-transform:uppercase; letter-spacing:0.6px; margin-bottom:5px;">សំគាល់ • NOTE & SUMMARY</div>
                    ${inv.note ? `<div style="margin-bottom:6px; color:#0f172a; font-weight:700;">${esc(inv.note)}</div>` : ''}
                    <div style="font-size:${subPx + 1}px; color:#475569; line-height:1.65;">
                        <div>• ចំនួនមុខទំនិញ៖ <b style="color:#0f172a;">${items.length} មុខ</b> (សរុប <b style="color:#0f172a;">${totalUnitsCount}</b>)</div>
                        <div>• អត្រាប្តូរប្រាក់៖ <b style="color:#0f172a;">1$ = ${rate.toLocaleString()} ៛</b></div>
                    </div>
                </div>
                ${rcptQrUrl ? `<div style="text-align:center; flex-shrink:0; background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; padding:5px;">
                    <img class="receipt-qr" crossorigin="anonymous" src="${rcptQrUrl}" style="width:${qrPx}px; height:${qrPx}px; object-fit:contain; display:block; margin:0 auto;">
                    <div style="font-size:${Math.max(9, subPx - 1)}px; font-weight:800; color:#0f172a; margin-top:3px;">ស្កេនទូទាត់</div>
                </div>` : ''}
            </div>

            <!-- RIGHT CARD: MODERN TOTALS CARD (CRISP BALANCED INK) -->
            <div style="flex:0.9; min-width:255px; background:#ffffff; border:1.5px solid #0f172a; border-radius:10px; overflow:hidden; display:flex; flex-direction:column; justify-content:center;">
                ${taxRate > 0 ? `<div style="display:flex; justify-content:space-between; align-items:center; padding:7px 14px; border-bottom:1px solid #e2e8f0; font-size:${metaPx}px; color:#334155;">
                    <span style="font-weight:600;">សរុបរង (Subtotal)</span><span class="skm-ink-price" style="font-size:${metaPx + 1}px; ${unitPriceCss}">${fM(itemsSubtotalUsd)}</span>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; padding:7px 14px; border-bottom:1px solid #e2e8f0; font-size:${metaPx}px; color:#334155;">
                    <span style="font-weight:600;">ពន្ធអាករ VAT (${taxRate}%)</span><span style="font-weight:600; color:#0f172a;">បូកបញ្ចូល</span>
                </div>` : ''}
                <div style="display:flex; justify-content:space-between; align-items:center; padding:11px 14px; background:#f1f5f9;">
                    <div>
                        <div style="font-weight:700; font-size:${fontPx}px; color:#0f172a; line-height:1.2;">សរុបប្រាក់ត្រូវបង់</div>
                        <div style="font-size:${subPx}px; font-weight:600; color:#475569;">Grand Total</div>
                    </div>
                    <div style="text-align:right; line-height:1.22;">
                        <div class="skm-ink-price" style="font-size:${fontPx + 5}px; font-weight:700; color:#000000; font-variant-numeric:tabular-nums;">${fM(totalUsd)}</div>
                        ${totalRiel > 0 ? `<div class="skm-ink-price" style="font-size:${metaPx + 1}px; font-weight:600; color:#1e293b; font-variant-numeric:tabular-nums; margin-top:2px;">${totalRiel.toLocaleString()} ៛</div>` : ''}
                    </div>
                </div>
                ${payBlockHtml}
            </div>
        </div>

        <!-- 5. MODERN 3-COLUMN SIGNATURE FOOTER -->
        <div class="skm-a4-no-break" style="display:flex; justify-content:space-between; gap:22px; margin-top:18px; text-align:center; font-size:${metaPx}px;">
            <div style="flex:1;">
                <div style="height:30px;"></div>
                <div style="border-top:1px dashed #94a3b8; padding-top:5px; font-weight:800; color:#0f172a;">អតិថិជន</div>
                <div style="font-size:${subPx}px; color:#64748b;">Customer Signature</div>
            </div>
            <div style="flex:1;">
                <div style="height:30px;"></div>
                <div style="border-top:1px dashed #94a3b8; padding-top:5px; font-weight:800; color:#0f172a;">អ្នកត្រួតពិនិត្យ</div>
                <div style="font-size:${subPx}px; color:#64748b;">Checked By</div>
            </div>
            <div style="flex:1;">
                <div style="height:30px;"></div>
                <div style="border-top:1px dashed #94a3b8; padding-top:5px; font-weight:800; color:#0f172a;">អ្នកលក់ / អ្នកប្រគល់</div>
                <div style="font-size:${subPx}px; color:#64748b;">Authorized Signature</div>
            </div>
        </div>

        <div class="skm-a4-no-break" style="text-align:center; margin-top:12px; padding-top:8px; border-top:1px solid #e2e8f0; font-size:${metaPx}px; font-weight:700; color:#475569;">${footerText}</div>
    </div>`;
};

window._skmEnsureThermalReceiptResetCss = function() {
    if (document.getElementById('skm-thermal-receipt-reset')) return;
    const st = document.createElement('style');
    st.id = 'skm-thermal-receipt-reset';
    st.textContent = `
        .skm-thermal-receipt-root,
        .skm-thermal-receipt-root * {
            background: transparent !important;
            background-color: transparent !important;
            background-image: none !important;
            box-shadow: none !important;
            text-shadow: none !important;
            color: #000000 !important;
            -webkit-text-fill-color: #000000 !important;
            opacity: 1 !important;
            letter-spacing: normal !important;
            box-sizing: border-box !important;
        }
        .skm-thermal-receipt-root {
            background: #ffffff !important;
            background-color: #ffffff !important;
            font-family: 'Kantumruy Pro', 'Battambang', sans-serif !important;
            -webkit-font-smoothing: antialiased !important;
        }
        .skm-thermal-receipt-root table {
            width: 100% !important;
            border-collapse: collapse !important;
            table-layout: fixed !important;
            background: #ffffff !important;
            margin: 0 !important;
        }
        .skm-thermal-receipt-root thead,
        .skm-thermal-receipt-root tbody,
        .skm-thermal-receipt-root tr {
            background: #ffffff !important;
            background-color: #ffffff !important;
        }
        .skm-thermal-receipt-root th,
        .skm-thermal-receipt-root td {
            background: #ffffff !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            border-left: none !important;
            border-right: none !important;
            vertical-align: top !important;
            white-space: normal !important;
            word-break: break-word !important;
            overflow-wrap: anywhere !important;
        }
        .skm-thermal-receipt-root thead th {
            vertical-align: baseline !important;
            line-height: 1.45 !important;
        }
        .skm-thermal-receipt-root .skm-rcpt-nowrap {
            white-space: nowrap !important;
            word-break: normal !important;
            overflow-wrap: normal !important;
        }
    `;
    (document.head || document.documentElement).appendChild(st);
};

window.__skmThermalLogoCache = window.__skmThermalLogoCache || {};

window._skmPrepareThermalLogoDataUrl = async function(logoSrc, sizePx = 220) {
    const src = String(logoSrc || '').trim();
    if (!src) return '';
    const cacheKey = `${src}|${sizePx}`;
    if (window.__skmThermalLogoCache[cacheKey]) return window.__skmThermalLogoCache[cacheKey];

    const loadImg = (url) => new Promise((resolve, reject) => {
        const im = new Image();
        if (!url.startsWith('data:') && !url.startsWith('blob:')) im.crossOrigin = 'anonymous';
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = url;
    });

    let imgEl = null;
    try {
        if (!src.startsWith('data:') && !src.startsWith('blob:')) {
            const resp = await Promise.race([
                fetch(src, { mode: 'cors', credentials: 'omit' }),
                new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1800))
            ]);
            if (resp && resp.ok) {
                const blob = await resp.blob();
                const dUrl = await new Promise((res, rej) => {
                    const fr = new FileReader();
                    fr.onload = () => res(fr.result);
                    fr.onerror = rej;
                    fr.readAsDataURL(blob);
                });
                if (dUrl) imgEl = await loadImg(dUrl);
            }
        }
    } catch (_) {}

    if (!imgEl) {
        try { imgEl = await loadImg(src); } catch (_) { return src; }
    }

    try {
        const dim = Math.max(120, Math.min(320, parseInt(sizePx, 10) || 220));
        const canvas = document.createElement('canvas');
        canvas.width = dim;
        canvas.height = dim;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, dim, dim);

        // Preserve aspect ratio centered inside square canvas
        const iw = imgEl.naturalWidth || imgEl.width || dim;
        const ih = imgEl.naturalHeight || imgEl.height || dim;
        const scale = Math.min(dim / iw, dim / ih);
        const dw = Math.round(iw * scale);
        const dh = Math.round(ih * scale);
        const dx = Math.floor((dim - dw) / 2);
        const dy = Math.floor((dim - dh) / 2);
        ctx.drawImage(imgEl, dx, dy, dw, dh);

        const imgData = ctx.getImageData(0, 0, dim, dim);
        const d = imgData.data;
        const n = dim * dim;
        const lumArr = new Float32Array(n);

        // 1. Convert to luminance over pure white + measure average non-white brightness (adaptive for BOTH anime/photo logos & light emblems!)
        const hist = new Uint32Array(256);
        let nonWhiteCount = 0;
        let nonWhiteSum = 0;
        for (let i = 0; i < n; i++) {
            const p = i << 2;
            const a = d[p + 3] / 255;
            const r = d[p] * a + 255 * (1 - a);
            const g = d[p + 1] * a + 255 * (1 - a);
            const b = d[p + 2] * a + 255 * (1 - a);
            const l = 0.299 * r + 0.587 * g + 0.114 * b;
            lumArr[i] = l;
            if (l < 245) {
                hist[Math.max(0, Math.min(255, Math.round(l)))]++;
                nonWhiteCount++;
                nonWhiteSum += l;
            }
        }

        let lowP = 12, highP = 242;
        if (nonWhiteCount > 40) {
            let acc = 0;
            for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= nonWhiteCount * 0.02) { lowP = v; break; } }
            acc = 0;
            for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= nonWhiteCount * 0.02) { highP = v; break; } }
            if (highP - lowP < 45) { lowP = Math.max(0, lowP - 20); highP = Math.min(255, highP + 20); }
        }

        // Adaptive Gamma: detailed/dark logos (anime, portraits) get slightly BRIGHTER (gamma 0.85) so faces/lines stay airy & crisp; pale logos get gentle boost (gamma 1.25)
        const meanNonWhite = nonWhiteCount > 0 ? (nonWhiteSum / nonWhiteCount) : 140;
        const gamma = meanNonWhite < 115 ? 0.78 : (meanNonWhite < 160 ? 0.95 : 1.25);

        // 2. Balanced auto-levels without black-crushing midtones
        const span = Math.max(1, highP - lowP);
        for (let i = 0; i < n; i++) {
            const l = lumArr[i];
            if (l >= 244) { lumArr[i] = 255; continue; }
            let norm = Math.max(0, Math.min(1, (l - lowP) / span));
            norm = Math.pow(norm, gamma);
            let val = norm * 255;
            if (val > 236) val = 255;
            lumArr[i] = val;
        }

        // 3. Clean balanced Floyd-Steinberg dithering (threshold 128, full error diffusion -> crisp detail, NEVER over-inked!)
        for (let y = 0; y < dim; y++) {
            const row = y * dim;
            for (let x = 0; x < dim; x++) {
                const idx = row + x;
                const oldVal = lumArr[idx];
                const newVal = oldVal < 128 ? 0 : 255;
                const err = oldVal - newVal;
                lumArr[idx] = newVal;
                if (x + 1 < dim) lumArr[idx + 1] += err * (7 / 16);
                if (y + 1 < dim) {
                    const nxtRow = idx + dim;
                    if (x > 0) lumArr[nxtRow - 1] += err * (3 / 16);
                    lumArr[nxtRow] += err * (5 / 16);
                    if (x + 1 < dim) lumArr[nxtRow + 1] += err * (1 / 16);
                }
            }
        }

        for (let i = 0; i < n; i++) {
            const p = i << 2;
            const v = lumArr[i] < 128 ? 0 : 255;
            d[p] = d[p + 1] = d[p + 2] = v;
            d[p + 3] = 255;
        }
        ctx.putImageData(imgData, 0, 0);
        const outUrl = canvas.toDataURL('image/png');
        window.__skmThermalLogoCache[cacheKey] = outUrl;
        return outUrl;
    } catch (e) {
        console.warn('[SKM Thermal Logo Enhance]', e);
        return src;
    }
};

window.__skmThermalQrCache = window.__skmThermalQrCache || {};

// Adaptive Local Thresholding (2D Integral Image) — fixes glare/shadow on photographed ABA/Bank QR standees while keeping digital KHQR razor-sharp!
window._skmPrepareThermalQrDataUrl = async function(qrSrc, sizePx = 300) {
    const src = String(qrSrc || '').trim();
    if (!src) return '';
    const cacheKey = `${src}|${sizePx}`;
    if (window.__skmThermalQrCache[cacheKey]) return window.__skmThermalQrCache[cacheKey];

    const loadImg = (url) => new Promise((resolve, reject) => {
        const im = new Image();
        if (!url.startsWith('data:') && !url.startsWith('blob:')) im.crossOrigin = 'anonymous';
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = url;
    });

    let imgEl = null;
    try {
        if (!src.startsWith('data:') && !src.startsWith('blob:')) {
            const resp = await Promise.race([
                fetch(src, { mode: 'cors', credentials: 'omit' }),
                new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1800))
            ]);
            if (resp && resp.ok) {
                const blob = await resp.blob();
                const dUrl = await new Promise((res, rej) => {
                    const fr = new FileReader();
                    fr.onload = () => res(fr.result);
                    fr.onerror = rej;
                    fr.readAsDataURL(blob);
                });
                if (dUrl) imgEl = await loadImg(dUrl);
            }
        }
    } catch (_) {}

    if (!imgEl) {
        try { imgEl = await loadImg(src); } catch (_) { return src; }
    }

    try {
        const iw = imgEl.naturalWidth || imgEl.width || sizePx;
        const ih = imgEl.naturalHeight || imgEl.height || sizePx;
        const maxDim = Math.max(240, Math.min(360, parseInt(sizePx, 10) || 300));
        const scale = Math.min(maxDim / iw, maxDim / ih);
        const w = Math.max(60, Math.round(iw * scale));
        const h = Math.max(60, Math.round(ih * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(imgEl, 0, 0, w, h);

        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;
        const n = w * h;
        const lum = new Float32Array(n);

        // Compute luminance + check if already crisp digital B&W or uneven photo/glare
        let midtonePixels = 0;
        for (let i = 0; i < n; i++) {
            const p = i << 2;
            const a = d[p + 3] / 255;
            const r = d[p] * a + 255 * (1 - a);
            const g = d[p + 1] * a + 255 * (1 - a);
            const b = d[p + 2] * a + 255 * (1 - a);
            const l = 0.299 * r + 0.587 * g + 0.114 * b;
            lum[i] = l;
            if (l > 45 && l < 210) midtonePixels++;
        }

        const isCleanDigital = (midtonePixels / n) < 0.08;
        if (isCleanDigital) {
            for (let i = 0; i < n; i++) {
                const p = i << 2;
                const v = lum[i] < 165 ? 0 : 255;
                d[p] = d[p + 1] = d[p + 2] = v;
                d[p + 3] = 255;
            }
        } else {
            // 2D Integral Image for fast O(1) adaptive local mean thresholding (eliminates photo glare/shadows!)
            const stride = w + 1;
            const integral = new Float64Array((h + 1) * stride);
            for (let y = 0; y < h; y++) {
                let rowSum = 0;
                const rOff = y * w;
                const iRow = (y + 1) * stride;
                const pRow = y * stride;
                for (let x = 0; x < w; x++) {
                    rowSum += lum[rOff + x];
                    integral[iRow + x + 1] = integral[pRow + x + 1] + rowSum;
                }
            }
            const rad = Math.max(12, Math.round(Math.min(w, h) * 0.08));
            for (let y = 0; y < h; y++) {
                const y0 = Math.max(0, y - rad);
                const y1 = Math.min(h - 1, y + rad);
                const rOff = y * w;
                for (let x = 0; x < w; x++) {
                    const l = lum[rOff + x];
                    let v;
                    if (l < 85) {
                        v = 0;
                    } else if (l > 242) {
                        v = 255;
                    } else {
                        const x0 = Math.max(0, x - rad);
                        const x1 = Math.min(w - 1, x + rad);
                        const area = (x1 - x0 + 1) * (y1 - y0 + 1);
                        const sum = integral[(y1 + 1) * stride + (x1 + 1)]
                            - integral[y0 * stride + (x1 + 1)]
                            - integral[(y1 + 1) * stride + x0]
                            + integral[y0 * stride + x0];
                        const localMean = sum / area;
                        v = (l < localMean - 8) ? 0 : 255;
                    }
                    const p = (rOff + x) << 2;
                    d[p] = d[p + 1] = d[p + 2] = v;
                    d[p + 3] = 255;
                }
            }
        }

        ctx.putImageData(imgData, 0, 0);
        const outUrl = canvas.toDataURL('image/png');
        window.__skmThermalQrCache[cacheKey] = outUrl;
        return outUrl;
    } catch (e) {
        console.warn('[SKM Thermal QR Enhance]', e);
        return src;
    }
};

window._skmEnhanceLogosInThermalHtml = async function(htmlStr) {
    if (!htmlStr || !String(htmlStr).includes('<img')) return htmlStr;
    try {
        const wrap = document.createElement('div');
        wrap.innerHTML = htmlStr;
        const imgs = Array.from(wrap.querySelectorAll('img'));
        if (!imgs.length) return htmlStr;
        let changed = false;
        const qrStatic = String(window.shopQR || '').trim();
        const menuQrStatic = String(window.sysSettings?.menuQR || '').trim();

        for (const im of imgs) {
            const src = (im.getAttribute('src') || '').trim();
            if (!src) continue;
            const isQr = im.classList.contains('receipt-qr')
                || /qrserver\.com|khqr|qrcode/i.test(src)
                || (qrStatic && src === qrStatic)
                || (menuQrStatic && src === menuQrStatic);
            if (isQr) {
                const enhancedQr = await window._skmPrepareThermalQrDataUrl(src, 320);
                if (enhancedQr) {
                    im.removeAttribute('crossorigin');
                    im.src = enhancedQr;
                }
                im.style.filter = 'none';
                im.style.opacity = '1';
                im.style.imageRendering = 'crisp-edges';
                changed = true;
                continue;
            }
            // Any non-QR image (shop logo in receipts, X/Y/Z reports, or custom headers) -> dark thermal Floyd-Steinberg!
            const enhancedUrl = await window._skmPrepareThermalLogoDataUrl(src, 240);
            if (enhancedUrl) {
                im.removeAttribute('crossorigin');
                im.src = enhancedUrl;
                im.style.filter = 'none';
                im.style.opacity = '1';
                im.style.imageRendering = 'auto';
                changed = true;
            }
        }
        return changed ? wrap.innerHTML : htmlStr;
    } catch (_) {
        return htmlStr;
    }
};

window._skmBuildThermalVectorPrintDoc = function(pagesHtml, cfg) {
    const c = cfg || ((typeof window.getActiveReceiptConfig === 'function')
        ? window.getActiveReceiptConfig()
        : { mode: '80mm', paperMm: 80, bodyMm: 76, padMm: 4, fontPx: 13, titlePx: 18, logoPx: 96, qrPx: 170 });
    const is58 = (parseFloat(c.paperMm) || 80) <= 62 || c.mode === '58mm';
    const paperMm = is58 ? 58 : (parseFloat(c.paperMm) || 80);
    // Exact 68mm left-anchored box inside 72mm POS-80 printhead: physical left=10.0mm (clears 9.1mm dot), physical right=69.5mm (10.5mm right margin -> centered & ZERO right-edge clipping!)
    const containerStyle = is58
        ? `width: 48mm; max-width: 48mm; margin: 0; padding: 1.5mm 2mm 3.5mm 2.5mm;`
        : `width: 68mm; max-width: 68mm; margin: 0; padding: 1.5mm 2.5mm 4mm 6mm;`;
    const minBodyPx = is58 ? 11.5 : 13;

    return `<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title></title>
    <link href="https://fonts.googleapis.com/css2?family=Battambang:wght@700&family=Kantumruy+Pro:wght@700;800;900&display=swap" rel="stylesheet">
    <style>
        @page { size: ${paperMm}mm auto; margin: 0 !important; }
        *, *::before, *::after { box-sizing: border-box !important; }
        html, body {
            width: 100%;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
            font-family: 'Kantumruy Pro', 'Battambang', 'Khmer OS Battambang', sans-serif !important;
            font-size: ${minBodyPx}px;
            font-weight: 700 !important;
            line-height: 1.44;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            -webkit-font-smoothing: none !important;
        }
        #receipt-container {
            ${containerStyle}
            background: #ffffff !important;
            color: #000000 !important;
            font-weight: 700 !important;
        }
        #receipt-container, #receipt-container *,
        .skm-thermal-receipt-root, .skm-thermal-receipt-root * {
            background-image: none !important;
            box-shadow: none !important;
            text-shadow: none !important;
            color: #000000 !important;
            -webkit-text-fill-color: #000000 !important;
            border-color: #000000 !important;
            opacity: 1 !important;
        }
        #receipt-container p, #receipt-container div, #receipt-container span, #receipt-container td, #receipt-container li {
            font-weight: 700;
        }
        #receipt-container h1, #receipt-container h2, #receipt-container h3, #receipt-container th, #receipt-container b, #receipt-container strong {
            font-weight: 800 !important;
        }
        #receipt-container hr, .print-dashed-line {
            border: none !important;
            border-top: 1.5px dashed #000000 !important;
            margin: 6px 0 !important;
        }
        table {
            width: 100% !important;
            border-collapse: collapse !important;
            table-layout: fixed !important;
            background: #ffffff !important;
        }
        thead, tbody, tr, th, td {
            background: #ffffff !important;
            color: #000000 !important;
        }
        thead th {
            vertical-align: baseline !important;
            line-height: 1.45 !important;
        }
        tbody td {
            vertical-align: top !important;
            white-space: normal !important;
            word-break: break-word !important;
            overflow-wrap: anywhere !important;
        }
        .skm-rcpt-nowrap {
            white-space: nowrap !important;
            word-break: normal !important;
            overflow-wrap: normal !important;
        }
        img.receipt-qr {
            image-rendering: -webkit-optimize-contrast;
            image-rendering: crisp-edges;
        }
        img.receipt-logo {
            image-rendering: auto;
        }
        .skm-page-break {
            page-break-after: always !important;
            break-after: page !important;
            height: 0 !important;
            margin: 0 !important;
            border: none !important;
        }
    </style></head><body><div id="receipt-container">${pagesHtml}</div></body></html>`;
};

window._skmPrintThermalVectorHtml = async function(rawHtml, customTitle = 'Print Receipt') {
    const cfg = (typeof window.getActiveReceiptConfig === 'function')
        ? window.getActiveReceiptConfig()
        : { mode: '80mm', paperMm: 80, bodyMm: 76, padMm: 4, fontPx: 13, titlePx: 18, logoPx: 96, qrPx: 170 };
    const enhancedHtml = await window._skmEnhanceLogosInThermalHtml(rawHtml);
    const fullDoc = window._skmBuildThermalVectorPrintDoc(enhancedHtml, cfg);

    const sys = window.sysSettings || {};
    const preferDesktopSilent = (sys.silentPrintMode === 'desktop_silent' || sys.silentPrintMode === 'bridge');

    // Electron Desktop Path A: preload.js (window.SKM_DESKTOP.printStation)
    if (window.SKM_DESKTOP && window.SKM_DESKTOP.isDesktop && typeof window.SKM_DESKTOP.printStation === 'function' && (preferDesktopSilent || !sys.silentPrintMode || sys.silentPrintMode === 'browser')) {
        try {
            const res = await window.SKM_DESKTOP.printStation('CASHIER', fullDoc, {
                printerName: (sys.cashierWinPrinter || '').trim(),
                copies: 1
            });
            if (res && res.ok !== false) return true;
        } catch (err) {
            console.warn('[SKM_DESKTOP vector printStation fallback -> iframe]', err);
        }
    }

    // Electron Desktop Path B: window.SKMDesktopBridge.printSilentHtml
    if (window.SKMDesktopBridge && window.SKMDesktopBridge.isDesktopApp && preferDesktopSilent) {
        try {
            const res = await window.SKMDesktopBridge.printSilentHtml({
                html: fullDoc,
                deviceName: (sys.cashierWinPrinter || '').trim(),
                paperMm: cfg.paperMm || 80,
                title: customTitle
            });
            if (!res || res.ok !== false) return true;
        } catch (err) {
            console.warn('[SKMDesktopBridge vector printSilentHtml fallback -> iframe]', err);
        }
    }

    // Clean Hidden Iframe Vector Print (Native 203-DPI crisp Khmer fonts!)
    const oldFrame = document.getElementById('skmHiddenPrintFrame');
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'skmHiddenPrintFrame';
    iframe.style.cssText = 'position:fixed; right:0; bottom:0; width:0; height:0; border:0; visibility:hidden;';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(fullDoc);
    doc.close();

    let printed = false;
    const doPrint = () => {
        if (printed) return;
        printed = true;
        try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
        } catch (e) {
            window.print();
        }
    };

    const imgs = Array.from(doc.querySelectorAll('img'));
    const imgWait = imgs.map(im => new Promise(res => {
        if (im.complete) return res();
        im.onload = res;
        im.onerror = res;
    }));
    const fontWait = (doc.fonts && doc.fonts.ready) ? doc.fonts.ready.catch(() => {}) : Promise.resolve();
    Promise.all([...imgWait, fontWait]).then(() => setTimeout(doPrint, 120));
    setTimeout(doPrint, 1100);
    return true;
};

window._skmSharpenCanvasForThermal = function(canvas, logoBoxes = []) {
    if (!canvas) return canvas;
    try {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return canvas;
        const w = canvas.width;
        const h = canvas.height;
        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;

        const boxes = Array.isArray(logoBoxes) ? logoBoxes.filter(b => b && b.w > 0 && b.h > 0) : [];
        const hasLogos = boxes.length > 0;

        // First snap all non-logo pixels (text, borders, QR) cleanly to pure B&W
        for (let y = 0; y < h; y++) {
            const rowOff = y * w;
            for (let x = 0; x < w; x++) {
                let inLogo = false;
                if (hasLogos) {
                    for (let k = 0; k < boxes.length; k++) {
                        const bx = boxes[k];
                        if (x >= bx.x && x <= bx.x2 && y >= bx.y && y <= bx.y2) { inLogo = true; break; }
                    }
                }
                if (inLogo) continue;
                const idx = (rowOff + x) << 2;
                const a = d[idx + 3] / 255;
                const r = d[idx] * a + 255 * (1 - a);
                const g = d[idx + 1] * a + 255 * (1 - a);
                const b = d[idx + 2] * a + 255 * (1 - a);
                const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                const v = lum < 200 ? 0 : 255;
                d[idx] = d[idx + 1] = d[idx + 2] = v;
                d[idx + 3] = 255;
            }
        }

        // Apply dark high-contrast Floyd-Steinberg dithering inside each logo box
        boxes.forEach(bx => {
            const x0 = Math.max(0, bx.x), y0 = Math.max(0, bx.y);
            const x1 = Math.min(w - 1, bx.x2), y1 = Math.min(h - 1, bx.y2);
            const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
            if (bw <= 2 || bh <= 2) return;
            const buf = new Float32Array(bw * bh);
            for (let ry = 0; ry < bh; ry++) {
                for (let rx = 0; rx < bw; rx++) {
                    const idx = ((y0 + ry) * w + (x0 + rx)) << 2;
                    const a = d[idx + 3] / 255;
                    const l = 0.299 * (d[idx] * a + 255 * (1 - a)) + 0.587 * (d[idx + 1] * a + 255 * (1 - a)) + 0.114 * (d[idx + 2] * a + 255 * (1 - a));
                    let v = l >= 246 ? 255 : Math.pow(Math.max(0, Math.min(1, l / 245)), 1.7) * 255;
                    if (v < 90) v = 0;
                    buf[ry * bw + rx] = v;
                }
            }
            for (let ry = 0; ry < bh; ry++) {
                for (let rx = 0; rx < bw; rx++) {
                    const bi = ry * bw + rx;
                    const oldV = buf[bi];
                    const newV = oldV < 140 ? 0 : 255;
                    const err = (oldV - newV) * 0.85;
                    buf[bi] = newV;
                    if (rx + 1 < bw) buf[bi + 1] += err * (7 / 16);
                    if (ry + 1 < bh) {
                        if (rx > 0) buf[bi + bw - 1] += err * (3 / 16);
                        buf[bi + bw] += err * (5 / 16);
                        if (rx + 1 < bw) buf[bi + bw + 1] += err * (1 / 16);
                    }
                    const idx = ((y0 + ry) * w + (x0 + rx)) << 2;
                    d[idx] = d[idx + 1] = d[idx + 2] = newV;
                    d[idx + 3] = 255;
                }
            }
        });

        ctx.putImageData(imgData, 0, 0);
    } catch (e) {
        console.warn('[SKM Thermal Sharpen Warning]', e);
    }
    return canvas;
};

window._skmBuildPngStyledReceiptHTML = function(inv, opts = {}) {
    window._skmEnsureThermalReceiptResetCss();
    const hideIdentity = Boolean(opts && opts.hideIdentity === true);
    const forThermalPrint = Boolean(opts && opts.forThermalPrint === true);
    const tpl = String((opts && opts.template) || window.__skmReceiptTemplate || 'classic').toLowerCase();
    const cfg = (typeof window.getActiveReceiptConfig === 'function')
        ? window.getActiveReceiptConfig()
        : { mode: '80mm', paperMm: 80, bodyMm: 76, padMm: 4, downloadWidthPx: 380, downloadScale: 2, fontPx: 12, titlePx: 16, logoPx: 100, qrPx: 170 };
    const isA4 = cfg.mode === 'A4' || (parseFloat(cfg.paperMm) || 80) >= 150;
    if (isA4) {
        return window._skmBuildFormalA4InvoiceHTML(inv, opts);
    }

    const esc = (typeof window.escapeHTML === 'function')
        ? window.escapeHTML
        : (s) => String(s == null ? '' : s).replace(/[&<>'"]/g, t => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;' }[t]));
    const fM = (typeof window.fMoney === 'function')
        ? window.fMoney
        : (n) => '$' + (parseFloat(n) || 0).toFixed(2);

    const is58 = (parseFloat(cfg.paperMm) || 80) <= 62 || cfg.mode === '58mm';
    const baseCfgFont = parseInt(cfg.fontPx) || (is58 ? 11 : 13);
    let fontPx = forThermalPrint ? Math.max(is58 ? 11 : 13, baseCfgFont) : baseCfgFont;
    if (tpl === 'compact') fontPx = Math.max(is58 ? 10 : 11.5, fontPx - 1);
    else if (tpl === 'detailed') fontPx = fontPx + 1;
    const subPx = Math.max(is58 ? 10.5 : 12, fontPx - 1);
    const titlePx = Math.max(parseInt(cfg.titlePx) || (is58 ? 14 : 18), fontPx + 4);
    const logoPx = parseInt(cfg.logoPx) || (is58 ? 65 : 96);
    const qrPx = parseInt(cfg.qrPx) || (is58 ? 130 : 175);
    const lineH = tpl === 'compact' ? '1.28' : (tpl === 'detailed' ? '1.55' : '1.42');
    const rowPadV = tpl === 'compact' ? '4px' : (tpl === 'detailed' ? '8px' : '6px');
    const inkColor = '#000000';
    const subWeight = forThermalPrint ? '700' : '600';
    const dashedRule = '1.5px dashed #000000';
    const solidRule = '1.5px solid #000000';

    const status = String(inv.status || 'unpaid').toLowerCase();
    const docType = status === 'paid'
        ? 'បង្កាន់ដៃទទួលប្រាក់ / Receipt'
        : (status === 'preorder' ? 'បង្កាន់ដៃកក់ប្រាក់ / Pre-order Receipt' : 'វិក្កយបត្រ / Invoice');

    const shopNm = window.shopName || 'SKM INTEGRATE';
    const contactParts = [];
    if (window.shopPhone) contactParts.push('Tel: ' + esc(window.shopPhone));
    if (window.shopAddress) contactParts.push(esc(window.shopAddress));

    let logoHtml = '';
    if (window.shopLogo) {
        const shape = window.sysSettings?.logoShape || 'circle';
        const scale = parseFloat(window.sysSettings?.logoScale) || 1;
        const radius = shape === 'circle' ? '50%' : '10px';
        const fit = shape === 'circle' ? 'cover' : 'contain';
        logoHtml = `<div style="width:${logoPx}px; height:${logoPx}px; margin:0 auto 6px; border-radius:${radius}; overflow:hidden; display:flex; align-items:center; justify-content:center; background:#ffffff;">
            <img class="receipt-logo" crossorigin="anonymous" src="${window.shopLogo}" style="width:100%; height:100%; object-fit:${fit}; border-radius:${radius}; transform:scale(${scale}); display:block;">
        </div>`;
    }

    const custName = inv.customerName || inv.customer || '';
    const custPhone = inv.customerPhone || inv.phone || '';
    const sellerName = inv.seller || '';
    const invDate = inv.date || (typeof window.fDate === 'function' ? window.fDate() : new Date().toLocaleString('km-KH'));
    const invId = inv.id || inv.invoiceNo || '';
    const rate = parseFloat(inv.rate || window.cartRate || window.sysSettings?.exchangeRate || 4000) || 4000;
    const totalUsd = parseFloat(inv.totalAmount !== undefined ? inv.totalAmount : (inv.total || 0)) || 0;
    const totalRiel = inv.totalRiel !== undefined ? Math.round(inv.totalRiel) : Math.round(totalUsd * rate);

    let html = `<div class="skm-thermal-receipt-root" style="background:#ffffff; color:${inkColor}; font-family:'Kantumruy Pro','Battambang',sans-serif; font-size:${fontPx}px; font-weight:${subWeight}; line-height:${lineH}; box-sizing:border-box; width:100%;">`;
    html += `<div style="text-align:center; margin-bottom:8px;">`;
    if (!hideIdentity) {
        html += logoHtml;
        html += `<h3 style="margin:0 0 4px; color:${inkColor}; font-size:${titlePx}px; font-weight:800; line-height:1.25;">${esc(shopNm)}</h3>`;
        if (contactParts.length) {
            html += `<div style="font-size:${subPx}px; font-weight:${subWeight}; color:${inkColor}; margin-bottom:4px; line-height:1.4;">${contactParts.join('<br>')}</div>`;
        }
    }
    html += `<p style="text-align:center; font-size:${fontPx + 2}px; font-weight:800; color:${inkColor}; margin:6px 0 3px;">${docType}</p>`;
    html += `<p style="text-align:center; font-size:${subPx}px; font-weight:${subWeight}; color:${inkColor}; margin:0 0 2px;">${esc(invDate)}</p>`;
    html += `<p style="text-align:center; font-size:${subPx}px; font-weight:700; color:${inkColor}; margin:0 0 6px;">លេខវិក្កយបត្រ: <b style="font-weight:800;">${esc(invId)}</b></p>`;
    html += `</div>`;

    html += `<div style="border-top:${dashedRule}; border-bottom:${dashedRule}; padding:6px 2px; margin-bottom:8px; font-size:${subPx}px; font-weight:${subWeight}; color:${inkColor};">`;
    if (custName) html += `<div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:2px;"><span style="white-space:nowrap;">អតិថិជន:</span><b style="text-align:right; font-weight:800; word-break:break-word;">${esc(custName)}${custPhone ? ' (' + esc(custPhone) + ')' : ''}</b></div>`;
    if (!hideIdentity && sellerName) html += `<div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:2px;"><span style="white-space:nowrap;">អ្នកលក់:</span><span style="text-align:right; font-weight:700;">${esc(sellerName)}</span></div>`;
    if (inv.note) html += `<div style="display:flex; justify-content:space-between; gap:8px;"><span style="white-space:nowrap;">ចំណាំ:</span><span style="text-align:right; font-weight:700; word-break:break-word;">${esc(inv.note)}</span></div>`;
    html += `</div>`;

    html += `<table style="border-collapse:collapse; width:100%; table-layout:fixed; font-size:${fontPx}px; background:#ffffff; color:${inkColor};">
        <thead style="background:#ffffff;">
            <tr style="background:#ffffff;">
                <th style="width:52%; text-align:left; vertical-align:baseline; line-height:1.45; background:#ffffff; color:${inkColor}; border-top:${solidRule}; border-bottom:${solidRule}; padding:6px 4px 6px 2px; font-weight:800; white-space:nowrap;">ទំនិញ</th>
                <th style="width:22%; text-align:center; vertical-align:baseline; line-height:1.45; background:#ffffff; color:${inkColor}; border-top:${solidRule}; border-bottom:${solidRule}; padding:6px 2px; font-weight:800; white-space:nowrap;">ចំនួន</th>
                <th style="width:26%; text-align:right; vertical-align:baseline; line-height:1.45; background:#ffffff; color:${inkColor}; border-top:${solidRule}; border-bottom:${solidRule}; padding:6px 2px 6px 4px; font-weight:800; white-space:nowrap;">សរុប</th>
            </tr>
        </thead>
        <tbody style="background:#ffffff;">`;

    (inv.items || []).forEach((it, idx) => {
        if (!it) return;
        const qty = parseFloat(it.cartQty !== undefined ? it.cartQty : it.qty) || 1;
        const unitPrice = parseFloat(it.price) || 0;
        const pRiel = parseFloat(it.riel) || 0;
        let uStr = '', lStr = '';
        if (unitPrice > 0 || it.isCombo || it.isFoc) {
            uStr = fM(unitPrice);
            lStr = fM(unitPrice * qty);
        } else if (pRiel > 0) {
            uStr = pRiel.toLocaleString() + '៛';
            lStr = Math.round(pRiel * qty).toLocaleString() + '៛';
        } else {
            uStr = fM(0);
            lStr = fM(0);
        }
        const safeName = esc(it.name || 'ទំនិញ') + (it.isTakeaway ? ' <b>[ខ្ចប់]</b>' : '');
        const safeUnit = esc(it.unit || '');
        const extraMeta = [
            it.serialNo ? `S/N: ${esc(it.serialNo)}` : '',
            it.kitchenNote ? `📝 ${esc(it.kitchenNote)}` : ''
        ].filter(Boolean).map(x => `<div style="font-size:${Math.max(10, subPx - 1)}px; font-weight:700; color:${inkColor}; margin-top:2px; white-space:normal; word-break:break-word;">${x}</div>`).join('');

        html += `<tr style="background:#ffffff;">
            <td style="width:52%; padding:${rowPadV} 6px ${rowPadV} 2px; vertical-align:top; background:#ffffff; color:${inkColor}; white-space:normal; word-break:break-word; overflow-wrap:anywhere;">
                <div style="font-weight:800; color:${inkColor}; white-space:normal; word-break:break-word; line-height:1.35;">${idx + 1}. ${safeName}</div>
                <div style="font-size:${Math.max(10.5, subPx - 0.5)}px; font-weight:700; color:${inkColor}; margin-top:2px; white-space:normal;">${uStr}${safeUnit ? ' / ' + safeUnit : ''}</div>
                ${extraMeta}
            </td>
            <td class="skm-rcpt-nowrap" style="width:22%; padding:${rowPadV} 2px; text-align:center; vertical-align:top; background:#ffffff; color:${inkColor}; font-weight:800; white-space:nowrap;">${qty}${safeUnit ? ' ' + safeUnit : ''}</td>
            <td class="skm-rcpt-nowrap" style="width:26%; padding:${rowPadV} 2px; text-align:right; vertical-align:top; background:#ffffff; color:${inkColor}; font-weight:800; white-space:nowrap;">${lStr}</td>
        </tr>`;
    });

    html += `</tbody></table>`;

    html += `<div style="border-top:${dashedRule}; margin-top:6px; padding-top:6px;">
        <table style="border-collapse:collapse; width:100%; table-layout:auto; font-size:${fontPx}px; background:#ffffff; color:${inkColor};">`;
    const discVal = parseFloat(inv.discount) || 0;
    const discType = inv.discountType || '%';
    const taxRate = parseFloat(inv.taxRate) || 0;
    let itemsRawUsd = 0;
    (inv.items || []).forEach(it => {
        if (!it) return;
        const q = parseFloat(it.cartQty !== undefined ? it.cartQty : it.qty) || 1;
        const p = parseFloat(it.price) || 0;
        const r = parseFloat(it.riel) || 0;
        itemsRawUsd += (p > 0 ? p : (r / rate)) * q;
    });
    const discAmtUsd = discVal > 0
        ? (discType === '%' ? itemsRawUsd * (Math.min(100, discVal) / 100) : Math.min(itemsRawUsd, discVal))
        : 0;
    if (discVal > 0 || discAmtUsd > 0 || (itemsRawUsd > totalUsd + 0.01)) {
        const shownDisc = discAmtUsd > 0 ? discAmtUsd : Math.max(0, itemsRawUsd - totalUsd);
        const lbl = discType === '%' && discVal > 0 ? `បញ្ចុះតម្លៃ (${discVal}%):` : 'បញ្ចុះតម្លៃ:';
        const valStr = shownDisc > 0 ? `-${fM(shownDisc)}` : (discType === '%' ? `-${discVal}%` : `-${fM(discVal)}`);
        html += `<tr style="background:#ffffff;"><td style="padding:3px 2px; font-weight:700; color:${inkColor};">${lbl}</td><td class="skm-rcpt-nowrap" style="padding:3px 2px; text-align:right; font-weight:800; color:${inkColor};">${valStr}</td></tr>`;
    }
    if (taxRate > 0) {
        html += `<tr style="background:#ffffff;"><td style="padding:3px 2px; font-weight:700; color:${inkColor};">VAT (${taxRate}%):</td><td class="skm-rcpt-nowrap" style="padding:3px 2px; text-align:right; font-weight:700; color:${inkColor};">បូកបញ្ចូល</td></tr>`;
    }
    html += `<tr style="background:#ffffff;">
        <td class="skm-rcpt-nowrap" style="padding:5px 2px 2px; font-weight:900; font-size:${fontPx + 1.5}px; color:${inkColor}; white-space:nowrap;">សរុបប្រាក់ (Total):</td>
        <td class="skm-rcpt-nowrap" style="padding:5px 2px 2px; text-align:right; font-weight:900; font-size:${fontPx + 2}px; color:${inkColor};">${fM(totalUsd)}</td>
    </tr>`;
    if (totalRiel > 0) {
        html += `<tr style="background:#ffffff;">
            <td style="padding:0 2px 4px;"></td>
            <td class="skm-rcpt-nowrap" style="padding:0 2px 4px; text-align:right; font-weight:800; font-size:${fontPx + 1}px; color:${inkColor};">${totalRiel.toLocaleString()} ៛</td>
        </tr>`;
    }

    const rUsd = parseFloat(inv.receivedUsd) || 0;
    const rRiel = parseFloat(inv.receivedRiel) || 0;
    const cUsd = parseFloat(inv.changeUsd) || 0;
    const cRiel = parseFloat(inv.changeRiel) || 0;

    if (status === 'paid' && (rUsd > 0 || rRiel > 0)) {
        const rParts = [];
        if (rUsd > 0) rParts.push(fM(rUsd));
        if (rRiel > 0) rParts.push(Math.round(rRiel).toLocaleString() + ' ៛');
        const cParts = (cUsd > 0 || cRiel > 0)
            ? [fM(cUsd), Math.round(cRiel).toLocaleString() + ' ៛']
            : ['$0.00'];
        html += `<tr style="background:#ffffff;"><td style="padding:4px 2px 2px; font-weight:700; color:${inkColor};">ប្រាក់ទទួល:</td><td class="skm-rcpt-nowrap" style="padding:4px 2px 2px; text-align:right; font-weight:700; color:${inkColor};">${rParts.join(' | ')}</td></tr>`;
        html += `<tr style="background:#ffffff;"><td style="padding:2px 2px; font-weight:700; color:${inkColor};">ប្រាក់អាប់:</td><td class="skm-rcpt-nowrap" style="padding:2px 2px; text-align:right; font-weight:800; color:${inkColor};">${cParts.join(' | ')}</td></tr>`;
    } else if (status === 'preorder') {
        const paidAmt = parseFloat(inv.paidUsd || inv.paidAmount || 0) || (rUsd + rRiel / rate);
        const remUsd = Math.max(0, totalUsd - paidAmt);
        html += `<tr style="background:#ffffff;"><td style="padding:4px 2px 2px; font-weight:700; color:${inkColor};">ប្រាក់កក់មុន:</td><td class="skm-rcpt-nowrap" style="padding:4px 2px 2px; text-align:right; font-weight:800; color:${inkColor};">${fM(paidAmt)}</td></tr>`;
        html += `<tr style="background:#ffffff;"><td style="padding:2px 2px; font-weight:800; color:${inkColor};">ប្រាក់នៅខ្វះ:</td><td class="skm-rcpt-nowrap" style="padding:2px 2px; text-align:right; font-weight:800; color:${inkColor};">${fM(remUsd)}</td></tr>`;
    }
    html += `</table></div>`;

    const rcptBakongId = (window.sysSettings && window.sysSettings.bakongId) ? String(window.sysSettings.bakongId).trim() : '';
    const rcptBakongName = (window.sysSettings && window.sysSettings.bakongName) ? window.sysSettings.bakongName : shopNm;
    const rcptQrUrl = hideIdentity
        ? ''
        : ((rcptBakongId && navigator.onLine && totalUsd > 0 && typeof window.getBakongQrImageUrl === 'function')
            ? window.getBakongQrImageUrl(rcptBakongId, rcptBakongName, totalUsd, 'USD')
            : (window.shopQR || window.sysSettings?.menuQR || ''));

    if (rcptQrUrl) {
        const qrTitle = (rcptBakongId && navigator.onLine && totalUsd > 0)
            ? 'ស្កេន Bakong KHQR (លោតលុយអូតូ)'
            : 'ស្កេនទូទាត់ប្រាក់ (Scan to Pay)';
        html += `<div style="text-align:center; margin-top:10px; border-top:${dashedRule}; padding-top:10px;">
            <p style="font-size:${fontPx}px; margin:0 0 6px; font-weight:800; color:${inkColor};">${qrTitle}</p>
            <img class="receipt-qr" crossorigin="anonymous" src="${rcptQrUrl}" style="width:${qrPx}px; height:${qrPx}px; object-fit:contain; display:block; margin:0 auto;">
        </div>`;
    }

    const footerText = hideIdentity
        ? 'សូមអរគុណ!'
        : ((window.sysSettings && window.sysSettings.receiptFooter)
            ? esc(window.sysSettings.receiptFooter).replace(/\n/g, '<br>')
            : 'សូមអរគុណ! សូមអញ្ជើញមកម្តងទៀត។');

    html += `<p style="text-align:center; font-size:${Math.max(10.5, subPx - 0.5)}px; font-weight:700; color:${inkColor}; margin:10px 0 4px;">(Rate: 1$ = ${rate.toLocaleString()}៛)</p>`;
    html += `<p style="text-align:center; font-size:${fontPx}px; font-weight:800; color:${inkColor}; margin:0;">${footerText}</p>`;
    html += `</div>`;
    return html;
};

window._skmScaleReceiptDomForConfig = function(rootEl, cfg) {
    if (!rootEl || !cfg) return;
    // Skip re-scaling if rootEl already contains our pre-styled Formal Boxed A4 invoice!
    if (rootEl.querySelector('.skm-a4-invoice')) {
        rootEl.querySelectorAll('table').forEach(t => { t.style.borderCollapse = 'collapse'; });
        return;
    }
    const isA4 = cfg.mode === 'A4' || (parseFloat(cfg.paperMm) || 80) >= 150;
    const targetBodyPx = Math.max(9, parseFloat(cfg.fontPx) || (isA4 ? 16 : 12));
    const targetTitlePx = Math.max(12, parseFloat(cfg.titlePx) || (isA4 ? 26 : 16));
    const targetLogoPx = parseInt(cfg.logoPx) || (isA4 ? 88 : 100);
    const targetQrPx = parseInt(cfg.qrPx) || (isA4 ? 108 : 170);
    const ratio = targetBodyPx / 12;

    rootEl.style.fontSize = `${targetBodyPx}px`;
    rootEl.style.lineHeight = isA4 ? '1.5' : '1.42';

    const allEls = Array.from(rootEl.querySelectorAll('*'));
    const origSizes = allEls.map(el => {
        if (el.tagName === 'IMG') return 0;
        const cs = window.getComputedStyle(el);
        return parseFloat(cs.fontSize) || 12;
    });

    allEls.forEach((el, i) => {
        if (el.tagName === 'IMG') {
            if (el.id === 'viewInvoiceLogo' || el.classList.contains('receipt-logo')) {
                el.style.width = `${targetLogoPx}px`;
                el.style.height = `${targetLogoPx}px`;
            } else if (el.classList.contains('receipt-qr') || /qr/i.test(el.alt || el.src || '')) {
                el.style.width = `${targetQrPx}px`;
                el.style.height = `${targetQrPx}px`;
            }
            return;
        }
        el.style.color = '#000000';
        if (el.tagName === 'TABLE') {
            el.style.borderCollapse = 'collapse';
            el.style.width = '100%';
        }
        if (el.id === 'viewShopName' || el.tagName === 'H2' || el.tagName === 'H3') {
            el.style.setProperty('font-size', `${targetTitlePx}px`, 'important');
        } else if (Math.abs(ratio - 1) > 0.05) {
            const base = origSizes[i] || 12;
            const scaled = Math.max(Math.round(targetBodyPx * 0.78), Math.round(base * ratio));
            el.style.setProperty('font-size', `${scaled}px`, 'important');
        }
        if (isA4 && (el.tagName === 'TH' || el.tagName === 'TD')) {
            el.style.padding = '8px 7px';
        }
    });
};

// 👁️ Hook window.viewInvoice -> Shows our Formal Boxed A4 Invoice right inside the View Modal when A4 is active!
(function installA4ViewInvoiceHook() {
    function wrapOne(fnName) {
        if (typeof window[fnName] !== 'function' || window[fnName].__skmA4BoxedWrapped) return;
        const origView = window[fnName];
        window[fnName] = function(id) {
            window.__skmViewingInvoiceId = id;
            window.__skmViewHideIdentity = false;
            const chk = document.getElementById('chkViewHideIdentity');
            if (chk) chk.checked = false;
            const res = origView.apply(this, arguments);
            if (typeof window.syncHideIdentityVisibility === 'function') window.syncHideIdentityVisibility();
            if (typeof window._skmRenderViewInvoiceModalPreview === 'function') window._skmRenderViewInvoiceModalPreview();
            return res;
        };
        window[fnName].__skmA4BoxedWrapped = true;
    }
    function wrapAll() {
        wrapOne('viewInvoice');
        wrapOne('viewInvoiceDetails');
        if (typeof window.syncHideIdentityVisibility === 'function') window.syncHideIdentityVisibility();
    }
    wrapAll();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wrapAll);
    window.addEventListener('load', wrapAll);
})();

window._skmCaptureNodeOrHtmlToPng = async function(nodeOrHtml, opts = {}) {
    if (typeof window._skmEnsureThermalReceiptResetCss === 'function') window._skmEnsureThermalReceiptResetCss();
    const h2c = await window._skmEnsureHtml2Canvas();
    if (document.fonts && document.fonts.ready) {
        try { await document.fonts.ready; } catch (_) {}
    }

    const cfg = (typeof window.getActiveReceiptConfig === 'function')
        ? window.getActiveReceiptConfig()
        : { downloadWidthPx: 380, downloadScale: 2, fontPx: 12 };

    const isMobileDevice = /Android|iPhone|iPad|iPod|Mobile|wv/i.test(navigator.userAgent || '')
        || (window.innerWidth <= 820 && ('ontouchstart' in window || navigator.maxTouchPoints > 0));

    const isA4Mode = cfg.mode === 'A4' || (parseFloat(cfg.paperMm) || 80) >= 150;
    const forThermalPrint = !isA4Mode && (opts.forThermalPrint !== false);
    const targetWidth = Math.max(260, Math.min(parseInt(cfg.downloadWidthPx) || (isA4Mode ? 780 : 380), isA4Mode ? 960 : (isMobileDevice ? 480 : 860)));
    let safeScale = forThermalPrint
        ? 2
        : Math.max(2, parseInt(cfg.downloadScale) || 2);
    if (!forThermalPrint) {
        if (isMobileDevice) safeScale = Math.min(safeScale, 2);
        else safeScale = Math.min(safeScale, 3);
    }

    const offscreenHost = document.createElement('div');
    if (!isA4Mode) offscreenHost.className = 'skm-thermal-receipt-root';
    const hostPad = isA4Mode ? 26 : (forThermalPrint ? 12 : 18);
    offscreenHost.style.cssText = `position:fixed; left:-99999px; top:0; width:${targetWidth}px; background:#ffffff; color:#000000; padding:${hostPad}px; box-sizing:border-box; z-index:-1; font-family:'Kantumruy Pro','Battambang',sans-serif;`;

    try {
        const isDomClone = typeof nodeOrHtml !== 'string';
        let contentRoot = null;
        if (!isDomClone) {
            const inner = document.createElement('div');
            inner.style.cssText = 'width:100%; background:#ffffff; color:#000000;';
            inner.innerHTML = nodeOrHtml;
            offscreenHost.appendChild(inner);
            contentRoot = inner;
        } else {
            const clone = nodeOrHtml.cloneNode(true);
            clone.removeAttribute('id');
            clone.style.cssText = 'width:100%; max-width:100%; background:#ffffff !important; color:#000000 !important; border:none !important; box-shadow:none !important; padding:0 !important; margin:0 !important; overflow:visible !important;';
            offscreenHost.appendChild(clone);
            contentRoot = clone;
        }

        document.body.appendChild(offscreenHost);
        if (isDomClone && typeof window._skmScaleReceiptDomForConfig === 'function') {
            window._skmScaleReceiptDomForConfig(contentRoot, cfg);
        } else {
            offscreenHost.querySelectorAll('table').forEach(el => {
                el.style.borderCollapse = 'collapse';
                el.style.width = '100%';
            });
        }

        const imgs = Array.from(offscreenHost.querySelectorAll('img'));
        await Promise.all(imgs.map(im => window._skmInlineImageForCanvas(im)));

        const estHeight = Math.max(120, offscreenHost.scrollHeight || 600);
        const maxCanvasH = forThermalPrint ? 4800 : 4200;
        if (estHeight * safeScale > maxCanvasH) {
            safeScale = Math.max(1.5, Math.floor((maxCanvasH / estHeight) * 10) / 10);
        }

        // Measure logo bounding boxes relative to offscreenHost before rasterizing so logo gets halftone while text/QR gets pure B&W snap
        const hostRect = offscreenHost.getBoundingClientRect();
        const logoBoxes = [];
        if (forThermalPrint) {
            offscreenHost.querySelectorAll('img.receipt-logo, #viewInvoiceLogo').forEach(lg => {
                const cs = window.getComputedStyle(lg);
                if (cs.display === 'none' || cs.visibility === 'hidden') return;
                const r = lg.getBoundingClientRect();
                if (r.width > 4 && r.height > 4) {
                    const x = Math.max(0, Math.floor((r.left - hostRect.left) * safeScale));
                    const y = Math.max(0, Math.floor((r.top - hostRect.top) * safeScale));
                    const w = Math.ceil(r.width * safeScale);
                    const h = Math.ceil(r.height * safeScale);
                    logoBoxes.push({ x, y, w, h, x2: x + w, y2: y + h });
                }
            });
        }

        const canvas = await h2c(offscreenHost, {
            backgroundColor: '#ffffff',
            scale: safeScale,
            useCORS: true,
            allowTaint: false,
            logging: false,
            imageTimeout: 1800,
            width: targetWidth,
            height: estHeight,
            windowWidth: targetWidth,
            scrollX: 0,
            scrollY: 0
        });

        if (forThermalPrint && typeof window._skmSharpenCanvasForThermal === 'function') {
            window._skmSharpenCanvasForThermal(canvas, logoBoxes);
        }

        return {
            dataUrl: canvas.toDataURL('image/png'),
            width: canvas.width,
            height: canvas.height
        };
    } finally {
        if (offscreenHost && offscreenHost.parentNode) {
            offscreenHost.parentNode.removeChild(offscreenHost);
        }
    }
};

window._skmPrintPngDataUrls = async function(pngDataUrls, customTitle = 'Print Receipt') {
    const urls = (Array.isArray(pngDataUrls) ? pngDataUrls : [pngDataUrls]).filter(Boolean);
    if (!urls.length) return false;

    const cfg = (typeof window.getActiveReceiptConfig === 'function')
        ? window.getActiveReceiptConfig()
        : { mode: '80mm', paperMm: 80, bodyMm: 76, padMm: 4, downloadWidthPx: 380 };

    const isA4 = cfg.mode === 'A4' || cfg.paperMm >= 150;
    const a4Pad = Math.max(8, cfg.padMm || 10);
    const pageCss = isA4
        ? `@page { size: A4 portrait; margin: 0 !important; }`
        : `@page { size: ${cfg.paperMm || 80}mm auto; margin: 0 !important; }`;

    const imgWrapStyle = isA4
        ? `width: 100%; max-width: 210mm; margin: 0 auto; padding: ${a4Pad}mm; box-sizing: border-box; text-align: center;`
        : `width: 100%; max-width: ${cfg.bodyMm || cfg.paperMm || 76}mm; margin: 0 auto; padding: ${Math.max(0.5, Math.min(2, (cfg.padMm || 2) / 2))}mm; box-sizing: border-box;`;

    const pagesHtml = urls.map((u, idx) =>
        `<div class="skm-png-page" style="${imgWrapStyle}${idx < urls.length - 1 ? ' page-break-after: always; break-after: page;' : ''}"><img src="${u}" style="width:100%; height:auto; display:block; margin:0 auto;" /></div>`
    ).join('');

    const fullPrintDoc = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title></title><style>
        ${pageCss}
        html, body { width: 100%; margin: 0; padding: 0; background: #fff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        img { image-rendering: -webkit-optimize-contrast; max-width: 100%; height: auto; display: block; }
    </style></head><body>${pagesHtml}</body></html>`;

    const sys = window.sysSettings || {};
    const preferDesktopSilent = (sys.silentPrintMode === 'desktop_silent' || sys.silentPrintMode === 'bridge');

    // Electron Desktop Path A: preload.js (window.SKM_DESKTOP.printStation)
    if (window.SKM_DESKTOP && window.SKM_DESKTOP.isDesktop && typeof window.SKM_DESKTOP.printStation === 'function' && (preferDesktopSilent || !sys.silentPrintMode || sys.silentPrintMode === 'browser')) {
        try {
            const res = await window.SKM_DESKTOP.printStation('CASHIER', fullPrintDoc, {
                printerName: (sys.cashierWinPrinter || '').trim(),
                copies: 1
            });
            if (res && res.ok !== false) return true;
        } catch (err) {
            console.warn('[SKM_DESKTOP printStation fallback -> iframe]', err);
        }
    }

    // Electron Desktop Path B: window.SKMDesktopBridge.printSilentHtml
    if (window.SKMDesktopBridge && window.SKMDesktopBridge.isDesktopApp && preferDesktopSilent) {
        try {
            const res = await window.SKMDesktopBridge.printSilentHtml({
                html: fullPrintDoc,
                deviceName: (sys.cashierWinPrinter || '').trim(),
                paperMm: cfg.paperMm || 80,
                title: customTitle
            });
            if (!res || res.ok !== false) return true;
        } catch (err) {
            console.warn('[SKMDesktopBridge printSilentHtml fallback -> iframe]', err);
        }
    }

    const oldFrame = document.getElementById('skmHiddenPrintFrame');
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'skmHiddenPrintFrame';
    iframe.style.cssText = 'position:fixed; right:0; bottom:0; width:0; height:0; border:0; visibility:hidden;';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(fullPrintDoc);
    doc.close();

    let printed = false;
    const doPrint = () => {
        if (printed) return;
        printed = true;
        try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
        } catch (e) {
            window.print();
        }
    };

    const imgs = Array.from(doc.querySelectorAll('img'));
    Promise.all(imgs.map(im => new Promise(res => {
        if (im.complete) return res();
        im.onload = res;
        im.onerror = res;
    }))).then(() => setTimeout(doPrint, 80));
    setTimeout(doPrint, 700);
    return true;
};

// 🖨️ Reprint Button inside Invoice View Modal:
// - A4 Mode: Prints Crisp Multi-Page Vector Boxed HTML (NO sliced rows across page breaks!)
// - Thermal 80mm / 58mm Mode: Prints Exact PNG identical to Download PNG
window.reprintInvoice = async function() {
    const captureArea = document.getElementById('invoiceCaptureArea');
    if (!captureArea) {
        if (typeof window.showToast === 'function') window.showToast('❌ រកមិនឃើញផ្ទាំងវិក្កយបត្រទេ!', true);
        return;
    }

    const inv = window._skmFindCurrentViewingInvoice();
    const invIdTxt = (inv && (inv.id || inv.invoiceNo)) || (document.getElementById('viewInvoiceIdDisplay')?.innerText || 'Receipt').trim();
    const cfg = (typeof window.getActiveReceiptConfig === 'function') ? window.getActiveReceiptConfig() : {};
    const isA4 = cfg.mode === 'A4' || (parseFloat(cfg.paperMm) || 80) >= 150;
    const hideId = Boolean(typeof window.isHideReceiptIdentityAllowed === 'function' && window.isHideReceiptIdentityAllowed() && window.__skmViewHideIdentity === true);
    const twoCopies = Boolean(window.__skmReceiptTwoCopies);

    if (!isA4 && window.SKMWebBtPrinter && window.SKMWebBtPrinter.isEnabled() && window.SKMWebBtPrinter.isConnected()) {
        const btHtml = inv ? window._skmBuildPngStyledReceiptHTML(inv, { hideIdentity: hideId, forThermalPrint: true }) : captureArea.innerHTML;
        await window.SKMWebBtPrinter.printHtml(btHtml, { title: invIdTxt, isPaid: false });
        if (twoCopies) {
            setTimeout(() => window.SKMWebBtPrinter.printHtml(btHtml, { title: invIdTxt, isPaid: false }), 900);
        }
        return;
    }

    // ✅ A4 Formal Vector Print (Zero sliced rows + repeating header across pages!)
    if (isA4) {
        const a4Single = inv ? window._skmBuildFormalA4InvoiceHTML(inv, { hideIdentity: hideId }) : captureArea.innerHTML;
        const a4Html = twoCopies ? (a4Single + '<div class="skm-page-break"></div>' + a4Single) : a4Single;
        if (typeof window.executePrint === 'function') {
            window.executePrint(a4Html, `Invoice - ${invIdTxt}`, { skipPngRaster: true });
            return;
        }
    }

    // ✅ Thermal 80mm / 58mm Native 203-DPI Vector Print (Razor-sharp Khmer fonts + Dark Floyd-Steinberg Logo + Zero broken strokes!)
    if (typeof window.showToast === 'function') window.showToast('🖨️ កំពុងបោះពុម្ព 80mm ច្បាស់ដិតខ្មៅ (Vector HD)...');
    try {
        const singleThermal = inv ? window._skmBuildPngStyledReceiptHTML(inv, { hideIdentity: hideId, forThermalPrint: true }) : captureArea.innerHTML;
        const finalThermal = twoCopies ? (singleThermal + '<div class="skm-page-break"></div>' + singleThermal) : singleThermal;
        if (typeof window._skmPrintThermalVectorHtml === 'function') {
            await window._skmPrintThermalVectorHtml(finalThermal, `Receipt - ${invIdTxt}`);
            return;
        }
    } catch (err) {
        console.warn('[SKM Thermal Vector Print Fallback]', err);
    }

    if (typeof window.executePrint === 'function') {
        const fbHtml = inv ? window._skmBuildPngStyledReceiptHTML(inv, { hideIdentity: hideId, forThermalPrint: true }) : captureArea.innerHTML;
        window.executePrint(twoCopies ? (fbHtml + '<div class="skm-page-break"></div>' + fbHtml) : fbHtml, `Receipt - ${invIdTxt}`, { skipPngRaster: true });
    }
};


// ==========================================
// 24. SMART OLD-INVOICE COST (COGS) & PROFIT RECALCULATION ENGINE (v12.51)
// Fixes negative Net Profit caused by old bills retaining wrong cost (e.g. KHR typed as USD)
// Syncs corrected Inventory costs -> Local invoices + Supabase pos_orders + pos_daily_summary!
// ==========================================
window._skmAnalyzeOldInvoiceCogs = function() {
    const invArr = Array.isArray(window.inventory) ? window.inventory : [];
    const ordArr = Array.isArray(window.invoices) ? window.invoices : [];
    const rate = parseFloat(window.cartRate || window.sysSettings?.exchangeRate || document.getElementById('globalExchangeRate')?.value || 4000) || 4000;

    const byId = new Map();
    const byCustom = new Map();
    const byName = new Map();
    const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

    invArr.forEach(p => {
        if (!p) return;
        if (p.id !== undefined && p.id !== null) byId.set(String(p.id), p);
        if (p.customId) byCustom.set(String(p.customId).trim().toLowerCase(), p);
        if (p.name) {
            const nk = norm(p.name);
            if (!byName.has(nk)) byName.set(nk, p);
        }
    });

    const findCurrentProd = (it) => {
        if (!it) return null;
        const baseId = String((it.isSpicyBowl && it.baseProdId) ? it.baseProdId : (it.id || '')).trim();
        if (baseId && byId.has(baseId)) return byId.get(baseId);
        if (it.customId && byCustom.has(String(it.customId).trim().toLowerCase())) return byCustom.get(String(it.customId).trim().toLowerCase());
        if (it.name && byName.has(norm(it.name))) return byName.get(norm(it.name));
        return null;
    };

    let totalRevenue = 0;
    let totalExpenses = 0;
    let oldTotalCogs = 0;
    let newTotalCogsAll = 0;
    let newTotalCogsAbnormal = 0;
    const allChanges = [];
    const abnormalChanges = [];
    const affectedInvAll = new Set();
    const affectedInvAbnormal = new Set();

    (window.expenses || []).forEach(exp => {
        if (!exp) return;
        const amt = parseFloat(exp.amount) || 0;
        if (amt > 0) totalExpenses += amt;
    });

    ordArr.forEach((inv, invIdx) => {
        if (!inv) return;
        const st = String(inv.status || 'unpaid').toLowerCase();
        if (st === 'void' || st === 'cancelled' || st === 'refunded') return;
        const totAmt = parseFloat(inv.totalAmount !== undefined ? inv.totalAmount : (inv.total || 0)) || 0;
        if (st === 'paid') totalRevenue += totAmt;
        else totalRevenue += (parseFloat(inv.paidUsd !== undefined ? inv.paidUsd : (inv.paidAmount || 0)) || 0);

        const invId = String(inv.id || inv.invoiceNo || `INV-${invIdx}`);
        const items = Array.isArray(inv.items) ? inv.items : [];

        items.forEach((it, itemIdx) => {
            if (!it) return;
            const qty = parseFloat(it.cartQty !== undefined ? it.cartQty : it.qty) || 1;
            const unitPrice = parseFloat(it.price) > 0 ? parseFloat(it.price) : ((parseFloat(it.riel) || 0) / rate);
            const origP = findCurrentProd(it);
            const storedCost = parseFloat(it.cost) || 0;
            const effectiveOldCost = storedCost > 0 ? storedCost : (origP ? (parseFloat(origP.cost) || 0) : 0);
            oldTotalCogs += effectiveOldCost * qty;

            let targetCost = effectiveOldCost;
            let sourceNote = '';
            let isKhrSuspect = false;

            if (Array.isArray(it.doseItems) && it.doseItems.length > 0) {
                let sumDoseCost = 0;
                it.doseItems.forEach(comp => {
                    const cp = byId.get(String(comp.id));
                    sumDoseCost += (cp ? (parseFloat(cp.cost) || 0) : 0) * (parseFloat(comp.qty) || 1);
                });
                if (sumDoseCost > 0) {
                    targetCost = Number(sumDoseCost.toFixed(4));
                    sourceNote = 'កញ្ចប់ថ្នាំផ្សំ (Dose Pack)';
                }
            } else if (origP) {
                const curInvCost = parseFloat(origP.cost) || 0;
                // Guard: if inventory itself still has KHR typed as USD, warn clearly!
                if (curInvCost >= 500 && unitPrice > 0 && curInvCost > unitPrice * 5 && (curInvCost / rate) <= unitPrice * 2.5) {
                    isKhrSuspect = true;
                    targetCost = Number((curInvCost / rate).toFixed(4));
                    sourceNote = `⚠️ ស្តុកនៅជាប់លុយរៀល (${curInvCost.toLocaleString()} ៛ ÷ ${rate})`;
                } else {
                    targetCost = curInvCost;
                    if (effectiveOldCost >= 500 && unitPrice > 0 && effectiveOldCost > unitPrice * 5) {
                        isKhrSuspect = true;
                        sourceNote = '🇰🇭 វិក្កយបត្រចាស់ច្រឡំលុយរៀល ➔ តម្លៃដើមថ្មីក្នុងស្តុក';
                    } else {
                        sourceNote = 'តាមតម្លៃដើមបច្ចុប្បន្នក្នុងស្តុក';
                    }
                }
            } else if (effectiveOldCost >= 500 && unitPrice > 0 && effectiveOldCost > unitPrice * 5 && (effectiveOldCost / rate) <= unitPrice * 2.5) {
                isKhrSuspect = true;
                targetCost = Number((effectiveOldCost / rate).toFixed(4));
                sourceNote = `🇰🇭 បម្លែងលុយរៀល (${effectiveOldCost.toLocaleString()} ៛ ÷ ${rate})`;
            }

            const diffPerUnit = effectiveOldCost - targetCost;
            const totalDiff = diffPerUnit * qty; // Positive = lowers COGS = increases Net Profit!
            const hasChange = Math.abs(diffPerUnit) > 0.001;
            const isAbnormal = hasChange && (
                isKhrSuspect ||
                (unitPrice > 0 && effectiveOldCost > unitPrice && targetCost <= unitPrice) ||
                (effectiveOldCost >= 100 && unitPrice > 0 && unitPrice < 50) ||
                (effectiveOldCost === 0 && targetCost > 0)
            );

            newTotalCogsAll += (hasChange ? targetCost : effectiveOldCost) * qty;
            newTotalCogsAbnormal += (isAbnormal ? targetCost : effectiveOldCost) * qty;

            if (hasChange) {
                const rec = {
                    invIdx,
                    itemIdx,
                    invId,
                    date: inv.date || '',
                    customer: inv.customerName || inv.customer || 'អតិថិជនទូទៅ',
                    itemName: it.name || it.title || 'ទំនិញ',
                    qty,
                    unitPrice,
                    oldCost: effectiveOldCost,
                    newCost: targetCost,
                    profitImpact: totalDiff,
                    isKhrSuspect,
                    isAbnormal,
                    sourceNote
                };
                allChanges.push(rec);
                affectedInvAll.add(invId);
                if (isAbnormal) {
                    abnormalChanges.push(rec);
                    affectedInvAbnormal.add(invId);
                }
            }
        });
    });

    allChanges.sort((a, b) => Math.abs(b.profitImpact) - Math.abs(a.profitImpact));
    abnormalChanges.sort((a, b) => Math.abs(b.profitImpact) - Math.abs(a.profitImpact));

    return {
        rate,
        totalRevenue,
        totalExpenses,
        oldTotalCogs,
        newTotalCogsAll,
        newTotalCogsAbnormal,
        oldNetProfit: totalRevenue - oldTotalCogs - totalExpenses,
        newNetProfitAll: totalRevenue - newTotalCogsAll - totalExpenses,
        newNetProfitAbnormal: totalRevenue - newTotalCogsAbnormal - totalExpenses,
        allChanges,
        abnormalChanges,
        affectedInvAllCount: affectedInvAll.size,
        affectedInvAbnormalCount: affectedInvAbnormal.size
    };
};

window.openRecalculateCogsModal = function() {
    const role = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
    if (role !== 'admin' && role !== 'manager') {
        if (typeof window.showToast === 'function') window.showToast('⛔ មានតែ Admin ឬ Manager ប៉ុណ្ណោះអាចប្រើមុខងារនេះបាន!', true);
        return;
    }

    let modal = document.getElementById('skmRecalcCogsModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'skmRecalcCogsModal';
        modal.style.cssText = 'display:none; position:fixed; inset:0; z-index:100050; background:rgba(2,6,23,0.82); justify-content:center; align-items:center; padding:12px; font-family:"Kantumruy Pro","Battambang","Nunito",sans-serif;';
        modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
        modal.innerHTML = `
            <div style="background:var(--bg-card,#0f172a); color:var(--text-main,#f8fafc); width:100%; max-width:900px; max-height:92vh; border-radius:18px; border:1px solid var(--border,rgba(148,163,184,0.28)); box-shadow:0 24px 60px rgba(0,0,0,0.55); display:flex; flex-direction:column; overflow:hidden;">
                <div style="padding:14px 18px; display:flex; justify-content:space-between; align-items:center; gap:10px; border-bottom:1px solid var(--border); background:rgba(16,185,129,0.1);">
                    <div>
                        <strong style="font-size:16px; color:#10b981;">💹 គណនាចំណេញ &amp; កែថ្លៃដើមវិក្កយបត្រចាស់ (Sync COGS ពីស្តុក)</strong>
                        <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">ជួសជុលប្រាក់ចំណេញដក (-) ពេលវិក្កយបត្រចាស់នៅជាប់តម្លៃដើមខុស ឬច្រឡំដាក់លុយរៀល (៛) ជាដុល្លារ ($)</div>
                    </div>
                    <button type="button" class="btn btn-outline" style="border:none; font-size:18px; padding:4px 10px;" onclick="document.getElementById('skmRecalcCogsModal').style.display='none'">✕</button>
                </div>
                <div id="skmRecalcCogsBody" style="padding:15px 18px; overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:12px;"></div>
            </div>`;
        document.body.appendChild(modal);
    }

    window.renderRecalculateCogsModal();
    modal.style.display = 'flex';
};

window.renderRecalculateCogsModal = function() {
    const body = document.getElementById('skmRecalcCogsBody');
    if (!body) return;
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
    const fM = (n) => (Number(n) < 0 ? '-$' : '$') + Math.abs(Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const a = window._skmAnalyzeOldInvoiceCogs();
    const profitGainAll = a.newNetProfitAll - a.oldNetProfit;

    const previewRows = a.allChanges.slice(0, 60).map((r, i) => `
        <div style="padding:9px 12px; border-radius:10px; border:1px solid var(--border); border-left:4px solid ${r.isKhrSuspect ? '#ef4444' : (r.isAbnormal ? '#f59e0b' : '#10b981')}; background:rgba(15,23,42,0.05); display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
            <div style="flex:1; min-width:220px;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span style="font-size:11px; font-weight:900; padding:1px 6px; border-radius:5px; background:rgba(148,163,184,0.2); font-family:monospace;">#${i + 1}</span>
                    ${r.isKhrSuspect ? '<span style="font-size:11px; font-weight:900; padding:2px 7px; border-radius:999px; background:rgba(239,68,68,0.16); color:#ef4444; border:1px solid rgba(239,68,68,0.35);">🇰🇭 ច្រឡំលុយរៀល</span>' : ''}
                    <strong style="font-size:13.5px;">${esc(r.itemName)}</strong>
                    <span style="font-size:11px; color:var(--text-muted); font-family:monospace;">[${esc(r.invId)}]</span>
                </div>
                <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">
                    ${esc(r.date)} • លក់ ${fM(r.unitPrice)} × ${r.qty} • ${esc(r.sourceNote)}
                </div>
            </div>
            <div style="text-align:right; font-size:12.5px; font-weight:800; white-space:nowrap;">
                <div>ដើម៖ <span style="color:#ef4444; text-decoration:line-through;">${fM(r.oldCost)}</span> ➔ <span style="color:#10b981;">${fM(r.newCost)}</span></div>
                <div style="font-size:11.5px; color:${r.profitImpact >= 0 ? '#10b981' : '#f59e0b'};">ចំណេញ៖ ${r.profitImpact >= 0 ? '+' : ''}${fM(r.profitImpact)}</div>
            </div>
        </div>
    `).join('');

    body.innerHTML = `
        <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(175px,1fr)); gap:9px;">
            <div style="padding:11px 13px; border-radius:12px; border:1px solid var(--border); background:rgba(15,23,42,0.06);">
                <div style="font-size:11px; color:var(--text-muted);">📉 ចំណេញសុទ្ធបច្ចុប្បន្ន (មុនកែ)</div>
                <div style="font-size:20px; font-weight:900; color:${a.oldNetProfit < 0 ? '#ef4444' : '#10b981'};">${fM(a.oldNetProfit)}</div>
                <div style="font-size:11px; color:var(--text-muted);">ថ្លៃដើមចាស់៖ ${fM(a.oldTotalCogs)}</div>
            </div>
            <div style="padding:11px 13px; border-radius:12px; border:1.5px solid #10b981; background:rgba(16,185,129,0.08);">
                <div style="font-size:11px; color:#10b981; font-weight:800;">✨ ចំណេញសុទ្ធថ្មី (ក្រោយកែតាមស្តុក)</div>
                <div style="font-size:20px; font-weight:900; color:${a.newNetProfitAll < 0 ? '#f59e0b' : '#10b981'};">${fM(a.newNetProfitAll)}</div>
                <div style="font-size:11px; color:var(--text-muted);">ថ្លៃដើមថ្មី៖ ${fM(a.newTotalCogsAll)} (${profitGainAll >= 0 ? '+' : ''}${fM(profitGainAll)})</div>
            </div>
            <div style="padding:11px 13px; border-radius:12px; border:1px solid var(--border); background:rgba(15,23,42,0.06);">
                <div style="font-size:11px; color:var(--text-muted);">🧾 វិក្កយបត្រជាប់ថ្លៃដើមខុស/ចាស់</div>
                <div style="font-size:20px; font-weight:900; color:#38bdf8;">${a.affectedInvAllCount} វិក្កយបត្រ</div>
                <div style="font-size:11px; color:var(--text-muted);">${a.allChanges.length} ធាតុ (ខុសធ្ងន់៖ ${a.abnormalChanges.length})</div>
            </div>
        </div>

        <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; justify-content:space-between; padding:10px 12px; border-radius:12px; border:1px dashed var(--primary,#10b981); background:rgba(16,185,129,0.06);">
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" id="skmBtnRecalcAll" class="btn btn-success" style="padding:8px 14px; font-size:12.5px; font-weight:800;" ${a.allChanges.length === 0 ? 'disabled' : ''} onclick="window.runRecalculateOldInvoicesCogs('all')">
                    ✅ អាប់ដេតថ្លៃដើមទាំងអស់តាមស្តុក (${a.allChanges.length} ធាតុ) + Cloud
                </button>
                <button type="button" id="skmBtnRecalcAbn" class="btn btn-warning" style="padding:8px 13px; font-size:12.5px; font-weight:800;" ${a.abnormalChanges.length === 0 ? 'disabled' : ''} onclick="window.runRecalculateOldInvoicesCogs('abnormal')">
                    🇰🇭 កែតែធាតុខុសធ្ងន់/លុយរៀល (${a.abnormalChanges.length})
                </button>
            </div>
            <button type="button" id="skmBtnResyncSum" class="btn btn-outline" style="padding:8px 12px; font-size:12px; border-color:#38bdf8; color:#38bdf8;" onclick="window.runRecalculateOldInvoicesCogs('summary_only')">
                ☁️ Sync ប្រវត្តិសង្ខេប Cloud ឡើងវិញ
            </button>
        </div>

        <div style="font-size:12px; color:var(--text-muted);">
            ${a.allChanges.length > 0
                ? `📋 បញ្ជីទំនិញក្នុងវិក្កយបត្រចាស់ដែលខុសពីតម្លៃដើមថ្មីក្នុងស្តុក (តម្រៀបតាមធំបំផុតមុន — បង្ហាញ ${Math.min(60, a.allChanges.length)} / ${a.allChanges.length})៖`
                : '✅ វិក្កយបត្រទាំងអស់មានថ្លៃដើមត្រូវគ្នានឹងស្តុកបច្ចុប្បន្នហើយ! បើ Dashboard នៅជាប់លេខចាស់ សូមចុច «☁️ Sync ប្រវត្តិសង្ខេប Cloud ឡើងវិញ»។'
            }
        </div>
        <div style="display:flex; flex-direction:column; gap:7px;">
            ${previewRows}
        </div>
    `;
};

window.runRecalculateOldInvoicesCogs = async function(mode = 'all') {
    const role = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
    if (role !== 'admin' && role !== 'manager') return;

    const btnAll = document.getElementById('skmBtnRecalcAll');
    const btnAbn = document.getElementById('skmBtnRecalcAbn');
    const btnSum = document.getElementById('skmBtnResyncSum');
    [btnAll, btnAbn, btnSum].forEach(b => { if (b) b.disabled = true; });

    try {
        const analysis = window._skmAnalyzeOldInvoiceCogs();
        const targetChanges = mode === 'abnormal'
            ? analysis.abnormalChanges
            : (mode === 'summary_only' ? [] : analysis.allChanges);

        const touchedInvoices = new Map();
        targetChanges.forEach(ch => {
            const inv = window.invoices && window.invoices[ch.invIdx];
            if (!inv || !Array.isArray(inv.items) || !inv.items[ch.itemIdx]) return;
            inv.items[ch.itemIdx].cost = ch.newCost;
            touchedInvoices.set(ch.invId, inv);
        });

        if (touchedInvoices.size > 0) {
            if (typeof window.showToast === 'function') {
                window.showToast(`⏳ កំពុងអាប់ដេតថ្លៃដើមលើវិក្កយបត្រ ${touchedInvoices.size} សន្លឹកឡើង Cloud...`);
            }
            window.SKM.safeSetItem(window.getBranchKey('invoices_pro'), JSON.stringify(window.SKM.slimInvoicesForLocal(window.invoices)));

            if (window.supabaseClient && navigator.onLine) {
                const branchId = window.SKM.getBranchId();
                const payload = Array.from(touchedInvoices.values()).map(inv => ({
                    id: String(inv.id || inv.invoiceNo),
                    branch_id: branchId,
                    customer_name: inv.customerName || inv.customer || 'អតិថិជនទូទៅ',
                    customer_phone: inv.customerPhone || inv.phone || '',
                    total_amount: parseFloat(inv.totalAmount !== undefined ? inv.totalAmount : (inv.total || 0)) || 0,
                    paid_amount: parseFloat(inv.paidUsd !== undefined ? inv.paidUsd : (inv.paidAmount || 0)) || 0,
                    status: inv.status || 'unpaid',
                    seller: inv.seller || inv.cashier || '',
                    order_data: (inv.items || []).map(window.SKM.slimInvoiceItem),
                    note: inv.note || '',
                    timestamp: inv.timestamp || Date.now()
                }));
                for (let i = 0; i < payload.length; i += 40) {
                    const { error } = await window.supabaseClient
                        .from('pos_orders')
                        .upsert(payload.slice(i, i + 40), { onConflict: 'id' });
                    if (error) console.warn('[SKM RecalcCOGS] pos_orders upsert warning:', error);
                }
            }
        }

        // Always force-recompute & overwrite Cloud pos_daily_summary so Dashboard updates immediately!
        if (window.SKM && window.SKM.dailySummary) {
            await window.SKM.dailySummary.syncCompleteLiveDays(true);
        }
        if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
        if (typeof window.logAction === 'function' && touchedInvoices.size > 0) {
            window.logAction('update', 'ប្រាក់ចំណេញ & ថ្លៃដើម (COGS)', touchedInvoices.size, `អាប់ដេតថ្លៃដើមវិក្កយបត្រចាស់ (${targetChanges.length} ធាតុ)`, window.activeUser);
        }
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        if (typeof window.renderUnpaid === 'function') window.renderUnpaid();
        if (typeof window.renderRecalculateCogsModal === 'function') window.renderRecalculateCogsModal();

        const fresh = window._skmAnalyzeOldInvoiceCogs();
        const profitTxt = (fresh.oldNetProfit < 0 ? '-$' : '$') + Math.abs(fresh.oldNetProfit).toFixed(2);
        if (typeof window.showToast === 'function') {
            window.showToast(
                mode === 'summary_only'
                    ? `✅ បាន Sync ប្រវត្តិសង្ខេប Cloud ឡើងវិញ! ចំណេញសុទ្ធ៖ ${profitTxt}`
                    : `✅ អាប់ដេតថ្លៃដើម ${touchedInvoices.size} វិក្កយបត្រ + Cloud ជោគជ័យ! ចំណេញសុទ្ធថ្មី៖ ${profitTxt}`
            );
        }
    } catch (err) {
        console.error('[SKM RecalcCOGS Error]', err);
        if (typeof window.showToast === 'function') window.showToast('❌ មានបញ្ហាក្នុងការអាប់ដេត៖ ' + (err?.message || 'Error'), true);
    } finally {
        [btnAll, btnAbn, btnSum].forEach(b => { if (b) b.disabled = false; });
    }
};
