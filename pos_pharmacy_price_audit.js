/**
 * ============================================================================
 * SKM INTEGRATE POS — PHARMACY PRICE, STOCK & INTERNET SPELL AUDIT PRO (v12.52)
 * File: pos_pharmacy_price_audit.js (Root Folder)
 *
 * STRICT DOUBLE LOCK (ZERO IMPACT ON OTHER BRANCHES):
 *   1) Branch MUST be "SAMPOVPICH" (or ERP `erpFeatures.priceAudit === true`)
 *   2) Admin Settings -> Tab 9 -> 9.4 `proFeatures.pharmacyPriceAudit === true` (Default OFF)
 *
 * Detects 6 Pharmacy Stock, Pricing & Spelling Issue Categories:
 *   [1] 🔴 តម្លៃលក់ទាបជាងតម្លៃដើម (Selling Below Cost + Estimated Loss)
 *   [2] 🔴 តម្លៃលក់ស្មើ $0 (Zero Selling Price + Revenue Risk)
 *   [3] 🟡 តម្លៃដើមស្មើ $0 (Missing Cost Price)
 *   [4] 🟠 ចំណេញ 0% ឬច្រឡំក្បៀស/ខ្នាត (0% Margin or >= Nx High Margin Typo)
 *   [5] 🟣 ទិន្នន័យស្ទួន និងខ្វះខាត (Duplicate Names, Missing Expiry, Zero Riel [Default OFF])
 *   [6] 🌐 អក្សរខុស / ឈ្មោះគ្មានលើ Internet (Online RxNav + Wikipedia + Local Typo Check)
 *
 * Smart User Authority ("✅ ទទួលថាត្រូវ" / "🙈 ទុកបែបនេះ"):
 *   - Fingerprint-based whitelist synced to LocalStorage + Cloud
 *   - Once user accepts a flagged name/price as correct, future re-scans ALWAYS follow the user
 *   - Automatically re-alerts ONLY if the product name/price is later edited to a new error
 *   - Full Re-scan button (🔄 ស្កេនឡើងវិញ) + Inline Name/Price/Expiry Quick Fix
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_PHARMACY_PRICE_AUDIT_READY__) return;
    window.__SKM_PHARMACY_PRICE_AUDIT_READY__ = true;

    const ALLOWED_BRANCH = 'SAMPOVPICH';

    const getBranch = () => (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || '').trim();
    const getPF = () => (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
    const isMgrOrAdmin = () => {
        const r = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
        return r === 'admin' || r === 'manager';
    };

    window.isPharmacyPriceAuditEnabled = function () {
        const ef = (window.sysSettings && window.sysSettings.erpFeatures) ? window.sysSettings.erpFeatures : {};
        if (ef.priceAudit === true) return true;
        return getBranch().toUpperCase() === ALLOWED_BRANCH && getPF().pharmacyPriceAudit === true;
    };

    const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const escJs = (s) => esc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
    const fUsd = (n) => '$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const toast = (msg, err = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, Boolean(err));
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };

    const DEFAULT_CFG = {
        highMult: 5,
        rules: {
            loss: true,
            zero_price: true,
            zero_cost: true,
            margin_anomaly: true,
            duplicate_name: true,
            missing_expiry: true,
            zero_riel: false,        // Default OFF (most shops convert USD->KHR automatically)
            web_spell: true,         // Online drug/product name & spelling verification
            softSaveWarning: true    // Soft non-blocking confirmation when saving risky price
        },
        ignored: {} // key: `${prodId}__${rule}` -> { fp, name, rule, acceptedByUser, ts }
    };

    function getCfgKey() {
        return `ks2_${getBranch()}_pharmacy_price_audit_cfg`;
    }

    function getWebSpellCacheKey() {
        return `ks2_${getBranch()}_pharmacy_web_spell_cache_v2`;
    }
    try { localStorage.removeItem(`ks2_${getBranch()}_pharmacy_web_spell_cache_v1`); } catch (_) {}

    function loadAuditCfg() {
        let parsed = {};
        try {
            const raw = localStorage.getItem(getCfgKey());
            if (raw) parsed = JSON.parse(raw) || {};
        } catch (_) {}
        const cloudCfg = (window.sysSettings && window.sysSettings.pharmacyPriceAuditCfg && typeof window.sysSettings.pharmacyPriceAuditCfg === 'object')
            ? window.sysSettings.pharmacyPriceAuditCfg : null;
        const base = cloudCfg ? Object.assign({}, parsed, cloudCfg) : parsed;
        return {
            highMult: Math.max(2, parseFloat(base.highMult) || DEFAULT_CFG.highMult),
            rules: Object.assign({}, DEFAULT_CFG.rules, base.rules || {}),
            ignored: Object.assign({}, (parsed.ignored || {}), (cloudCfg && cloudCfg.ignored ? cloudCfg.ignored : {}))
        };
    }

    function saveAuditCfg(cfg, syncCloud = false) {
        try { localStorage.setItem(getCfgKey(), JSON.stringify(cfg)); } catch (_) {}
        if (!window.sysSettings) window.sysSettings = {};
        window.sysSettings.pharmacyPriceAuditCfg = cfg;
        if (syncCloud && typeof window.saveData === 'function') {
            window.saveData(window.userAccounts).catch?.(() => {});
        }
    }

    const WEB_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days cache per unique term
    function loadWebSpellCache() {
        try {
            const raw = localStorage.getItem(getWebSpellCacheKey());
            const parsed = raw ? JSON.parse(raw) : {};
            return (parsed && typeof parsed === 'object') ? parsed : {};
        } catch (_) {
            return {};
        }
    }

    function saveWebSpellCache(cache) {
        try {
            const keys = Object.keys(cache || {});
            // Keep cache compact (max 2500 unique terms)
            if (keys.length > 2500) {
                keys.sort((a, b) => (cache[b]?.ts || 0) - (cache[a]?.ts || 0));
                const trimmed = {};
                keys.slice(0, 2000).forEach(k => { trimmed[k] = cache[k]; });
                localStorage.setItem(getWebSpellCacheKey(), JSON.stringify(trimmed));
                return;
            }
            localStorage.setItem(getWebSpellCacheKey(), JSON.stringify(cache));
        } catch (_) {}
    }

    function normName(s) {
        return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
    }

    function makeFingerprint(p, rule) {
        const c = (parseFloat(p.cost) || 0).toFixed(4);
        const pr = (parseFloat(p.price) || 0).toFixed(4);
        const r = (parseFloat(p.riel) || 0).toFixed(0);
        const exp = String(p.expiry || '').trim();
        const nm = normName(p.name);
        if (rule === 'loss' || rule === 'margin_anomaly') return `${c}|${pr}`;
        if (rule === 'zero_price') return `${pr}|${r}`;
        if (rule === 'zero_cost') return `${c}|${pr}`;
        if (rule === 'duplicate_name') return `${nm}`;
        if (rule === 'missing_expiry') return `${exp}`;
        if (rule === 'zero_riel') return `${r}|${pr}`;
        if (rule === 'web_spell') return `${nm}`;
        return `${c}|${pr}|${r}|${exp}|${nm}`;
    }

    function isIgnoredIssue(cfg, prodId, rule, fp) {
        const entry = cfg.ignored && cfg.ignored[`${prodId}__${rule}`];
        return Boolean(entry && entry.fp === fp);
    }

    function buildDecimalSuggestion(cost, price) {
        const hints = [];
        if (cost > 0 && price > 0) {
            const pDiv10 = price / 10;
            if (pDiv10 >= cost * 0.95 && pDiv10 <= cost * 2.5) {
                hints.push(`លក់អាចជា ${fUsd(pDiv10)} (ច្រឡំក្បៀសពី ${fUsd(price)})`);
            }
            const cMul10 = cost * 10;
            if (price >= cMul10 * 0.95 && price <= cMul10 * 2.5) {
                hints.push(`ដើមអាចជា ${fUsd(cMul10)} (ច្រឡំក្បៀសពី ${fUsd(cost)})`);
            }
        }
        return hints.join(' ឬ ');
    }

    function getActiveExchangeRate() {
        return parseFloat(window.cartRate || window.sysSettings?.exchangeRate || document.getElementById('globalExchangeRate')?.value || 4000) || 4000;
    }

    // Detect KHR (Riel) accidentally entered into USD ($) Cost or Price box (e.g. 12000 instead of $3.00)
    function detectKhrTypedAsUsd(cost, price) {
        const rate = getActiveExchangeRate();
        if (cost >= 500 && (price <= 0 || cost > price * 5)) {
            const conv = Number((cost / rate).toFixed(2));
            if (price <= 0 || (conv > 0 && conv <= price * 2.5)) {
                return {
                    field: 'cost',
                    rawVal: cost,
                    convertedVal: conv,
                    rate,
                    msg: `🇰🇭 សង្ស័យច្រឡំដាក់លុយរៀល (${cost.toLocaleString()} ៛) ក្នុងប្រអប់ដើម ($) ➔ គួរជា ${fUsd(conv)}`
                };
            }
        }
        if (price >= 500 && cost > 0 && price > cost * 20) {
            const conv = Number((price / rate).toFixed(2));
            if (conv >= cost * 0.5 && conv <= cost * 5) {
                return {
                    field: 'price',
                    rawVal: price,
                    convertedVal: conv,
                    rate,
                    msg: `🇰🇭 សង្ស័យច្រឡំដាក់លុយរៀល (${price.toLocaleString()} ៛) ក្នុងប្រអប់លក់ ($) ➔ គួរជា ${fUsd(conv)}`
                };
            }
        }
        return null;
    }

    // =========================================================================
    // SMART DRUG / PRODUCT NAME EXTRACTOR + LEVENSHTEIN TYPO ENGINE
    // =========================================================================
    const STOP_TOKENS = new Set([
        'mg', 'mcg', 'ug', 'g', 'gr', 'kg', 'ml', 'l', 'cc', 'iu', 'ui', 'cp', 'comp', 'comprime', 'gelule', 'gelules',
        'tab', 'tabs', 'tablet', 'tablets', 'cap', 'caps', 'capsule', 'capsules', 'softgel', 'pdr', 'sachets',
        'amp', 'vial', 'box', 'sachet', 'strip', 'pack', 'pcs', 'pc', 'bottle', 'btl', 'flacon', 'tube', 'suppo',
        'syrup', 'syr', 'sirop', 'susp', 'cream', 'creme', 'crème', 'gel', 'oint', 'ointment', 'pommade', 'drop', 'drops', 'collyre',
        'spray', 'inj', 'injection', 'powder', 'sol', 'solution', 'lotion', 'patch', 'balm', 'oil', 'paste', 'wash', 'soap',
        'fran', 'france', 'fr', 'thai', 'th', 'china', 'cn', 'viet', 'vn', 'kh', 'cam', 'usa', 'us', 'uk', 'ger', 'germany', 'eu',
        'india', 'indo', 'korea', 'kr', 'japan', 'jp', 'sp', 'sr', 'xr', 'er', 'cr', 'ds', 'od', 'bd', 'iv', 'im',
        'forte', 'fort', 'plus', 'extra', 'max', 'pro', 'junior', 'kids', 'kid', 'baby', 'adult', 'men', 'women', 'new', 'old',
        'ចិន', 'បារាំង', 'ថៃ', 'វៀតណាម', 'ខ្មែរ', 'ឥណ្ឌា', 'ឥណ្ឌូនេស៊ី', 'កូរ៉េ', 'ជប៉ុន', 'អាមេរិក', 'អាល្លឺម៉ង់', 'ស្វីស',
        'ប្រអប់', 'បន្ទះ', 'គ្រាប់', 'ដប', 'កំប៉ុង', 'កញ្ចប់', 'សន្លឹក', 'ដើម', 'គូ', 'តូច', 'ធំ',
        'ម្សៅ', 'ទឹក', 'លេប', 'លាប', 'បន្តក់', 'បាញ់', 'ចាក់', 'សុល', 'ជែល', 'ក្រែម', 'ប្រេង', 'ថ្នាំ'
    ]);

    // 💊 Curated Cambodia / French / ASEAN / Global Pharmacy Brands & Generics (Instant Verified — 0 false positives!)
    const KNOWN_PHARMACY_TERMS = new Set([
        // Cambodia / French / ASEAN flagship pharmacy brands
        'bioflor', 'berbenol', 'bioplacenton', 'bepanthen', 'bepanthene', 'bepanthenol', 'smecta', 'doliprane',
        'efferalgan', 'dafalgan', 'spasfon', 'gaviscon', 'maalox', 'phosphalugel', 'motilium', 'imodium',
        'ultralevure', 'toplexil', 'exomuc', 'mucomyst', 'fluimucil', 'bisolvon', 'mucosolvan', 'rhinathiol',
        'tiffy', 'decolgen', 'neozep', 'paracap', 'sara', 'panadol', 'tylenol', 'advil', 'nurofen', 'voltaren',
        'cataflam', 'ponstan', 'celebrex', 'arcoxia', 'mobec', 'mobic', 'feldene', 'augmentin', 'amoxil',
        'clamoxyl', 'zinnat', 'ceftin', 'rocephin', 'zithromax', 'klacid', 'flagyl', 'cipro', 'ciprocine',
        'oflocet', 'tavanic', 'bactrim', 'cotrim', 'noroxin', 'nexium', 'inexium', 'mopral', 'pariet',
        'coveram', 'coversyl', 'amlor', 'amlocor', 'norvasc', 'concor', 'cozaar', 'diovan', 'micardis',
        'plavix', 'lipitor', 'tahor', 'crestor', 'glucophage', 'diamicron', 'januvia', 'jardiance', 'forxiga',
        'ventolin', 'ventoline', 'symbicort', 'seretide', 'singulair', 'zyrtec', 'aerius', 'clarityne', 'telfast',
        'atarax', 'cypon', 'peritol', 'neurobion', 'enervon', 'berocca', 'supradyn', 'pharmaton', 'centrum',
        'caltrate', 'ostelin', 'biooil', 'fucidin', 'fucidine', 'fucicort', 'diprosone', 'dermovate', 'betnovate',
        'elomet', 'canesten', 'daktarin', 'nizoral', 'pevaryl', 'lamisil', 'zovirax', 'hirudoid', 'reparil',
        'counterpain', 'salonpas', 'betadine', 'biseptine', 'hexomedine', 'mercryl', 'strepsils', 'lysopaine',
        'oracortia', 'kamistad', 'tobrex', 'maxitrol', 'systane', 'refresh', 'visine', 'otipax', 'polydexa',
        'nasacort', 'nasonex', 'avamys', 'otrivin', 'sterimar', 'physiomer', 'marimer', 'oralite', 'oresol',
        'hydrite', 'enterogermina', 'lacteol', 'biogaia', 'normacol', 'duphalac', 'forlax', 'microlax', 'dulcolax',
        'daflon', 'proctolog', 'titanoreine', 'cystone', 'liv52', 'himcolin', 'septilin', 'rumalaya', 'essentiale',
        'legalon', 'carsil', 'cosamine', 'curcumaplus', 'cemol', 'nanvita', 'triplex', 'ferrovit', 'sangobion',
        'magneb6', 'spasmomen', 'duspatalin', 'debridat', 'meteospasmyl', 'primperan', 'vogalene', 'tiorfan',
        'ercefuryl', 'zentel', 'fugacar', 'combantrin', 'vermox', 'penipen', 'aspegic', 'kardegic', 'ultracet',
        'acupan', 'myonal', 'mydocalm', 'lasix', 'euthyrox', 'levothyrox', 'duphaston', 'utrogestan', 'marvelon',
        'mercilon', 'diane', 'yasmin', 'postinor', 'escapelle', 'alaxan', 'biogesic', 'solmux', 'robitussin',
        'vicks', 'gripe', 'bonjela', 'anbesol', 'kenalog', 'bactroban', 'mupirocin', 'neomycin', 'gentamicin',
        'terramycin', 'chloromycetin', 'ciproxin', 'ceclor', 'suprax', 'omnicef', 'azomax', 'rulid', 'rovamycine',
        'pyostacine', 'dalacin', 'monuril', 'diflucan', 'sporanox', 'mycostatin', 'nystatin', 'flagystatin',
        'polygynax', 'tergynan', 'gyno', 'lactacyd', 'saforelle', 'cetaphil', 'eucerin', 'bioderma', 'cerave',
        'cicaplast', 'cicalfate', 'biafine', 'madecassol', 'contractubex', 'dermatix', 'hiruscar', 'mederma',
        'glover', 'posen', 'colodium', 'coldamin', 'dinosaur', 'easysur',
        // Core INN / Generic drug names (EN + FR spellings)
        'paracetamol', 'acetaminophen', 'ibuprofen', 'ibuprofene', 'diclofenac', 'naproxen', 'meloxicam', 'piroxicam',
        'celecoxib', 'etoricoxib', 'mefenamic', 'aspirin', 'aspirine', 'tramadol', 'nefopam', 'ketoprofen', 'ketorolac',
        'amoxicillin', 'amoxicilline', 'ampicillin', 'ampicilline', 'cephalexin', 'cefalexin', 'cefixime', 'cefpodoxime',
        'cefuroxime', 'ceftriaxone', 'cefaclor', 'cefadroxil', 'cefdinir', 'azithromycin', 'azithromycine',
        'clarithromycin', 'clarithromycine', 'erythromycin', 'roxithromycin', 'clindamycin', 'doxycycline', 'tetracycline',
        'minocycline', 'metronidazole', 'tinidazole', 'secnidazole', 'ciprofloxacin', 'ciprofloxacine', 'levofloxacin',
        'ofloxacin', 'moxifloxacin', 'norfloxacin', 'sulfamethoxazole', 'trimethoprim', 'nitrofurantoin', 'fosfomycin',
        'fluconazole', 'itraconazole', 'ketoconazole', 'clotrimazole', 'miconazole', 'econazole', 'terbinafine', 'acyclovir',
        'valacyclovir', 'oseltamivir', 'albendazole', 'mebendazole', 'ivermectin', 'praziquantel',
        'omeprazole', 'esomeprazole', 'pantoprazole', 'lansoprazole', 'rabeprazole', 'dexlansoprazole', 'cimetidine',
        'famotidine', 'ranitidine', 'sucralfate', 'domperidone', 'metoclopramide', 'ondansetron', 'loperamide',
        'racecadotril', 'diosmectite', 'nifuroxazide', 'berberine', 'simethicone', 'simeticone', 'mebeverine',
        'trimebutine', 'phloroglucinol', 'hyoscine', 'buscopan', 'lactulose', 'macrogol', 'bisacodyl', 'sennosides',
        'amlodipine', 'nifedipine', 'losartan', 'valsartan', 'telmisartan', 'irbesartan', 'candesartan', 'olmesartan',
        'perindopril', 'enalapril', 'lisinopril', 'ramipril', 'captopril', 'bisoprolol', 'atenolol', 'metoprolol',
        'propranolol', 'nebivolol', 'carvedilol', 'furosemide', 'hydrochlorothiazide', 'indapamide', 'spironolactone',
        'clopidogrel', 'warfarin', 'rivaroxaban', 'apixaban', 'atorvastatin', 'rosuvastatin', 'simvastatin', 'fenofibrate',
        'metformin', 'metformine', 'gliclazide', 'glimepiride', 'glibenclamide', 'sitagliptin', 'vildagliptin',
        'empagliflozin', 'dapagliflozin', 'pioglitazone', 'insulin', 'insuline', 'levothyroxine', 'carbimazole',
        'allopurinol', 'febuxostat', 'colchicine', 'prednisolone', 'prednisone', 'dexamethasone', 'methylprednisolone',
        'betamethasone', 'hydrocortisone', 'triamcinolone', 'fluticasone', 'budesonide', 'mometasone',
        'cetirizine', 'levocetirizine', 'loratadine', 'desloratadine', 'fexofenadine', 'bilastine', 'chlorpheniramine',
        'diphenhydramine', 'promethazine', 'hydroxyzine', 'cyproheptadine', 'cinnarizine', 'betahistine', 'flunarizine',
        'dextromethorphan', 'bromhexine', 'ambroxol', 'carbocisteine', 'acetylcysteine', 'guaifenesin', 'salbutamol',
        'terbutaline', 'montelukast', 'theophylline', 'oxymetazoline', 'xylometazoline', 'phenylephrine', 'pseudoephedrine',
        'tolperisone', 'eperisone', 'baclofen', 'tizanidine', 'thiocolchicoside', 'gabapentin', 'pregabalin',
        'amitriptyline', 'sertraline', 'fluoxetine', 'escitalopram', 'alprazolam', 'diazepam', 'lorazepam', 'zolpidem',
        'sildenafil', 'tadalafil', 'finasteride', 'dutasteride', 'tamsulosin', 'alfuzosin', 'progesterone', 'dydrogesterone',
        'levonorgestrel', 'ethinylestradiol', 'tranexamic', 'exacyl', 'glucosamine', 'chondroitin', 'collagen',
        'vitamin', 'vitamine', 'multivitamin', 'calcium', 'magnesium', 'zinc', 'iron', 'ferrum', 'folic', 'omega',
        'probiotic', 'probiotique', 'saccharomyces', 'lactobacillus', 'diosmin', 'hesperidin', 'silymarin', 'curcumin'
    ]);

    // Block non-drug industrial chemicals & random non-medical words from ever appearing as auto-fix suggestions
    const BLOCKED_SUGGESTIONS = new Set([
        'bicolor', 'tricolor', 'benzenol', 'benzene', 'phenol', 'methanol', 'ethanol', 'toluene', 'xylene',
        'acetone', 'ammonia', 'cyanide', 'arsenic', 'methane', 'ethane', 'propane', 'butane', 'octane',
        'bachelor', 'bicycle', 'biplane', 'biofuel', 'biogas', 'biology', 'biopsy', 'biopic', 'bionic'
    ]);

    function isSafeDrugSuggestion(origWord, sugWord, source) {
        const o = String(origWord || '').trim().toLowerCase();
        const s = String(sugWord || '').trim().toLowerCase();
        if (!o || !s || o === s) return false;
        if (s.length < 4) return false;
        if (BLOCKED_SUGGESTIONS.has(s)) return false;
        // Reject multi-word suggestions when original primary is 1 word unless very close
        const oSingle = o.split(/\s+/)[0];
        const sSingle = s.split(/\s+/)[0];
        if (BLOCKED_SUGGESTIONS.has(sSingle)) return false;
        // Must share at least first 2 letters to prevent wildly unrelated swaps
        if (oSingle.slice(0, 2) !== sSingle.slice(0, 2)) return false;
        const dist = levenshtein(oSingle, sSingle);
        // Tight edit distance: max 1 typo for words < 10 chars, max 2 for long medical words >= 10 chars
        const maxDist = oSingle.length >= 10 ? 2 : 1;
        if (dist > maxDist) return false;
        // For RxNav/KnownDict/LocalStore sources, allow tight pharmacy matches; reject generic Wikipedia guesses!
        if (source === 'Wikipedia') return false;
        return true;
    }

    function findKnownPharmacyTypo(primary) {
        const low = String(primary || '').trim().toLowerCase();
        if (low.length < 5) return '';
        if (KNOWN_PHARMACY_TERMS.has(low)) return '';
        let best = '';
        let bestDist = 99;
        KNOWN_PHARMACY_TERMS.forEach(term => {
            if (Math.abs(term.length - low.length) > 2) return;
            if (term.slice(0, 2) !== low.slice(0, 2)) return;
            const d = levenshtein(low, term);
            const maxD = low.length >= 9 ? 2 : 1;
            if (d <= maxD && d < bestDist) {
                bestDist = d;
                best = term.charAt(0).toUpperCase() + term.slice(1);
            }
        });
        return best;
    }

    function levenshtein(a, b) {
        const s = String(a || '').toLowerCase();
        const t = String(b || '').toLowerCase();
        if (s === t) return 0;
        const m = s.length, n = t.length;
        if (!m) return n;
        if (!n) return m;
        if (Math.abs(m - n) > 3) return Math.abs(m - n);
        let prev = new Array(n + 1);
        let curr = new Array(n + 1);
        for (let j = 0; j <= n; j++) prev[j] = j;
        for (let i = 1; i <= m; i++) {
            curr[0] = i;
            for (let j = 1; j <= n; j++) {
                const cost = s[i - 1] === t[j - 1] ? 0 : 1;
                curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
            }
            const tmp = prev; prev = curr; curr = tmp;
        }
        return prev[n];
    }

    function extractSearchInfo(rawName) {
        let s = String(rawName || '').trim();
        if (!s) return { term: '', primary: '', lang: 'en', key: '', rawTokens: [] };

        // Separate Khmer script from Latin/digits & separate glued Latin+Numbers (e.g. Amlocor10mg -> Amlocor 10mg)
        let spaced = s
            .replace(/([a-zA-Z])([\u1780-\u17FF])/g, '$1 $2')
            .replace(/([\u1780-\u17FF])([a-zA-Z])/g, '$1 $2')
            .replace(/([a-zA-Z]{3,})(\d)/g, '$1 $2')
            .replace(/(\d)([a-zA-Z]{3,})/g, '$1 $2')
            .replace(/[()\[\]{}_,;:+*#@!?\\|]/g, ' ')
            .replace(/[-/]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const rawTokens = spaced.split(' ').filter(Boolean);
        const latinTokens = [];
        const khmerTokens = [];

        rawTokens.forEach(tok => {
            // Skip pure numbers or dosages like 500mg, 10ml, 2.5, 1/100
            if (/^\d+([.,]\d+)?(mg|mcg|ug|g|kg|ml|l|cc|iu|ui|%|s)?$/i.test(tok)) return;
            if (/^[\u1780-\u17FF]+$/.test(tok)) {
                if (!STOP_TOKENS.has(tok) && tok.length >= 2) khmerTokens.push(tok);
                return;
            }
            if (/^[a-zA-Z][a-zA-Z0-9']*$/.test(tok)) {
                const low = tok.toLowerCase();
                // Allow vitamin codes like B1, B6, B12, D3, C as secondary tokens if we already have or follow a word
                if (/^[a-z]\d{1,2}$/i.test(tok)) {
                    latinTokens.push(tok);
                    return;
                }
                if (tok.length >= 2) latinTokens.push(tok);
            }
        });

        // Filter out trailing dosage/country stop tokens while keeping the main brand/drug words
        const meaningfulLatin = latinTokens.filter(t => !STOP_TOKENS.has(t.toLowerCase()) && t.length >= 3);
        if (meaningfulLatin.length > 0) {
            const primary = meaningfulLatin[0];
            // Build search phrase (up to 3 words, keeping short connectors like "B1" if next to primary)
            const phraseParts = [];
            for (let i = 0; i < latinTokens.length && phraseParts.length < 3; i++) {
                const t = latinTokens[i];
                const low = t.toLowerCase();
                if (phraseParts.length > 0 && STOP_TOKENS.has(low) && !['plus', 'gel', 'cream', 'syrup', 'flu', 'skin'].includes(low)) continue;
                phraseParts.push(t);
            }
            const term = (phraseParts.join(' ') || primary).trim();
            return {
                term,
                primary,
                lang: 'en',
                key: `en:${term.toLowerCase()}`,
                rawTokens: latinTokens
            };
        }

        if (khmerTokens.length > 0) {
            const term = khmerTokens.slice(0, 3).join(' ').trim();
            return {
                term,
                primary: khmerTokens[0],
                lang: 'km',
                key: `km:${term}`,
                rawTokens: khmerTokens
            };
        }

        return { term: s, primary: s, lang: 'en', key: `raw:${normName(s)}`, rawTokens };
    }

    // Build local typo suggestions within the store's own inventory (works 100% offline!)
    function buildLocalInventoryTypoMap(inv) {
        const primaryFreq = new Map();
        const primaryOriginal = new Map();
        (inv || []).forEach(p => {
            if (!p || !p.name) return;
            const info = extractSearchInfo(p.name);
            if (info.lang !== 'en' || !info.primary || info.primary.length < 5) return;
            const k = info.primary.toLowerCase();
            primaryFreq.set(k, (primaryFreq.get(k) || 0) + 1);
            if (!primaryOriginal.has(k)) primaryOriginal.set(k, info.primary);
        });

        const frequentWords = [];
        primaryFreq.forEach((cnt, word) => {
            if (cnt >= 2) frequentWords.push(word);
        });

        const localTypos = new Map(); // lowWord -> suggestedCorrectWord
        primaryFreq.forEach((cnt, word) => {
            if (cnt !== 1 || word.length < 5) return;
            let best = null;
            for (let i = 0; i < frequentWords.length; i++) {
                const cand = frequentWords[i];
                if (cand === word || Math.abs(cand.length - word.length) > 1) continue;
                if (cand[0] !== word[0]) continue;
                if (levenshtein(word, cand) === 1) {
                    best = primaryOriginal.get(cand);
                    break;
                }
            }
            if (best) localTypos.set(word, best);
        });
        return localTypos;
    }

    // =========================================================================
    // ONLINE INTERNET SPELL & EXISTENCE VERIFIER (RxNorm + Wikipedia — 0 API Key)
    // =========================================================================
    let webScanRunning = false;
    let webScanAbort = false;
    let webScanProgress = { done: 0, total: 0, flagged: 0, currentTerm: '' };

    async function fetchJsonWithTimeout(url, ms = 6500) {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
        try {
            const resp = await fetch(url, {
                method: 'GET',
                mode: 'cors',
                credentials: 'omit',
                signal: ctrl ? ctrl.signal : undefined
            });
            if (!resp.ok) return null;
            return await resp.json();
        } catch (_) {
            return null;
        } finally {
            if (timer) clearTimeout(timer);
        }
    }

    function termMatchesTitleOrSnippet(term, primary, results) {
        if (!Array.isArray(results) || results.length === 0) return false;
        const lowTerm = String(term || '').toLowerCase().trim();
        const lowPri = String(primary || '').toLowerCase().trim();
        for (let i = 0; i < results.length; i++) {
            const title = String(results[i]?.title || '').toLowerCase();
            const snippet = String(results[i]?.snippet || '').replace(/<[^>]+>/g, '').toLowerCase();
            if (title === lowTerm || title === lowPri) return true;
            if (lowPri.length >= 4 && (title.includes(lowPri) || snippet.includes(lowPri))) return true;
            // Check each word of title for exact or distance-0 match
            const titleWords = title.split(/[^a-z0-9\u1780-\u17FF]+/).filter(Boolean);
            if (lowPri.length >= 4 && titleWords.some(w => w === lowPri || (w.length >= 5 && w.startsWith(lowPri)))) {
                return true;
            }
        }
        return false;
    }

    function isMedicalWikiResult(results) {
        if (!Array.isArray(results) || results.length === 0) return false;
        const medRe = /\b(drug|medication|medicine|pharmaceutical|brand|tablet|capsule|cream|gel|ointment|syrup|antibiotic|vitamin|probiotic|supplement|treatment|therapy|clinical|médicament|pharmacie|comprimé|gélule|sirop|pommade|crème|traitement|antiseptique|analgésique|antibiotique|probiotique|vitamine)\b/i;
        return results.some(r => medRe.test(`${r?.title || ''} ${String(r?.snippet || '').replace(/<[^>]+>/g, '')}`));
    }

    async function verifyTermOnInternet(info) {
        const term = info.term;
        const primary = info.primary;
        if (!term || term.length < 3) {
            return { status: 'verified', source: 'short', ts: Date.now() };
        }

        const lowPri = String(primary || '').toLowerCase();
        const lowTerm = String(term || '').toLowerCase();

        // 0. Instant check against built-in Cambodia / French / ASEAN / Global Pharmacy Dictionary
        if (KNOWN_PHARMACY_TERMS.has(lowPri) || KNOWN_PHARMACY_TERMS.has(lowTerm.replace(/\s+/g, ''))) {
            return { status: 'verified', source: 'PharmacyDict', matched: primary, ts: Date.now() };
        }

        // 1. If Latin term, check NIH ClinicalTables RxTerms (Official Pharmacy Drug DB)
        if (info.lang === 'en' && primary.length >= 4) {
            const rxData = await fetchJsonWithTimeout(
                `https://clinicaltables.nlm.nih.gov/api/rxterms/v3/search?terms=${encodeURIComponent(primary)}&maxList=3`,
                5000
            );
            if (Array.isArray(rxData) && Number(rxData[0]) > 0 && Array.isArray(rxData[1]) && rxData[1].length > 0) {
                const topMatch = String(rxData[1][0] || '').toLowerCase();
                if (topMatch.includes(lowPri)) {
                    return { status: 'verified', source: 'RxNorm', matched: rxData[1][0], ts: Date.now() };
                }
            }
        }

        // 2. Check Wikipedia Search API (Existence ONLY — NEVER accept random Wikipedia word guesses like "bicolor"!)
        const wikiHost = info.lang === 'km' ? 'km.wikipedia.org' : 'en.wikipedia.org';
        const wikiUrl = `https://${wikiHost}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(term)}&srinfo=totalhits&srlimit=3&format=json&origin=*`;
        const wData = await fetchJsonWithTimeout(wikiUrl, 6000);

        if (!wData || !wData.query) {
            return { status: 'error', source: 'network', ts: Date.now() };
        }

        const hits = Number(wData.query.searchinfo?.totalhits) || 0;
        const results = Array.isArray(wData.query.search) ? wData.query.search : [];

        if (hits > 0 && termMatchesTitleOrSnippet(term, primary, results)) {
            return { status: 'verified', source: 'Wikipedia', matched: results[0]?.title || term, ts: Date.now() };
        }

        // 3. Fallback: test primary word alone or CamelCase split on EN Wikipedia
        const camelSplit = primary.replace(/([a-z])([A-Z])/g, '$1 $2');
        const altQuery = (lowTerm !== lowPri)
            ? primary
            : (camelSplit !== primary ? camelSplit : '');

        if (altQuery && altQuery.length >= 4) {
            const wAlt = await fetchJsonWithTimeout(
                `https://${wikiHost}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(altQuery)}&srinfo=totalhits&srlimit=3&format=json&origin=*`,
                5500
            );
            if (wAlt && wAlt.query) {
                const altHits = Number(wAlt.query.searchinfo?.totalhits) || 0;
                const altRes = Array.isArray(wAlt.query.search) ? wAlt.query.search : [];
                if (altHits > 0 && termMatchesTitleOrSnippet(altQuery, altQuery.split(' ')[0], altRes)) {
                    return { status: 'verified', source: 'Wikipedia', matched: altRes[0]?.title || altQuery, ts: Date.now() };
                }
            }
        }

        // 4. Check French Wikipedia (fr.wikipedia.org) — covers French pharmacy brands sold in Cambodia!
        if (info.lang === 'en' && primary.length >= 4) {
            const frData = await fetchJsonWithTimeout(
                `https://fr.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(primary)}&srinfo=totalhits&srlimit=3&format=json&origin=*`,
                5000
            );
            if (frData && frData.query) {
                const frHits = Number(frData.query.searchinfo?.totalhits) || 0;
                const frRes = Array.isArray(frData.query.search) ? frData.query.search : [];
                if (frHits > 0 && termMatchesTitleOrSnippet(primary, primary, frRes) && isMedicalWikiResult(frRes)) {
                    return { status: 'verified', source: 'FR-Wiki', matched: frRes[0]?.title || primary, ts: Date.now() };
                }
            }
        }

        // 5. Check tight typo suggestion from Known Pharmacy Dictionary first (high accuracy!)
        if (info.lang === 'en' && primary.length >= 5) {
            const dictSug = findKnownPharmacyTypo(primary);
            if (dictSug && isSafeDrugSuggestion(primary, dictSug, 'PharmacyDict')) {
                return { status: 'typo', source: 'PharmacyDict', suggestion: dictSug, term, primary, ts: Date.now() };
            }
        }

        // 6. Fallback: RxNav Spelling Suggestions API (STRICTLY filtered — no industrial chemicals or distant guesses!)
        if (info.lang === 'en' && primary.length >= 5) {
            const rxSugData = await fetchJsonWithTimeout(
                `https://rxnav.nlm.nih.gov/REST/spellingsuggestions.json?name=${encodeURIComponent(primary)}`,
                5000
            );
            const sugs = rxSugData?.suggestionGroup?.suggestionList?.suggestion;
            if (Array.isArray(sugs) && sugs.length > 0) {
                for (let i = 0; i < Math.min(3, sugs.length); i++) {
                    const cand = String(sugs[i]).trim();
                    if (cand.toLowerCase() === lowPri) {
                        return { status: 'verified', source: 'RxNav', matched: cand, ts: Date.now() };
                    }
                    if (isSafeDrugSuggestion(primary, cand, 'RxNav')) {
                        return { status: 'typo', source: 'RxNav', suggestion: cand, term, primary, ts: Date.now() };
                    }
                }
            }
        }

        // Not found in RxNorm / PharmacyDict / EN-FR Wikipedia — flag cleanly WITHOUT bogus auto-fix guesses!
        return {
            status: 'not_found',
            source: 'Internet',
            suggestion: '',
            term,
            primary,
            ts: Date.now()
        };
    }

    // =========================================================================
    // CORE AUDIT SCANNER (Runs in <10ms locally, 0 Supabase Egress)
    // =========================================================================
    function runPharmacyStockAudit(customInventory) {
        const cfg = loadAuditCfg();
        const webCache = loadWebSpellCache();
        const inv = Array.isArray(customInventory) ? customInventory : (window.inventory || []);
        const rules = cfg.rules;
        const highMult = cfg.highMult || 5;

        const issues = {
            loss: [],
            zero_price: [],
            zero_cost: [],
            margin_anomaly: [],
            duplicate_name: [],
            missing_expiry: [],
            zero_riel: [],
            web_spell: []
        };
        const ignoredItems = [];
        let totalEstLoss = 0;
        let totalZeroPriceRisk = 0;

        // Pre-count normalized names for duplicate detection
        const nameMap = new Map();
        inv.forEach(p => {
            if (!p || !p.name) return;
            const k = normName(p.name);
            if (!k) return;
            if (!nameMap.has(k)) nameMap.set(k, []);
            nameMap.get(k).push(p);
        });

        const localTypoMap = rules.web_spell ? buildLocalInventoryTypoMap(inv) : new Map();

        const pushOrIgnore = (rule, p, meta) => {
            const fp = makeFingerprint(p, rule);
            const ignoredEntry = cfg.ignored && cfg.ignored[`${p.id}__${rule}`];
            const itemObj = {
                key: `${p.id}__${rule}`,
                rule,
                fp,
                prod: p,
                acceptedByUser: Boolean(ignoredEntry && ignoredEntry.acceptedByUser),
                ...meta
            };
            if (isIgnoredIssue(cfg, p.id, rule, fp)) {
                ignoredItems.push(itemObj);
            } else {
                issues[rule].push(itemObj);
                if (rule === 'loss') totalEstLoss += (meta.estImpact || 0);
                if (rule === 'zero_price') totalZeroPriceRisk += (meta.estImpact || 0);
            }
        };

        inv.forEach(p => {
            if (!p || !p.name) return;
            const cost = parseFloat(p.cost) || 0;
            const price = parseFloat(p.price) || 0;
            const riel = parseFloat(p.riel) || 0;
            const qty = Math.max(0, parseFloat(p.qty) || 0);

            // 1. Selling below cost (also detects KHR accidentally typed as USD!)
            const khrIssue = detectKhrTypedAsUsd(cost, price);
            if (rules.loss && price > 0 && cost > price) {
                const lossPerUnit = cost - price;
                const estLoss = lossPerUnit * qty;
                pushOrIgnore('loss', p, {
                    severity: 'critical',
                    label: (khrIssue && khrIssue.field === 'cost') ? '🇰🇭 ដើមច្រឡំលុយរៀល (៛→$)' : 'តម្លៃលក់ទាបជាងដើម',
                    detail: `ដើម ${fUsd(cost)} • លក់ ${fUsd(price)} (ខាត ${fUsd(lossPerUnit)}/ឯកតា${qty > 0 ? ` • ស្តុក ${qty} = ខាត -${fUsd(estLoss)}` : ''})`,
                    hint: (khrIssue && khrIssue.field === 'cost') ? khrIssue.msg : 'ពិនិត្យខ្នាត (កេស/ឡូ ទល់ ប្រអប់/បន្ទះ) ឬក្បៀសទសភាគ',
                    khrFix: (khrIssue && khrIssue.field === 'cost') ? khrIssue : null,
                    estImpact: estLoss
                });
            }

            // 2. Selling price = $0 (and no Riel price)
            if (rules.zero_price && price <= 0 && riel <= 0) {
                const risk = cost * qty;
                pushOrIgnore('zero_price', p, {
                    severity: 'critical',
                    label: 'តម្លៃលក់ស្មើ $0',
                    detail: `លក់ $0.00 • ដើម ${fUsd(cost)} • ស្តុក ${qty}${risk > 0 ? ` (ហានិភ័យបាត់ ${fUsd(risk)})` : ''}`,
                    hint: 'ពេលស្កេនលក់លើ POS នឹងគិត $0 — សូមដាក់តម្លៃ ឬចុច «ទុកបែបនេះ» បើជាទំនិញថែម (FOC)',
                    estImpact: risk
                });
            }

            // 3. Cost price = $0 while selling price > 0
            if (rules.zero_cost && price > 0 && cost <= 0) {
                pushOrIgnore('zero_cost', p, {
                    severity: 'warn',
                    label: 'តម្លៃដើមស្មើ $0',
                    detail: `ដើម $0.00 • លក់ ${fUsd(price)} • ស្តុក ${qty}`,
                    hint: 'ធ្វើឱ្យរបាយការណ៍ប្រាក់ចំណេញកើនលើសការពិត — គួរបញ្ចូលថ្លៃដើម',
                    estImpact: 0
                });
            }

            // 4. 0% margin OR abnormally high margin (decimal/unit typo)
            if (rules.margin_anomaly && price > 0 && cost > 0) {
                if (Math.abs(price - cost) < 0.001) {
                    pushOrIgnore('margin_anomaly', p, {
                        severity: 'medium',
                        label: 'ចំណេញ 0% (លក់ស្មើដើម)',
                        detail: `ដើម ${fUsd(cost)} • លក់ ${fUsd(price)} (ចំណេញ 0%)`,
                        hint: 'បើចង់លក់ស្មើដើមដើម្បីទាញភ្ញៀវ សូមចុច «🙈 ទុកបែបនេះ»',
                        estImpact: 0
                    });
                } else if (price >= cost * highMult) {
                    const ratio = (price / cost).toFixed(1);
                    const decHint = buildDecimalSuggestion(cost, price);
                    const isKhrPrice = Boolean(khrIssue && khrIssue.field === 'price');
                    pushOrIgnore('margin_anomaly', p, {
                        severity: isKhrPrice ? 'critical' : 'medium',
                        label: isKhrPrice ? '🇰🇭 លក់ច្រឡំលុយរៀល (៛→$)' : `ចំណេញខ្ពស់ខុសធម្មតា (${ratio}×)`,
                        detail: `ដើម ${fUsd(cost)} • លក់ ${fUsd(price)} (ខ្ពស់ជាងដើម ${ratio} ដង)`,
                        hint: isKhrPrice ? khrIssue.msg : (decHint || `ខ្ពស់ជាងកម្រិត ${highMult}× — ពិនិត្យក្បៀសទសភាគ ឬខ្នាត`),
                        khrFix: isKhrPrice ? khrIssue : null,
                        estImpact: 0
                    });
                }
            }

            // 5a. Duplicate name
            if (rules.duplicate_name) {
                const grp = nameMap.get(normName(p.name));
                if (grp && grp.length > 1) {
                    pushOrIgnore('duplicate_name', p, {
                        severity: 'info',
                        label: `ឈ្មោះស្ទួន (${grp.length} មុខ)`,
                        detail: `កូដ៖ ${p.customId || p.id} • ដើម ${fUsd(cost)} • លក់ ${fUsd(price)} • ស្តុក ${qty}`,
                        hint: 'ពិនិត្យមើលថាតើជាកម្រិត/ខ្នាតផ្សេងគ្នា ឬបង្កើតស្ទួនលើស ១',
                        estImpact: 0
                    });
                }
            }

            // 5b. Missing expiry date
            if (rules.missing_expiry && (!p.expiry || !String(p.expiry).trim())) {
                pushOrIgnore('missing_expiry', p, {
                    severity: 'info',
                    label: 'ខ្វះថ្ងៃផុតកំណត់',
                    detail: `កូដ៖ ${p.customId || p.id} • ប្រភេទ៖ ${p.category || '-'} • ស្តុក ${qty}`,
                    hint: 'បញ្ចូលថ្ងៃផុតកំណត់ដើម្បីការពារលក់ថ្នាំហួសកាលបរិច្ឆេទ (ឬចុចរំលងសម្រាប់សម្ភារៈពេទ្យ)',
                    estImpact: 0
                });
            }

            // 5c. Zero Riel (Default OFF)
            if (rules.zero_riel && price > 0 && riel <= 0) {
                pushOrIgnore('zero_riel', p, {
                    severity: 'info',
                    label: 'តម្លៃរៀល (៛) = 0',
                    detail: `លក់ ${fUsd(price)} • តម្លៃរៀល 0 ៛`,
                    hint: 'បើប្រើ POS គុណអត្រាប្តូរប្រាក់អូតូ អាចបិទច្បាប់នេះក្នុង «⚙️ កំណត់ច្បាប់»',
                    estImpact: 0
                });
            }

            // 6. Online Internet Name / Typo Check (Known Pharmacy Dict + Cached Internet Results + Local Store Typo Check)
            if (rules.web_spell) {
                const info = extractSearchInfo(p.name);
                const lowPri = String(info.primary || '').toLowerCase();
                const lowTermCompact = String(info.term || '').toLowerCase().replace(/\s+/g, '');
                const isKnownBrand = Boolean(lowPri && (KNOWN_PHARMACY_TERMS.has(lowPri) || KNOWN_PHARMACY_TERMS.has(lowTermCompact)));

                if (!isKnownBrand) {
                    const cached = info.key ? webCache[info.key] : null;
                    const cacheFresh = cached && (Date.now() - (cached.ts || 0) < WEB_CACHE_TTL_MS);
                    const localSug = (info.lang === 'en' && info.primary) ? localTypoMap.get(lowPri) : '';
                    const dictSug = (info.lang === 'en' && info.primary) ? findKnownPharmacyTypo(info.primary) : '';

                    if (cacheFresh && (cached.status === 'typo' || cached.status === 'not_found')) {
                        const rawCachedSug = (cached.suggestion && isSafeDrugSuggestion(info.primary, cached.suggestion, cached.source)) ? cached.suggestion : '';
                        const sugWord = rawCachedSug || dictSug || localSug || '';
                        const isTypo = Boolean(sugWord);
                        pushOrIgnore('web_spell', p, {
                            severity: isTypo ? 'medium' : 'critical',
                            label: isTypo ? '🌐 អាចសរសេរខុសអក្សរ' : '🌐 គ្មានក្នុងបញ្ជីឱសថអន្តរជាតិ',
                            detail: isTypo
                                ? `ពាក្យស្កេន៖ "${info.term}" • ស្នើកែជា៖ "${sugWord}" (ប្រភព៖ ${rawCachedSug ? (cached.source || 'RxNav') : (dictSug ? 'បញ្ជីឱសថ' : 'ក្នុងស្តុក')})`
                                : `ពាក្យស្កេន៖ "${info.term}" — មិនឃើញក្នុងបញ្ជីឱសថអន្តរជាតិ (អាចជាម៉ាកថ្មី/ម៉ាកក្នុងតំបន់ ឬខុសអក្សរ)`,
                            hint: 'ចុច «🔎 Google (ថ្នាំ)» ដើម្បីផ្ទៀងរូបប្រអប់ថ្នាំ — បើឈ្មោះត្រឹមត្រូវ សូមចុច «✅ ទទួលថាត្រូវ» (ប្រព័ន្ធនឹងតាមអ្នក លែងចាប់ទៀត)',
                            suggestion: sugWord,
                            searchTerm: info.term,
                            primaryTerm: info.primary,
                            searchLang: info.lang,
                            estImpact: 0
                        });
                    } else if (!cacheFresh && (dictSug || localSug)) {
                        const sugWord = dictSug || localSug;
                        pushOrIgnore('web_spell', p, {
                            severity: 'medium',
                            label: dictSug ? '💊 សង្ស័យខុសអក្សរឈ្មោះថ្នាំ' : '🔤 សង្ស័យខុសអក្សរ (ក្នុងស្តុក)',
                            detail: `ពាក្យ "${info.primary}" ស្រដៀងនឹង "${sugWord}"`,
                            hint: 'អាចចុច «✨ កែឈ្មោះ», «🔎 Google (ថ្នាំ)» ឬ «✅ ទទួលថាត្រូវ» បើឈ្មោះនេះពិតជាត្រឹមត្រូវ',
                            suggestion: sugWord,
                            searchTerm: info.term,
                            primaryTerm: info.primary,
                            searchLang: info.lang,
                            estImpact: 0
                        });
                    }
                }
            }
        });

        const coreIssues = [
            ...issues.loss,
            ...issues.zero_price,
            ...issues.margin_anomaly,
            ...issues.zero_cost,
            ...issues.duplicate_name
        ];

        return {
            cfg,
            issues,
            coreIssues,
            ignoredItems,
            totalItems: inv.filter(p => p && p.name).length,
            coreCount: coreIssues.length,
            webSpellCount: issues.web_spell.length,
            totalEstLoss,
            totalZeroPriceRisk
        };
    }

    // =========================================================================
    // STYLES
    // =========================================================================
    function ensureAuditStyles() {
        if (document.getElementById('skmPhAuditStyles')) return;
        const st = document.createElement('style');
        st.id = 'skmPhAuditStyles';
        st.textContent = `
            .skm-pa-bg { display:none; position:fixed; inset:0; z-index:100040; background:rgba(2,6,23,0.82); justify-content:center; align-items:center; padding:12px; font-family:'Kantumruy Pro','Battambang','Nunito',sans-serif; }
            .skm-pa-bg.open { display:flex; }
            .skm-pa-box { background:var(--bg-card,#0f172a); color:var(--text-main,#f8fafc); width:100%; max-width:1020px; max-height:92vh; border-radius:18px; border:1px solid var(--border,rgba(148,163,184,0.28)); box-shadow:0 24px 60px rgba(0,0,0,0.55); display:flex; flex-direction:column; overflow:hidden; }
            .skm-pa-head { padding:13px 16px; display:flex; justify-content:space-between; align-items:center; gap:8px; border-bottom:1px solid var(--border); background:rgba(16,185,129,0.1); flex-wrap:wrap; }
            .skm-pa-body { padding:13px 16px; overflow-y:auto; flex:1; display:flex; flex-direction:column; gap:11px; }
            .skm-pa-kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:8px; }
            .skm-pa-kpi { padding:10px 12px; border-radius:12px; border:1px solid var(--border); background:rgba(15,23,42,0.06); }
            .skm-pa-tabs { display:flex; gap:6px; flex-wrap:wrap; }
            .skm-pa-tab { padding:6px 11px; border-radius:999px; border:1px solid var(--border); background:transparent; color:var(--text-main); font-size:12px; font-weight:800; cursor:pointer; transition:0.15s; }
            .skm-pa-tab.active { background:var(--primary,#10b981); color:#fff; border-color:var(--primary,#10b981); }
            .skm-pa-list { display:flex; flex-direction:column; gap:8px; }
            .skm-pa-row { padding:10px 12px; border-radius:12px; border:1px solid var(--border); background:rgba(15,23,42,0.04); display:flex; flex-direction:column; gap:7px; }
            .skm-pa-row.dup-pair-a { border-left:4px solid #8b5cf6; }
            .skm-pa-row.dup-pair-b { border-left:4px solid #06b6d4; }
            .skm-pa-row.web-spell-row { border-left:4px solid #0ea5e9; }
            .skm-pa-group-hdr { padding:5px 10px; border-radius:8px; background:rgba(139,92,246,0.12); border:1px dashed rgba(139,92,246,0.45); font-size:11.5px; font-weight:900; color:#a78bfa; display:flex; justify-content:space-between; align-items:center; margin-top:4px; }
            :root.light-theme .skm-pa-group-hdr { color:#6d28d9; background:rgba(139,92,246,0.08); }
            .skm-pa-idx { display:inline-flex; align-items:center; justify-content:center; min-width:24px; height:20px; padding:0 6px; border-radius:6px; background:rgba(148,163,184,0.18); color:var(--text-muted); font-size:10.5px; font-weight:900; font-family:monospace; }
            .skm-pa-row-top { display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap; }
            .skm-pa-badge { display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:900; white-space:nowrap; }
            .skm-pa-badge.critical { background:rgba(239,68,68,0.16); color:#ef4444; border:1px solid rgba(239,68,68,0.35); }
            .skm-pa-badge.medium { background:rgba(245,158,11,0.16); color:#f59e0b; border:1px solid rgba(245,158,11,0.35); }
            .skm-pa-badge.warn { background:rgba(234,179,8,0.16); color:#eab308; border:1px solid rgba(234,179,8,0.35); }
            .skm-pa-badge.info { background:rgba(56,189,248,0.16); color:#38bdf8; border:1px solid rgba(56,189,248,0.35); }
            .skm-pa-inline-edit { display:flex; gap:6px; flex-wrap:wrap; align-items:center; padding-top:6px; border-top:1px dashed var(--border); }
            .skm-pa-inline-edit input { width:92px; height:32px; padding:3px 7px; font-size:12.5px; font-weight:800; border-radius:7px; border:1px solid var(--border); background:var(--bg-dark,#0f172a); color:var(--text-main,#f8fafc); text-align:center; }
            .skm-pa-inline-edit input.skm-pa-name-inp { width:210px; text-align:left; }
            .skm-pa-inline-edit input[type="date"] { width:140px; }
            .skm-pa-rules { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:7px; padding:11px; border-radius:12px; border:1px dashed var(--primary,#10b981); background:rgba(16,185,129,0.06); }
            .skm-pa-rules label { display:flex; align-items:center; gap:7px; font-size:12px; font-weight:700; cursor:pointer; }
            .skm-pa-web-bar { padding:10px 12px; border-radius:12px; border:1px dashed #38bdf8; background:rgba(14,165,233,0.08); display:flex; flex-direction:column; gap:7px; }
            .skm-pa-progress-track { width:100%; height:8px; border-radius:999px; background:rgba(148,163,184,0.22); overflow:hidden; }
            .skm-pa-progress-fill { height:100%; background:linear-gradient(90deg,#0ea5e9,#10b981); transition:width 0.2s ease; }
            :root.light-theme .skm-pa-box { background:#ffffff; color:#0f172a; }
            :root.light-theme .skm-pa-inline-edit input { background:#ffffff; color:#0f172a; border-color:#cbd5e1; }
            :root.light-theme .skm-pa-kpi, :root.light-theme .skm-pa-row { background:#f8fafc; }
        `;
        document.head.appendChild(st);
    }

    // =========================================================================
    // AUDIT MODAL UI
    // =========================================================================
    let activeAuditTab = 'core';
    let showAuditRulesPanel = false;
    let auditSearchQuery = '';
    let auditDisplayLimit = 60;
    const AUDIT_SORT_OPTIONS = [
        ['smart',      '✨ លំដាប់ឆ្លាតវៃ (ឈ្មោះស្ទួនជិតគ្នា A➔Z)'],
        ['name_asc',   '🔤 ឈ្មោះ A ➔ Z (ស្ទួននៅជាប់គ្នា)'],
        ['name_desc',  '🔤 ឈ្មោះ Z ➔ A'],
        ['code_asc',   '🏷️ កូដ / Barcode តូច ➔ ធំ'],
        ['code_desc',  '🏷️ កូដ / Barcode ធំ ➔ តូច'],
        ['price_asc',  '💵 តម្លៃលក់ ទាប ➔ ខ្ពស់'],
        ['price_desc', '💵 តម្លៃលក់ ខ្ពស់ ➔ ទាប'],
        ['cost_asc',   '💰 តម្លៃដើម ទាប ➔ ខ្ពស់'],
        ['cost_desc',  '💰 តម្លៃដើម ខ្ពស់ ➔ ទាប'],
        ['qty_desc',   '📦 ស្តុក ច្រើន ➔ តិច'],
        ['qty_asc',    '📦 ស្តុក តិច ➔ ច្រើន'],
        ['expiry_asc', '📅 ថ្ងៃផុតកំណត់ ជិតបំផុតមុន'],
        ['original',   '📋 លំដាប់ដើមក្នុងស្តុក']
    ];
    function getAuditSortKey() { return `ks2_${getBranch()}_ph_audit_sort`; }
    let auditSortMode = localStorage.getItem(getAuditSortKey()) || 'smart';

    window.openPharmacyPriceAuditModal = function (tab = 'core') {
        if (!window.isPharmacyPriceAuditEnabled()) return;
        if (!isMgrOrAdmin()) return toast('⛔ មានតែ Admin ឬ Manager ប៉ុណ្ណោះអាចពិនិត្យបាន!', true);
        ensureAuditStyles();
        activeAuditTab = tab || 'core';
        auditDisplayLimit = 60;

        let m = document.getElementById('skmPhAuditModal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'skmPhAuditModal';
            m.className = 'skm-pa-bg';
            m.onclick = (e) => { if (e.target === m) m.classList.remove('open'); };
            m.innerHTML = `
                <div class="skm-pa-box">
                    <div class="skm-pa-head">
                        <div>
                            <strong style="font-size:16px; color:#10b981;">🩺 ត្រួតពិនិត្យតម្លៃ, ស្តុក &amp; អក្សរឆ្លាតវៃ (${esc(getBranch())} Smart Audit)</strong>
                            <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">ចាប់រកតម្លៃលក់ខាត, លក់ $0, ដើម $0, ច្រឡំក្បៀស, ឈ្មោះស្ទួន &amp; ឈ្មោះខុសអក្សរលើ Internet — ចុច «✅ ទទួលថាត្រូវ» បើចង់តាមអ្នក</div>
                        </div>
                        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                            <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px; border-color:#10b981; color:#10b981;" onclick="window.rescanPhAuditAll(false)" title="ទាញទិន្នន័យចុងក្រោយ និងស្កេនឡើងវិញ">🔄 ស្កេនឡើងវិញ</button>
                            <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px; border-color:#f59e0b; color:#f59e0b;" onclick="window.openRecalculateCogsModal && window.openRecalculateCogsModal()" title="អាប់ដេតថ្លៃដើមវិក្កយបត្រចាស់តាមស្តុកថ្មី">💹 កែថ្លៃដើមវិក្កយបត្រចាស់</button>
                            <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px; border-color:#0ea5e9; color:#0ea5e9;" onclick="window.startPhAuditInternetSpellScan(false)" title="ស្កេនឈ្មោះថ្នាំទាំងអស់ផ្ទៀងផ្ទាត់លើ Internet (RxNorm + Wikipedia)">🌐 ស្កេនលើ Internet</button>
                            <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="window.togglePhAuditRulesPanel()">⚙️ កំណត់ច្បាប់</button>
                            <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="window.exportPhAuditCsv()">📥 CSV</button>
                            <button type="button" class="btn btn-outline" style="padding:4px 10px; border:none; font-size:18px;" onclick="document.getElementById('skmPhAuditModal').classList.remove('open')">✕</button>
                        </div>
                    </div>
                    <div class="skm-pa-body" id="skmPhAuditBody"></div>
                </div>`;
            document.body.appendChild(m);
        }
        m.classList.add('open');
        window.renderPhAuditModal();
    };

    // 🔄 Re-scan All (syncs fresh inventory if online, then re-runs full audit)
    window.rescanPhAuditAll = async function (alsoClearWebCache = false) {
        if (alsoClearWebCache) {
            try { localStorage.removeItem(getWebSpellCacheKey()); } catch (_) {}
        }
        toast('🔄 កំពុងស្កេនផ្ទៀងផ្ទាត់ស្តុកឡើងវិញ...');
        if (typeof window.manualCloudSync === 'function' && navigator.onLine) {
            try { await window.manualCloudSync(true); } catch (_) {}
        }
        auditDisplayLimit = 60;
        window.renderPhAuditModal();
        syncAuditButton();
        const res = runPharmacyStockAudit();
        toast(`✅ ស្កេនរួចរាល់ (${res.totalItems} មុខ) — រកឃើញបញ្ហាតម្លៃ/ស្ទួន ${res.coreCount} មុខ • អក្សរ/Internet ${res.webSpellCount} មុខ`);
    };

    // 🌐 On-demand Internet Spell & Existence Scanner
    window.stopPhAuditInternetSpellScan = function () {
        webScanAbort = true;
        toast('⏹️ កំពុងបញ្ឈប់ការស្កេនលើ Internet...');
    };

    window.startPhAuditInternetSpellScan = async function (forceRefresh = false) {
        if (!navigator.onLine) {
            return toast('⚠️ គ្មានអ៊ីនធឺណិតទេ! សូមភ្ជាប់អ៊ីនធឺណិតសិន ដើម្បីស្កេនឈ្មោះលើ Internet។', true);
        }
        if (webScanRunning) {
            return toast('⏳ កំពុងស្កេនឈ្មោះលើ Internet រួចហើយ...');
        }

        const cfg = loadAuditCfg();
        if (!cfg.rules.web_spell) {
            cfg.rules.web_spell = true;
            saveAuditCfg(cfg, false);
        }

        const inv = Array.isArray(window.inventory) ? window.inventory : [];
        const webCache = forceRefresh ? {} : loadWebSpellCache();
        if (forceRefresh) saveWebSpellCache({});

        // Deduplicate unique terms and SKIP items already accepted/confirmed by the user!
        const uniqueTasks = new Map(); // info.key -> info
        inv.forEach(p => {
            if (!p || !p.name) return;
            const fp = makeFingerprint(p, 'web_spell');
            if (isIgnoredIssue(cfg, p.id, 'web_spell', fp)) return; // Respect user's accepted items!
            const info = extractSearchInfo(p.name);
            if (!info.key || info.term.length < 3) return;
            const lowP = String(info.primary || '').toLowerCase();
            if (KNOWN_PHARMACY_TERMS.has(lowP) || KNOWN_PHARMACY_TERMS.has(String(info.term || '').toLowerCase().replace(/\s+/g, ''))) return;
            const cached = webCache[info.key];
            if (!forceRefresh && cached && cached.status !== 'error' && (Date.now() - (cached.ts || 0) < WEB_CACHE_TTL_MS)) {
                return;
            }
            if (!uniqueTasks.has(info.key)) uniqueTasks.set(info.key, info);
        });

        activeAuditTab = 'web_spell';
        const taskList = Array.from(uniqueTasks.values());
        if (taskList.length === 0) {
            window.renderPhAuditModal();
            syncAuditButton();
            const res = runPharmacyStockAudit();
            toast(`✅ បានប្រើលទ្ធផលស្កេន Internet រួចរាល់ (រកឃើញ ${res.webSpellCount} មុខ) — ចុច «🔄 ស្កេន Internet ម្តងទៀត» បើចង់ឆែកថ្មីទាំងអស់`);
            return;
        }

        webScanRunning = true;
        webScanAbort = false;
        webScanProgress = { done: 0, total: taskList.length, flagged: 0, currentTerm: '' };
        window.renderPhAuditModal();

        let cursor = 0;
        const CONCURRENCY = 4;
        let lastRenderTs = 0;

        const worker = async () => {
            while (!webScanAbort) {
                const idx = cursor++;
                if (idx >= taskList.length) break;
                const info = taskList[idx];
                webScanProgress.currentTerm = info.term;
                const verdict = await verifyTermOnInternet(info);
                if (verdict && verdict.status !== 'error') {
                    webCache[info.key] = verdict;
                    if (verdict.status === 'typo' || verdict.status === 'not_found') {
                        webScanProgress.flagged++;
                    }
                }
                webScanProgress.done++;
                const now = Date.now();
                if (webScanProgress.done % 8 === 0 || now - lastRenderTs > 450) {
                    lastRenderTs = now;
                    saveWebSpellCache(webCache);
                    window.renderPhAuditModal();
                }
            }
        };

        try {
            const workers = [];
            for (let i = 0; i < Math.min(CONCURRENCY, taskList.length); i++) workers.push(worker());
            await Promise.all(workers);
        } finally {
            saveWebSpellCache(webCache);
            webScanRunning = false;
            const wasAborted = webScanAbort;
            webScanAbort = false;
            window.renderPhAuditModal();
            syncAuditButton();
            const res = runPharmacyStockAudit();
            toast(wasAborted
                ? `⏹️ បានបញ្ឈប់ការស្កេន (${webScanProgress.done}/${webScanProgress.total}) — រកឃើញ ${res.webSpellCount} មុខ`
                : `🌐 ស្កេនឈ្មោះលើ Internet ចប់ ១០០%! រកឃើញអក្សរខុស/មិនធ្លាប់មាន ${res.webSpellCount} មុខ`);
        }
    };

    window.togglePhAuditRulesPanel = function () {
        showAuditRulesPanel = !showAuditRulesPanel;
        window.renderPhAuditModal();
    };

    window.switchPhAuditTab = function (t) {
        activeAuditTab = t;
        auditDisplayLimit = 60;
        window.renderPhAuditModal();
    };

    window.updatePhAuditRule = function (ruleKey, checked) {
        const cfg = loadAuditCfg();
        cfg.rules[ruleKey] = Boolean(checked);
        saveAuditCfg(cfg, true);
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.updatePhAuditHighMult = function (val) {
        const cfg = loadAuditCfg();
        cfg.highMult = Math.max(2, parseFloat(val) || 5);
        saveAuditCfg(cfg, true);
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.ignorePhAuditItem = function (prodId, rule, fp, prodName, isUserAccept = false) {
        const cfg = loadAuditCfg();
        cfg.ignored[`${prodId}__${rule}`] = {
            fp,
            name: prodName || '',
            rule,
            acceptedByUser: Boolean(isUserAccept || rule === 'web_spell'),
            ts: Date.now()
        };
        saveAuditCfg(cfg, true);
        if (isUserAccept || rule === 'web_spell') {
            toast(`✅ បានទទួលថា "${prodName}" ត្រឹមត្រូវតាមអ្នក! (ស្កេនលើកក្រោយនឹងលែងចាប់ឈ្មោះនេះទៀត)`);
        } else {
            toast(`🙈 បានរំលង "${prodName}" (បើថ្ងៃក្រោយមានកែតម្លៃខុសថ្មី វានឹងដាស់តឿនវិញអូតូ)`);
        }
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.ignoreAllInPhAuditTab = function () {
        const res = runPharmacyStockAudit();
        const list = getListForActiveTab(res);
        if (!list.length) return;
        const cfg = loadAuditCfg();
        const isWebTab = activeAuditTab === 'web_spell';
        list.forEach(it => {
            cfg.ignored[`${it.prod.id}__${it.rule}`] = {
                fp: it.fp,
                name: it.prod.name || '',
                rule: it.rule,
                acceptedByUser: isWebTab || it.rule === 'web_spell',
                ts: Date.now()
            };
        });
        saveAuditCfg(cfg, true);
        toast(isWebTab
            ? `✅ បានទទួលថាត្រឹមត្រូវទាំង ${list.length} មុខតាមអ្នក!`
            : `🙈 បានរំលងទាំង ${list.length} មុខក្នុងផ្ទាំងនេះ!`);
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.unignorePhAuditItem = function (key) {
        const cfg = loadAuditCfg();
        delete cfg.ignored[key];
        saveAuditCfg(cfg, true);
        toast('↩️ បានបើកតាមដានមុខទំនិញនេះឡើងវិញ!');
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.clearAllPhAuditIgnored = function () {
        const cfg = loadAuditCfg();
        cfg.ignored = {};
        saveAuditCfg(cfg, true);
        toast('🔄 បានបើកតាមដានគ្រប់មុខទំនិញឡើងវិញទាំងអស់!');
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.applyPhAuditSpellSuggestion = async function (prodId, oldTerm, suggestedTerm) {
        const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
        if (!p || !suggestedTerm) return;
        const oldName = String(p.name || '');
        let newName = oldName;

        // Replace only the misspelled token/phrase while preserving dosage/pack info (e.g. 500mg, 100)
        const escapedOld = String(oldTerm || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = escapedOld ? new RegExp(escapedOld, 'i') : null;
        if (re && re.test(oldName)) {
            newName = oldName.replace(re, suggestedTerm);
        } else {
            const info = extractSearchInfo(oldName);
            const escapedPri = String(info.primary || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const rePri = escapedPri ? new RegExp(escapedPri, 'i') : null;
            if (rePri && rePri.test(oldName)) {
                newName = oldName.replace(rePri, suggestedTerm);
            } else {
                newName = suggestedTerm;
            }
        }
        newName = newName.trim();
        if (!newName || newName === oldName) return;

        p.name = newName;
        // Mark the newly corrected term as verified in local cache
        const newInfo = extractSearchInfo(newName);
        if (newInfo.key) {
            const cache = loadWebSpellCache();
            cache[newInfo.key] = { status: 'verified', source: 'UserFixed', matched: newName, ts: Date.now() };
            saveWebSpellCache(cache);
        }

        const br = getBranch();
        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${br}_inv_pro`;
        if (window.SKM && typeof window.SKM.safeSetItem === 'function') window.SKM.safeSetItem(invKey, JSON.stringify(window.inventory));
        else localStorage.setItem(invKey, JSON.stringify(window.inventory));

        if (window.supabaseClient && navigator.onLine) {
            try {
                await window.supabaseClient.from('pos_products').update({
                    name: p.name,
                    updated_at: new Date().toISOString()
                }).eq('id', String(p.id)).eq('branch_id', br);
            } catch (err) {
                console.warn('SpellFix Cloud sync error:', err);
            }
        }
        if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
        if (typeof window.logAction === 'function') window.logAction('update', p.name, 0, `កែអក្សរឈ្មោះថ្នាំ (${oldName} ➔ ${p.name})`, window.activeUser);
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();

        toast(`✨ បានកែឈ្មោះ "${oldName}" ➔ "${p.name}" ជោគជ័យ!`);
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.applyPhAuditKhrConvert = async function (prodId, field, convertedVal) {
        const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
        if (!p) return;
        const val = Number(parseFloat(convertedVal).toFixed(2));
        if (isNaN(val) || val < 0) return;
        const oldVal = field === 'price' ? (parseFloat(p.price) || 0) : (parseFloat(p.cost) || 0);
        if (field === 'price') p.price = val;
        else p.cost = val;

        const br = getBranch();
        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${br}_inv_pro`;
        if (window.SKM && typeof window.SKM.safeSetItem === 'function') window.SKM.safeSetItem(invKey, JSON.stringify(window.inventory));
        else localStorage.setItem(invKey, JSON.stringify(window.inventory));

        if (window.supabaseClient && navigator.onLine) {
            try {
                await window.supabaseClient.from('pos_products').update({
                    cost: parseFloat(p.cost) || 0,
                    price: parseFloat(p.price) || 0,
                    updated_at: new Date().toISOString()
                }).eq('id', String(p.id)).eq('branch_id', br);
            } catch (err) { console.warn('KHR Convert sync error:', err); }
        }
        if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
        if (typeof window.logAction === 'function') window.logAction('update', p.name, 0, `បម្លែងលុយរៀល→ដុល្លារ (${field}: ${oldVal} ➔ $${val})`, window.activeUser);
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        toast(`💱 បម្លែង "${p.name}" ពី ${oldVal.toLocaleString()} ➔ ${fUsd(val)} ជោគជ័យ! (កុំភ្លេចចុច «💹 កែថ្លៃដើមវិក្កយបត្រចាស់» បើធ្លាប់លក់ចេញ)`);
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.openInlineQuickFix = function (rowDomId) {
        const el = document.getElementById(rowDomId);
        if (!el) return;
        el.style.display = (el.style.display === 'none' || !el.style.display) ? 'flex' : 'none';
    };

    window.savePhAuditQuickFix = async function (prodId, nameInpId, costInpId, priceInpId, expInpId) {
        const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
        if (!p) return;
        const oldName = p.name;
        const newName = (document.getElementById(nameInpId)?.value || '').trim();
        const newCost = parseFloat(document.getElementById(costInpId)?.value);
        const newPrice = parseFloat(document.getElementById(priceInpId)?.value);
        const newExp = document.getElementById(expInpId)?.value;

        if (newName) p.name = newName;
        if (!isNaN(newCost) && newCost >= 0) p.cost = newCost;
        if (!isNaN(newPrice) && newPrice >= 0) p.price = newPrice;
        if (newExp !== undefined) p.expiry = String(newExp || '').trim();

        // If user edited name directly, mark new name as verified in cache so it won't stay stale
        if (newName && newName !== oldName) {
            const newInfo = extractSearchInfo(newName);
            if (newInfo.key) {
                const cache = loadWebSpellCache();
                cache[newInfo.key] = { status: 'verified', source: 'UserEdited', matched: newName, ts: Date.now() };
                saveWebSpellCache(cache);
            }
        }

        const br = getBranch();
        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${br}_inv_pro`;
        if (window.SKM && typeof window.SKM.safeSetItem === 'function') window.SKM.safeSetItem(invKey, JSON.stringify(window.inventory));
        else localStorage.setItem(invKey, JSON.stringify(window.inventory));

        if (window.supabaseClient && navigator.onLine) {
            try {
                await window.supabaseClient.from('pos_products').update({
                    name: p.name,
                    cost: parseFloat(p.cost) || 0,
                    price: parseFloat(p.price) || 0,
                    expiry: p.expiry || '',
                    updated_at: new Date().toISOString()
                }).eq('id', String(p.id)).eq('branch_id', br);
            } catch (err) {
                console.warn('QuickFix Cloud sync error:', err);
            }
        }
        if (typeof window.touchCloudSync === 'function') await window.touchCloudSync();
        if (typeof window.logAction === 'function') window.logAction('update', p.name, 0, `កែរហ័ស (Audit: ដើម $${p.cost} / លក់ $${p.price})`, window.activeUser);
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();

        toast(`✅ កែប្រែ "${p.name}" ជោគជ័យ (ដើម ${fUsd(p.cost)} • លក់ ${fUsd(p.price)})`);
        window.renderPhAuditModal();
        syncAuditButton();
    };

    window.editProductFromPhAudit = function (prodId) {
        if (typeof window.editProduct === 'function') {
            window.__skmReopenAuditAfterEdit = true;
            window.editProduct(prodId);
            const pm = document.getElementById('productModal');
            if (pm) pm.style.zIndex = '100060';
        }
    };

    function normNameSort(p) {
        return String((p && p.name) || '').trim().toLowerCase().replace(/\s+/g, ' ');
    }
    function normCodeSort(p) {
        return String((p && (p.customId || p.id)) || '').trim().toLowerCase();
    }
    function sevRank(it) {
        const r = it && it.rule;
        if (r === 'loss') return 1;
        if (r === 'zero_price') return 2;
        if (r === 'margin_anomaly') return 3;
        if (r === 'zero_cost') return 4;
        if (r === 'duplicate_name') return 5;
        if (r === 'web_spell') return 6;
        if (r === 'missing_expiry') return 7;
        if (r === 'zero_riel') return 8;
        return 9;
    }
    function sortAuditItems(list, mode) {
        const m = mode || auditSortMode || 'smart';
        if (m === 'original') return [...list];
        const cmpName = (a, b) => normNameSort(a.prod).localeCompare(normNameSort(b.prod), undefined, { numeric: true, sensitivity: 'base' });
        const cmpCode = (a, b) => normCodeSort(a.prod).localeCompare(normCodeSort(b.prod), undefined, { numeric: true, sensitivity: 'base' });
        return [...list].sort((a, b) => {
            const pa = a.prod || {}, pb = b.prod || {};
            if (m === 'smart') {
                if (activeAuditTab === 'duplicate_name') return cmpName(a, b) || cmpCode(a, b);
                return (sevRank(a) - sevRank(b)) || cmpName(a, b) || cmpCode(a, b);
            }
            if (m === 'name_asc')   return cmpName(a, b) || cmpCode(a, b);
            if (m === 'name_desc')  return cmpName(b, a) || cmpCode(a, b);
            if (m === 'code_asc')   return cmpCode(a, b) || cmpName(a, b);
            if (m === 'code_desc')  return cmpCode(b, a) || cmpName(a, b);
            if (m === 'price_asc')  return ((parseFloat(pa.price) || 0) - (parseFloat(pb.price) || 0)) || cmpName(a, b);
            if (m === 'price_desc') return ((parseFloat(pb.price) || 0) - (parseFloat(pa.price) || 0)) || cmpName(a, b);
            if (m === 'cost_asc')   return ((parseFloat(pa.cost) || 0) - (parseFloat(pb.cost) || 0)) || cmpName(a, b);
            if (m === 'cost_desc')  return ((parseFloat(pb.cost) || 0) - (parseFloat(pa.cost) || 0)) || cmpName(a, b);
            if (m === 'qty_desc')   return ((parseFloat(pb.qty) || 0) - (parseFloat(pa.qty) || 0)) || cmpName(a, b);
            if (m === 'qty_asc')    return ((parseFloat(pa.qty) || 0) - (parseFloat(pb.qty) || 0)) || cmpName(a, b);
            if (m === 'expiry_asc') {
                const ea = pa.expiry ? Date.parse(pa.expiry) : Infinity;
                const eb = pb.expiry ? Date.parse(pb.expiry) : Infinity;
                return (ea - eb) || cmpName(a, b);
            }
            return cmpName(a, b);
        });
    }

    function getListForActiveTab(res) {
        let arr = [];
        if (activeAuditTab === 'core') arr = res.coreIssues;
        else if (activeAuditTab === 'ignored') arr = res.ignoredItems;
        else arr = res.issues[activeAuditTab] || [];

        const q = (auditSearchQuery || '').toLowerCase().trim();
        if (q) {
            arr = arr.filter(it => {
                const p = it.prod || {};
                return String(p.name || '').toLowerCase().includes(q)
                    || String(p.customId || p.id || '').toLowerCase().includes(q)
                    || String(it.label || '').toLowerCase().includes(q)
                    || String(it.suggestion || '').toLowerCase().includes(q);
            });
        }
        return sortAuditItems(arr, auditSortMode);
    }

    window.exportPhAuditCsv = function () {
        const res = runPharmacyStockAudit();
        const allActive = sortAuditItems([
            ...res.issues.loss, ...res.issues.zero_price, ...res.issues.margin_anomaly,
            ...res.issues.zero_cost, ...res.issues.duplicate_name, ...res.issues.web_spell,
            ...res.issues.missing_expiry, ...res.issues.zero_riel
        ], auditSortMode);
        if (!allActive.length) return toast('✅ គ្មានបញ្ហាត្រូវ Export ទេ!');
        const rows = [
            ['បញ្ហា', 'កូដ / Barcode', 'ឈ្មោះទំនិញ', 'ប្រភេទ', 'តម្លៃដើម($)', 'តម្លៃលក់($)', 'ស្តុក', 'ថ្ងៃផុតកំណត់', 'ព័ត៌មានលម្អិត', 'យោបល់']
        ];
        allActive.forEach(it => {
            const p = it.prod;
            rows.push([
                it.label, p.customId || p.id, p.name, p.category || '',
                (parseFloat(p.cost) || 0).toFixed(2), (parseFloat(p.price) || 0).toFixed(2),
                parseFloat(p.qty) || 0, p.expiry || '', it.detail, it.hint
            ]);
        });
        const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
        a.download = `${getBranch() || 'SKM'}_Smart_Audit_${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
    };

    window.renderPhAuditModal = function () {
        const body = document.getElementById('skmPhAuditBody');
        if (!body) return;
        const res = runPharmacyStockAudit();
        const { cfg, issues, coreCount, webSpellCount, ignoredItems, totalEstLoss, totalItems } = res;

        const rulesHtml = showAuditRulesPanel ? `
            <div class="skm-pa-rules">
                <label><input type="checkbox" ${cfg.rules.loss ? 'checked' : ''} onchange="window.updatePhAuditRule('loss', this.checked)"> 🔴 តម្លៃលក់ទាបជាងដើម</label>
                <label><input type="checkbox" ${cfg.rules.zero_price ? 'checked' : ''} onchange="window.updatePhAuditRule('zero_price', this.checked)"> 🔴 តម្លៃលក់ស្មើ $0</label>
                <label><input type="checkbox" ${cfg.rules.zero_cost ? 'checked' : ''} onchange="window.updatePhAuditRule('zero_cost', this.checked)"> 🟡 តម្លៃដើមស្មើ $0</label>
                <label><input type="checkbox" ${cfg.rules.margin_anomaly ? 'checked' : ''} onchange="window.updatePhAuditRule('margin_anomaly', this.checked)"> 🟠 ចំណេញ 0% ឬច្រឡំក្បៀស</label>
                <label><input type="checkbox" ${cfg.rules.duplicate_name ? 'checked' : ''} onchange="window.updatePhAuditRule('duplicate_name', this.checked)"> 🟣 ឈ្មោះទំនិញស្ទួន</label>
                <label><input type="checkbox" ${cfg.rules.web_spell ? 'checked' : ''} onchange="window.updatePhAuditRule('web_spell', this.checked)"> 🌐 ស្កេនអក្សរខុស / គ្មានលើ Internet</label>
                <label><input type="checkbox" ${cfg.rules.missing_expiry ? 'checked' : ''} onchange="window.updatePhAuditRule('missing_expiry', this.checked)"> 📅 ខ្វះថ្ងៃផុតកំណត់</label>
                <label><input type="checkbox" ${cfg.rules.zero_riel ? 'checked' : ''} onchange="window.updatePhAuditRule('zero_riel', this.checked)"> 🇰🇭 តម្លៃរៀល = 0 (Default OFF)</label>
                <label><input type="checkbox" ${cfg.rules.softSaveWarning ? 'checked' : ''} onchange="window.updatePhAuditRule('softSaveWarning', this.checked)"> 🛡️ ដាស់តឿនពេល Save ទំនិញ</label>
                <div style="display:flex; align-items:center; gap:6px; font-size:12px; font-weight:800;">
                    <span>📈 ចាប់ច្រឡំក្បៀស ≥</span>
                    <select class="form-control" style="width:76px; height:30px; padding:2px 6px; font-size:12px;" onchange="window.updatePhAuditHighMult(this.value)">
                        ${[3, 5, 8, 10].map(m => `<option value="${m}" ${cfg.highMult === m ? 'selected' : ''}>${m} ដង</option>`).join('')}
                    </select>
                </div>
            </div>` : '';

        const webBannerHtml = (webScanRunning || activeAuditTab === 'web_spell') ? (() => {
            const pct = webScanProgress.total > 0 ? Math.min(100, Math.round((webScanProgress.done / webScanProgress.total) * 100)) : 0;
            const cachedCount = Object.keys(loadWebSpellCache()).length;
            return `<div class="skm-pa-web-bar">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <div style="font-size:12px; font-weight:800; color:#38bdf8;">
                        ${webScanRunning
                            ? `🌐 កំពុងស្កេនផ្ទៀងផ្ទាត់ឈ្មោះលើ Internet... ${webScanProgress.done} / ${webScanProgress.total} (${pct}%) — "${esc(webScanProgress.currentTerm)}"`
                            : `🌐 ពិនិត្យឈ្មោះថ្នាំលើ Internet (បញ្ជីឱសថអាស៊ាន/បារាំង + RxNorm + EN/FR Wiki) • មានក្នុង Cache ${cachedCount} ពាក្យ`
                        }
                    </div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        ${webScanRunning
                            ? `<button type="button" class="btn btn-danger" style="padding:4px 10px; font-size:11.5px;" onclick="window.stopPhAuditInternetSpellScan()">⏹️ បញ្ឈប់</button>`
                            : `<button type="button" class="btn btn-primary" style="padding:5px 11px; font-size:11.5px; background:#0ea5e9; border-color:#0ea5e9;" onclick="window.startPhAuditInternetSpellScan(false)">🌐 ស្កេនពាក្យថ្មីលើ Internet</button>
                               <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:11.5px; border-color:#38bdf8; color:#38bdf8;" onclick="window.startPhAuditInternetSpellScan(true)">🔄 ស្កេន Internet ទាំងអស់ម្តងទៀត</button>`
                        }
                    </div>
                </div>
                ${webScanRunning ? `<div class="skm-pa-progress-track"><div class="skm-pa-progress-fill" style="width:${pct}%;"></div></div>` : ''}
                <div style="font-size:11px; color:var(--text-muted);">
                    💡 បើប្រព័ន្ធចាប់ថាឈ្មោះណាខុស ឬគ្មានលើ Internet ប៉ុន្តែអ្នកពិនិត្យឃើញថាត្រឹមត្រូវ គ្រាន់តែចុច <b>«✅ ទទួលថាត្រូវ»</b> — ប្រព័ន្ធនឹងចាំតាមអ្នក លែងដាស់តឿនម្តងទៀតឡើយ។
                </div>
            </div>`;
        })() : '';

        const tabs = [
            ['core', `🔥 បញ្ហាតម្លៃ/ស្ទួន (${coreCount})`],
            ['web_spell', `🌐 អក្សរខុស/Internet (${webSpellCount})`],
            ['loss', `🔴 លក់ខាត (${issues.loss.length})`],
            ['zero_price', `🔴 លក់ $0 (${issues.zero_price.length})`],
            ['zero_cost', `🟡 ដើម $0 (${issues.zero_cost.length})`],
            ['margin_anomaly', `🟠 ក្បៀស/0% (${issues.margin_anomaly.length})`],
            ['duplicate_name', `🟣 ស្ទួន (${issues.duplicate_name.length})`],
            ['missing_expiry', `📅 ខ្វះថ្ងៃផុត (${issues.missing_expiry.length})`],
            ...(cfg.rules.zero_riel ? [['zero_riel', `🇰🇭 រៀល=0 (${issues.zero_riel.length})`]] : []),
            ['ignored', `🙈 បានរំលង/ទទួលថាត្រូវ (${ignoredItems.length})`]
        ];

        const filteredList = getListForActiveTab(res);
        const visibleList = filteredList.slice(0, auditDisplayLimit);

        const rowsHtml = visibleList.length === 0
            ? `<div style="text-align:center; padding:28px 14px; color:#10b981; font-weight:800; border:1px dashed var(--border); border-radius:12px;">
                ${activeAuditTab === 'ignored'
                    ? 'មិនទាន់មានមុខទំនិញណាត្រូវបានរំលង ឬទទួលថាត្រូវទេ'
                    : (activeAuditTab === 'web_spell' && Object.keys(loadWebSpellCache()).length === 0
                        ? '👆 សូមចុចប៊ូតុង «🌐 ស្កេនពាក្យថ្មីលើ Internet» ខាងលើ ដើម្បីចាប់ផ្តើមស្វែងរកឈ្មោះថ្នាំខុសអក្សរ'
                        : '✅ ស្អាតល្អ! គ្មានបញ្ហានៅក្នុងក្រុមនេះទេ')}
               </div>`
            : (() => {
                const showDupGroups = (auditSortMode === 'smart' || auditSortMode === 'name_asc' || auditSortMode === 'name_desc');
                let lastDupKey = '';
                let dupGroupSeq = 0;
                return visibleList.map((it, idx) => {
                const p = it.prod;
                const qfId = `skmPaQf_${idx}`;
                const nId = `skmPaN_${idx}`;
                const cId = `skmPaC_${idx}`;
                const pId = `skmPaP_${idx}`;
                const eId = `skmPaE_${idx}`;
                const isIgnoredView = activeAuditTab === 'ignored';
                const isWebSpell = it.rule === 'web_spell';
                const dupKey = (it.rule === 'duplicate_name') ? normNameSort(p) : '';
                let groupHdrHtml = '';
                let pairCls = isWebSpell ? 'web-spell-row' : '';
                if (showDupGroups && dupKey) {
                    if (dupKey !== lastDupKey) {
                        dupGroupSeq++;
                        lastDupKey = dupKey;
                        const cntInGroup = filteredList.filter(x => x.rule === 'duplicate_name' && normNameSort(x.prod) === dupKey).length;
                        if (cntInGroup > 1) {
                            groupHdrHtml = `<div class="skm-pa-group-hdr"><span>🟣 ក្រុមឈ្មោះស្ទួន #${dupGroupSeq}៖ ${esc(p.name)}</span><span>${cntInGroup} មុខនៅជាប់គ្នា</span></div>`;
                        }
                    }
                    pairCls = (dupGroupSeq % 2 === 1) ? 'dup-pair-a' : 'dup-pair-b';
                } else {
                    lastDupKey = '';
                }

                const googleSuffix = it.searchLang === 'km' ? ' ឱសថ' : ' medicine';
                const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(((it.searchTerm || p.name || '').trim()) + googleSuffix)}`;
                const acceptBtnHtml = isWebSpell
                    ? `<button type="button" class="btn btn-success" style="padding:5px 9px; font-size:11.5px;" onclick="window.ignorePhAuditItem('${escJs(p.id)}','${escJs(it.rule)}','${escJs(it.fp)}','${escJs(p.name)}',true)" title="ទទួលស្គាល់ថាឈ្មោះនេះត្រឹមត្រូវ (ស្កេនលើកក្រោយលែងចាប់ទៀត)">✅ ទទួលថាត្រូវ</button>`
                    : `<button type="button" class="btn btn-outline" style="padding:5px 9px; font-size:11.5px; color:var(--text-muted);" onclick="window.ignorePhAuditItem('${escJs(p.id)}','${escJs(it.rule)}','${escJs(it.fp)}','${escJs(p.name)}',false)" title="មិនបាច់ខ្វល់ — រក្សាទុកតម្លៃនេះ">🙈 ទុកបែបនេះ</button>`;

                const sugFixBtnHtml = (isWebSpell && !isIgnoredView && it.suggestion)
                    ? `<button type="button" class="btn btn-warning" style="padding:5px 9px; font-size:11.5px;" onclick="window.applyPhAuditSpellSuggestion('${escJs(p.id)}','${escJs(it.searchTerm || it.primaryTerm || '')}','${escJs(it.suggestion)}')" title="កែឈ្មោះដោយស្វ័យប្រវត្តិ">✨ កែជា "${esc(it.suggestion)}"</button>`
                    : ((!isIgnoredView && it.khrFix)
                        ? `<button type="button" class="btn btn-warning" style="padding:5px 9px; font-size:11.5px;" onclick="window.applyPhAuditKhrConvert('${escJs(p.id)}','${escJs(it.khrFix.field)}',${Number(it.khrFix.convertedVal)})" title="បម្លែងលុយរៀលមកជាដុល្លារអូតូ">💱 បម្លែង${it.khrFix.field === 'cost' ? 'ដើម' : 'លក់'}ជា ${fUsd(it.khrFix.convertedVal)}</button>`
                        : '');

                const googleBtnHtml = (isWebSpell && !isIgnoredView)
                    ? `<a href="${googleUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-outline" style="padding:5px 8px; font-size:11.5px; text-decoration:none; border-color:#38bdf8; color:#38bdf8;" title="បើកឆែកមើលប្រអប់ថ្នាំនេះលើ Google (បន្ថែមពាក្យ medicine អូតូ)">🔎 Google (ថ្នាំ)</a>`
                    : '';

                return `${groupHdrHtml}
                    <div class="skm-pa-row ${pairCls}">
                        <div class="skm-pa-row-top">
                            <div style="flex:1; min-width:220px;">
                                <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap; margin-bottom:3px;">
                                    <span class="skm-pa-idx">#${idx + 1}</span>
                                    <span class="skm-pa-badge ${it.severity || 'info'}">${esc(it.label)}</span>
                                    ${isIgnoredView && it.acceptedByUser ? `<span class="skm-pa-badge" style="background:rgba(16,185,129,0.16); color:#10b981; border:1px solid rgba(16,185,129,0.35);">✅ អ្នកប្រើទទួលថាត្រូវ</span>` : ''}
                                    <strong style="font-size:13.5px;">${esc(p.name)}</strong>
                                    <span style="font-size:11px; color:var(--text-muted); font-family:monospace;">[${esc(p.customId || p.id)}]</span>
                                </div>
                                <div style="font-size:12px; font-weight:700; color:var(--text-main);">${esc(it.detail)}</div>
                                ${it.hint ? `<div style="font-size:11px; color:var(--text-muted); margin-top:2px;">💡 ${esc(it.hint)}</div>` : ''}
                            </div>
                            <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
                                ${isIgnoredView
                                    ? `<button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:11.5px; border-color:#10b981; color:#10b981;" onclick="window.unignorePhAuditItem('${escJs(it.key)}')">↩️ តាមដានវិញ</button>`
                                    : `${sugFixBtnHtml}
                                       ${googleBtnHtml}
                                       <button type="button" class="btn btn-primary" style="padding:5px 9px; font-size:11.5px;" onclick="window.openInlineQuickFix('${qfId}')">⚡ កែរហ័ស</button>
                                       <button type="button" class="btn btn-outline" style="padding:5px 9px; font-size:11.5px;" onclick="window.editProductFromPhAudit('${escJs(p.id)}')">✏️ ពេញ</button>
                                       ${acceptBtnHtml}`
                                }
                            </div>
                        </div>
                        ${!isIgnoredView ? `
                        <div id="${qfId}" class="skm-pa-inline-edit" style="display:none;">
                            <span style="font-size:11.5px; font-weight:800;">ឈ្មោះ:</span>
                            <input type="text" class="skm-pa-name-inp" id="${nId}" value="${esc(p.name || '')}">
                            <span style="font-size:11.5px; font-weight:800;">ដើម($):</span>
                            <input type="number" step="0.01" min="0" id="${cId}" value="${Number(p.cost || 0)}">
                            <span style="font-size:11.5px; font-weight:800;">លក់($):</span>
                            <input type="number" step="0.01" min="0" id="${pId}" value="${Number(p.price || 0)}">
                            <span style="font-size:11.5px; font-weight:800;">ផុតកំណត់:</span>
                            <input type="date" id="${eId}" value="${esc(p.expiry || '')}">
                            <button type="button" class="btn btn-success" style="padding:5px 12px; font-size:12px;" onclick="window.savePhAuditQuickFix('${escJs(p.id)}','${nId}','${cId}','${pId}','${eId}')">💾 រក្សាទុកភ្លាម</button>
                        </div>` : ''}
                    </div>`;
                }).join('');
            })();

        const moreHtml = filteredList.length > auditDisplayLimit
            ? `<div style="text-align:center; padding-top:6px;"><button type="button" class="btn btn-outline" style="padding:7px 16px; font-size:12px;" onclick="window.showMorePhAuditRows()">⬇️ បង្ហាញបន្ថែម (${filteredList.length - auditDisplayLimit} មុខទៀត)</button></div>`
            : '';

        const bulkActionBtn = activeAuditTab === 'ignored'
            ? (ignoredItems.length ? `<button type="button" class="btn btn-outline" style="padding:6px 11px; font-size:11.5px; color:#10b981; border-color:#10b981;" onclick="window.clearAllPhAuditIgnored()">🔄 បើកតាមដានទាំងអស់វិញ</button>` : '')
            : (filteredList.length
                ? (activeAuditTab === 'web_spell'
                    ? `<button type="button" class="btn btn-success" style="padding:6px 11px; font-size:11.5px;" onclick="window.ignoreAllInPhAuditTab()">✅ ទទួលថាត្រូវទាំង ${filteredList.length} មុខនេះ</button>`
                    : `<button type="button" class="btn btn-outline" style="padding:6px 11px; font-size:11.5px; color:var(--text-muted);" onclick="window.ignoreAllInPhAuditTab()">🙈 រំលងទាំង ${filteredList.length} មុខនេះ</button>`)
                : '');

        body.innerHTML = `
            <div class="skm-pa-kpis">
                <div class="skm-pa-kpi">
                    <div style="font-size:11px; color:var(--text-muted);">📦 ទំនិញសរុបបានស្កេន</div>
                    <div style="font-size:19px; font-weight:900; color:#38bdf8;">${totalItems.toLocaleString()} មុខ</div>
                </div>
                <div class="skm-pa-kpi">
                    <div style="font-size:11px; color:var(--text-muted);">🔥 បញ្ហាតម្លៃ / ស្ទួនសរុប</div>
                    <div style="font-size:19px; font-weight:900; color:${coreCount > 0 ? '#ef4444' : '#10b981'};">${coreCount} មុខ</div>
                </div>
                <div class="skm-pa-kpi">
                    <div style="font-size:11px; color:var(--text-muted);">🌐 អក្សរខុស / គ្មានលើ Internet</div>
                    <div style="font-size:19px; font-weight:900; color:${webSpellCount > 0 ? '#f59e0b' : '#10b981'};">${webSpellCount} មុខ</div>
                </div>
                <div class="skm-pa-kpi">
                    <div style="font-size:11px; color:var(--text-muted);">📉 ហានិភ័យលក់ខាតដើម</div>
                    <div style="font-size:19px; font-weight:900; color:${totalEstLoss > 0 ? '#ef4444' : '#10b981'};">${totalEstLoss > 0 ? '-' + fUsd(totalEstLoss) : '$0.00'}</div>
                </div>
                <div class="skm-pa-kpi">
                    <div style="font-size:11px; color:var(--text-muted);">📅 ខ្វះថ្ងៃផុតកំណត់</div>
                    <div style="font-size:19px; font-weight:900; color:${issues.missing_expiry.length > 0 ? '#f59e0b' : '#10b981'};">${issues.missing_expiry.length} / ${totalItems}</div>
                </div>
            </div>
            ${rulesHtml}
            ${webBannerHtml}
            <div class="skm-pa-tabs">
                ${tabs.map(([k, lbl]) => `<button type="button" class="skm-pa-tab ${activeAuditTab === k ? 'active' : ''}" onclick="window.switchPhAuditTab('${k}')">${lbl}</button>`).join('')}
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; justify-content:space-between;">
                <input type="text" id="skmPaSearchInp" class="form-control" style="flex:1.2; min-width:180px; height:36px; font-size:12.5px;" placeholder="🔍 ស្វែងរកឈ្មោះថ្នាំ ឬកូដក្នុងបញ្ជី..." value="${esc(auditSearchQuery)}" oninput="window.onPhAuditSearch(this.value)">
                <select id="skmPaSortSelect" class="form-control" style="width:auto; min-width:210px; max-width:280px; height:36px; font-size:12px; font-weight:800;" onchange="window.onPhAuditSortChange(this.value)" title="តម្រៀបលំដាប់តាមចិត្ត">
                    ${AUDIT_SORT_OPTIONS.map(([val, lbl]) => `<option value="${val}" ${auditSortMode === val ? 'selected' : ''}>${lbl}</option>`).join('')}
                </select>
                ${bulkActionBtn}
            </div>
            <div class="skm-pa-list">${rowsHtml}</div>
            ${moreHtml}
        `;
    };

    window.onPhAuditSearch = function (val) {
        auditSearchQuery = val || '';
        auditDisplayLimit = 60;
        window.renderPhAuditModal();
        const inp = document.getElementById('skmPaSearchInp');
        if (inp) { inp.focus(); try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (_) {} }
    };

    window.onPhAuditSortChange = function (val) {
        auditSortMode = val || 'smart';
        try { localStorage.setItem(getAuditSortKey(), auditSortMode); } catch (_) {}
        auditDisplayLimit = 60;
        window.renderPhAuditModal();
    };

    window.showMorePhAuditRows = function () {
        auditDisplayLimit += 80;
        window.renderPhAuditModal();
    };

    // =========================================================================
    // SOFT NON-BLOCKING WARNING ON saveProduct() (Never blocks if owner confirms!)
    // =========================================================================
    function checkSingleProductBeforeSave() {
        const cfg = loadAuditCfg();
        if (!cfg.rules.softSaveWarning) return [];
        const id = (document.getElementById('pId')?.value || '').trim() || '__NEW__';
        const name = (document.getElementById('pName')?.value || '').trim();
        const cost = parseFloat(document.getElementById('pCost')?.value) || 0;
        const price = parseFloat(document.getElementById('pPrice')?.value) || 0;
        const riel = parseFloat(document.getElementById('pRiel')?.value) || 0;
        const expiry = (document.getElementById('pExpiry')?.value || '').trim();
        const mockP = { id, name, cost, price, riel, expiry };
        const warns = [];

        const khrSaveChk = detectKhrTypedAsUsd(cost, price);
        if (khrSaveChk) {
            const rKey = khrSaveChk.field === 'cost' ? 'loss' : 'margin_anomaly';
            const fp = makeFingerprint(mockP, rKey);
            if (!isIgnoredIssue(cfg, id, rKey, fp)) {
                warns.push({ rule: rKey, fp, text: `🇰🇭 <b>${esc(khrSaveChk.msg)}</b>` });
            }
        } else if (cfg.rules.loss && price > 0 && cost > price) {
            const fp = makeFingerprint(mockP, 'loss');
            if (!isIgnoredIssue(cfg, id, 'loss', fp)) {
                warns.push({ rule: 'loss', fp, text: `🔴 <b>តម្លៃលក់ (${fUsd(price)}) ទាបជាងតម្លៃដើម (${fUsd(cost)})</b> — ខាត ${fUsd(cost - price)}/ឯកតា!` });
            }
        }
        if (cfg.rules.zero_cost && price > 0 && cost <= 0) {
            const fp = makeFingerprint(mockP, 'zero_cost');
            if (!isIgnoredIssue(cfg, id, 'zero_cost', fp)) {
                warns.push({ rule: 'zero_cost', fp, text: `🟡 <b>តម្លៃដើមស្មើ $0.00</b> (លក់ ${fUsd(price)}) — របាយការណ៍ចំណេញអាចខ្ពស់លើសការពិត` });
            }
        }
        if (cfg.rules.margin_anomaly && price > 0 && cost > 0) {
            const fp = makeFingerprint(mockP, 'margin_anomaly');
            if (!isIgnoredIssue(cfg, id, 'margin_anomaly', fp)) {
                if (Math.abs(price - cost) < 0.001) {
                    warns.push({ rule: 'margin_anomaly', fp, text: `🟠 <b>តម្លៃលក់ស្មើតម្លៃដើម (${fUsd(price)})</b> — ចំណេញ 0%` });
                } else if (price >= cost * (cfg.highMult || 5)) {
                    const dec = buildDecimalSuggestion(cost, price);
                    warns.push({ rule: 'margin_anomaly', fp, text: `🟠 <b>តម្លៃលក់ខ្ពស់ជាងដើម ${(price / cost).toFixed(1)} ដង</b> (ដើម ${fUsd(cost)} • លក់ ${fUsd(price)})${dec ? '<br><small>💡 ' + esc(dec) + '</small>' : ''}` });
                }
            }
        }
        return warns;
    }

    function hookSaveAndRender() {
        if (typeof window.saveProduct === 'function' && !window.saveProduct.__skmPhAuditHooked) {
            const origSave = window.saveProduct;
            window.saveProduct = async function () {
                if (window.isPharmacyPriceAuditEnabled() && !window.__skmPhAuditBypassOnce) {
                    const warns = checkSingleProductBeforeSave();
                    if (warns.length > 0 && typeof window.ksMsg === 'function') {
                        const pName = (document.getElementById('pName')?.value || '').trim();
                        const pId = (document.getElementById('pId')?.value || '').trim();
                        const msgHtml = `<div style="text-align:left; font-size:13px; line-height:1.6;">
                            <div style="margin-bottom:8px; font-weight:800;">ពិនិត្យឃើញចំណុចសង្ស័យលើ «${esc(pName)}»៖</div>
                            ${warns.map(w => `<div style="margin-bottom:5px;">${w.text}</div>`).join('')}
                            <div style="margin-top:8px; font-size:12px; color:var(--text-muted);">ចុច <b>«យល់ព្រម»</b> ដើម្បីរក្សាទុកដដែល (និងឈប់ដាស់តឿនសម្រាប់តម្លៃនេះ) ឬ <b>«បោះបង់»</b> ដើម្បីកែវិញ។</div>
                        </div>`;
                        window.ksMsg(msgHtml, '🩺 ពិនិត្យតម្លៃឱសថ (អាចរក្សាទុកដដែល)', true, async () => {
                            window.__skmPhAuditBypassOnce = true;
                            try {
                                await origSave.apply(this, arguments);
                                const savedProd = pId
                                    ? (window.inventory || []).find(x => x && String(x.id) === String(pId))
                                    : (window.inventory || []).slice().reverse().find(x => x && x.name === pName);
                                if (savedProd) {
                                    const cfg = loadAuditCfg();
                                    warns.forEach(w => {
                                        cfg.ignored[`${savedProd.id}__${w.rule}`] = {
                                            fp: makeFingerprint(savedProd, w.rule),
                                            name: savedProd.name,
                                            rule: w.rule,
                                            acceptedByUser: true,
                                            ts: Date.now()
                                        };
                                    });
                                    saveAuditCfg(cfg, false);
                                }
                                syncAuditButton();
                                if (document.getElementById('skmPhAuditModal')?.classList.contains('open')) window.renderPhAuditModal();
                            } finally {
                                window.__skmPhAuditBypassOnce = false;
                            }
                        });
                        return;
                    }
                }
                const res = await origSave.apply(this, arguments);
                syncAuditButton();
                if (document.getElementById('skmPhAuditModal')?.classList.contains('open')) window.renderPhAuditModal();
                return res;
            };
            window.saveProduct.__skmPhAuditHooked = true;
        }

        if (typeof window.renderInventory === 'function' && !window.renderInventory.__skmPhAuditHooked) {
            const origRenderInv = window.renderInventory;
            window.renderInventory = function () {
                const r = origRenderInv.apply(this, arguments);
                syncAuditButton();
                return r;
            };
            window.renderInventory.__skmPhAuditHooked = true;
        }
    }

    // =========================================================================
    // MOUNT SINGLE CLEAN BUTTON ON INVENTORY TOOLBAR
    // =========================================================================
    function syncAuditButton() {
        const enabled = window.isPharmacyPriceAuditEnabled() && isMgrOrAdmin();
        let btn = document.getElementById('skmPhPriceAuditBtn');
        if (!enabled) {
            if (btn) btn.style.display = 'none';
            return;
        }
        const invGrp = document.getElementById('inventoryActionButtonsGroup');
        if (!invGrp) return;

        const res = runPharmacyStockAudit();
        const cnt = res.coreCount + res.webSpellCount;
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'skmPhPriceAuditBtn';
            btn.type = 'button';
            btn.className = 'btn btn-outline';
            btn.onclick = () => window.openPharmacyPriceAuditModal('core');
            invGrp.prepend(btn);
        }
        btn.style.display = 'inline-flex';
        if (cnt > 0) {
            btn.style.borderColor = '#f59e0b';
            btn.style.color = '#f59e0b';
            btn.innerHTML = `🩺 ពិនិត្យតម្លៃ &amp; ស្តុក <span style="background:#ef4444; color:#fff; border-radius:999px; padding:1px 7px; font-size:11px; font-weight:900; margin-left:2px;">${cnt}</span>`;
        } else {
            btn.style.borderColor = '#10b981';
            btn.style.color = '#10b981';
            btn.innerHTML = `🩺 ពិនិត្យតម្លៃ &amp; ស្តុក (✓)`;
        }
    }

    function boot() {
        hookSaveAndRender();
        syncAuditButton();
        setTimeout(() => { hookSaveAndRender(); syncAuditButton(); }, 1000);
        setTimeout(() => { hookSaveAndRender(); syncAuditButton(); }, 2500);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
