/**
 * ============================================================================
 * SKM INTEGRATE POS — DUAL-CONCEPT: SPICY NOODLE + CHINESE HOT POT (v12.44)
 * File: pos_noodle_hotpot_dual.js (Lazy Loaded ONLY when pfNoodleHotpotDual is ON)
 *
 * Built specifically for shops operating TWO concepts under ONE POS & ONE Receipt:
 *   1. 🍜 ផ្នែកមីហឹរ (Spicy Noodle — Spice Level 0–7, Bowl Notes & Auto-Split)
 *   2. 🍲 ផ្នែកស៊ុបចិន Hot Pot (Chinese Hot Pot — Broth Selector, Pot Notes & Auto-Split)
 *   3. 🧾 Single Unified Cart & Single Customer Receipt (Fast Checkout)
 *   4. 📊 Separate Daily / Monthly Accounting Report (មីហឹរ vs ស៊ុបចិន Hot Pot)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_NOODLE_HOTPOT_DUAL_READY__) return;
    window.__SKM_NOODLE_HOTPOT_DUAL_READY__ = true;

    let activeSideFilter = 'all'; // 'all' | 'noodle' | 'hotpot' | 'other'
    let activeReportPreset = 'today'; // 'today' | 'yesterday' | 'month' | 'last_month' | 'custom'

    function getBranch() {
        return (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    }
    function isEnabled() {
        const pf = window.sysSettings && window.sysSettings.proFeatures;
        return Boolean(pf && pf.noodleHotpotDual === true);
    }
    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function escJs(s) {
        return esc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
    }
    function fUsd(n) {
        const v = Number(n) || 0;
        return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    function getRate() {
        return parseFloat(document.getElementById('globalExchangeRate')?.value || window.cartRate || window.sysSettings?.exchangeRate || 4000) || 4000;
    }
    function toast(msg, err = false) {
        if (typeof window.showToast === 'function') window.showToast(msg, Boolean(err));
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    }

    // =========================================================================
    // 1. DIVISION MAPPING (noodle | hotpot | other)
    // =========================================================================
    function getDivisionMap() {
        try {
            const raw = localStorage.getItem(`ks2_${getBranch()}_nh_division_map`);
            const parsed = raw ? JSON.parse(raw) : null;
            return (parsed && typeof parsed === 'object') ? parsed : { categories: {}, items: {} };
        } catch (_) {
            return { categories: {}, items: {} };
        }
    }
    function saveDivisionMap(mapObj) {
        try {
            localStorage.setItem(`ks2_${getBranch()}_nh_division_map`, JSON.stringify(mapObj));
        } catch (_) {}
    }

    function detectItemDivision(prodOrCartItem) {
        if (!prodOrCartItem) return 'other';
        if (prodOrCartItem.nhSide === 'noodle' || prodOrCartItem.nhSide === 'hotpot' || prodOrCartItem.nhSide === 'other') {
            return prodOrCartItem.nhSide;
        }
        const map = getDivisionMap();
        const lookupId = String((prodOrCartItem.isSpicyBowl && prodOrCartItem.baseProdId) ? prodOrCartItem.baseProdId : (prodOrCartItem.id || '')).trim();
        if (lookupId && map.items && map.items[lookupId]) {
            return map.items[lookupId];
        }
        const invMatch = lookupId ? (window.inventory || []).find(p => p && String(p.id) === lookupId) : null;
        const cat = String(prodOrCartItem.category || (invMatch && invMatch.category) || '').trim();
        if (cat && map.categories && map.categories[cat]) {
            return map.categories[cat];
        }
        const text = (cat + ' ' + String(prodOrCartItem.baseName || prodOrCartItem.name || '')).toLowerCase();
        if (/hot\s*pot|hotpot|ហតផត|ស៊ុបចិន|ស៊ុប|ម៉ាឡា|mala|shabu|sukiyaki|ឆ្នាំង|soup/.test(text)) return 'hotpot';
        if (/មីហឹរ|មី|noodle|spicy|ramen|ស៊ីឈួន|គុយទាវ/.test(text)) return 'noodle';
        if (/ភេសជ្ជៈ|drink|beverage|ទឹក|កាហ្វេ|តែ|tea|coffee|beer|ស្រា|coca|sting|vital/.test(text)) return 'other';
        return 'noodle'; // Default food items to Spicy Noodle if uncategorized
    }
    window.skmGetNoodleHotpotSide = detectItemDivision;

    // =========================================================================
    // 2. TOP POS DUAL-CONCEPT FILTER BAR + DASHBOARD SHORTCUT
    // =========================================================================
    function ensureStyles() {
        if (document.getElementById('skmNhDualStyles')) return;
        const st = document.createElement('style');
        st.id = 'skmNhDualStyles';
        st.textContent = `
            .skm-nh-bar { display:flex; gap:6px; flex-wrap:wrap; align-items:center; justify-content:space-between; padding:7px 10px; margin-bottom:8px; border-radius:12px; background:linear-gradient(135deg,rgba(239,68,68,0.10),rgba(245,158,11,0.10)); border:1px solid rgba(239,68,68,0.28); flex-shrink:0; }
            .skm-nh-pills { display:flex; gap:5px; flex-wrap:wrap; align-items:center; }
            .skm-nh-pill { padding:5px 11px; border-radius:999px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-main); font-size:12px; font-weight:800; cursor:pointer; transition:0.15s; display:inline-flex; align-items:center; gap:5px; }
            .skm-nh-pill:hover { border-color:#ef4444; }
            .skm-nh-pill.active-all { background:#0f172a; color:#fff; border-color:#38bdf8; }
            .skm-nh-pill.active-noodle { background:linear-gradient(135deg,#dc2626,#ef4444); color:#fff; border-color:transparent; }
            .skm-nh-pill.active-hotpot { background:linear-gradient(135deg,#d97706,#f59e0b); color:#0f172a; border-color:transparent; }
            .skm-nh-pill.active-other { background:#0284c7; color:#fff; border-color:transparent; }
            .skm-nh-modal-bg { display:none; position:fixed; inset:0; z-index:100060; background:rgba(2,6,23,0.84); justify-content:center; align-items:center; padding:12px; }
            .skm-nh-modal-bg.open { display:flex; }
            .skm-nh-box { background:var(--bg-card,#0f172a); color:var(--text-main,#f8fafc); width:100%; max-width:960px; max-height:90vh; border-radius:20px; border:1px solid var(--border); box-shadow:0 24px 60px rgba(0,0,0,0.6); display:flex; flex-direction:column; overflow:hidden; }
            .skm-nh-head { padding:12px 16px; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; gap:8px; background:linear-gradient(135deg,rgba(220,38,38,0.16),rgba(245,158,11,0.14)); flex-wrap:wrap; }
            .skm-nh-body { flex:1; overflow-y:auto; padding:14px 16px; display:flex; flex-direction:column; gap:12px; }
            .skm-nh-kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:10px; }
            .skm-nh-kpi { padding:13px 15px; border-radius:14px; border:1px solid var(--border); background:rgba(15,23,42,0.25); }
            .skm-nh-tbl { width:100%; border-collapse:collapse; font-size:12.5px; }
            .skm-nh-tbl th { background:rgba(0,0,0,0.25); padding:8px 10px; text-align:left; border-bottom:1px solid var(--border); font-weight:800; }
            .skm-nh-tbl td { padding:7px 10px; border-bottom:1px solid var(--border); }
            .skm-nh-inp { height:35px; padding:4px 10px; border-radius:9px; border:1px solid var(--border); background:var(--bg-dark,#0f172a); color:var(--text-main,#f8fafc); font-size:12.5px; font-weight:700; outline:none; }
            :root.light-theme .skm-nh-box { background:#ffffff; color:#0f172a; }
            :root.light-theme .skm-nh-kpi { background:#f8fafc; }
            :root.light-theme .skm-nh-tbl th { background:#f1f5f9; color:#0f172a; }
            :root.light-theme .skm-nh-inp { background:#ffffff; color:#0f172a; border-color:#cbd5e1; }
        `;
        document.head.appendChild(st);
    }

    function syncBarsAndButtons() {
        const on = isEnabled();

        // 1. Dashboard Shortcut Button
        const dashTb = document.querySelector('#tab-dashboard .toolbar');
        let dashBtn = document.getElementById('skmNhDashReportBtn');
        if (dashTb) {
            if (!on) { if (dashBtn) dashBtn.style.display = 'none'; }
            else {
                if (!dashBtn) {
                    dashBtn = document.createElement('button');
                    dashBtn.id = 'skmNhDashReportBtn';
                    dashBtn.type = 'button';
                    dashBtn.className = 'btn';
                    dashBtn.style.cssText = 'background:linear-gradient(135deg,#dc2626,#f59e0b); color:#ffffff; font-weight:900; padding:8px 13px; font-size:12.5px;';
                    dashBtn.onclick = () => window.openNoodleHotpotReportModal();
                    dashTb.appendChild(dashBtn);
                }
                dashBtn.style.display = 'inline-flex';
                dashBtn.innerHTML = '🍜🍲 បញ្ជី មីហឹរ / ស៊ុបចិន';
            }
        }

        // 2. POS Top Dual Switcher Bar
        const posCatsEl = document.getElementById('posCategoryTabs');
        let bar = document.getElementById('skmNhPosBar');
        if (posCatsEl && posCatsEl.parentNode) {
            if (!on) {
                if (bar) bar.style.display = 'none';
                return;
            }
            ensureStyles();
            if (!bar) {
                bar = document.createElement('div');
                bar.id = 'skmNhPosBar';
                bar.className = 'skm-nh-bar';
                posCatsEl.parentNode.insertBefore(bar, posCatsEl);
            }
            bar.style.display = 'flex';
            bar.innerHTML = `
                <div class="skm-nh-pills">
                    <button type="button" class="skm-nh-pill ${activeSideFilter === 'all' ? 'active-all' : ''}" onclick="window._skmSetNhFilter('all')">✨ ទាំងអស់ (បុងរួម)</button>
                    <button type="button" class="skm-nh-pill ${activeSideFilter === 'noodle' ? 'active-noodle' : ''}" onclick="window._skmSetNhFilter('noodle')">🍜 ផ្នែកមីហឹរ</button>
                    <button type="button" class="skm-nh-pill ${activeSideFilter === 'hotpot' ? 'active-hotpot' : ''}" onclick="window._skmSetNhFilter('hotpot')">🍲 ស៊ុបចិន Hot Pot</button>
                    <button type="button" class="skm-nh-pill ${activeSideFilter === 'other' ? 'active-other' : ''}" onclick="window._skmSetNhFilter('other')">🥤 ភេសជ្ជៈ/ផ្សេងៗ</button>
                </div>
                <div style="display:flex; gap:5px; flex-wrap:wrap;">
                    <button type="button" class="skm-nh-pill" style="border-color:#f59e0b; color:#f59e0b;" onclick="window.openNoodleHotpotReportModal()">📊 បញ្ជីបំបែក មីហឹរ ↔ ស៊ុបចិន</button>
                    <button type="button" class="skm-nh-pill" onclick="window.openNoodleHotpotSetupModal()" title="កំណត់ថាមុខម្ហូប/ប្រភេទណាជា មីហឹរ ឬ ស៊ុបចិន">⚙️ បែងចែកមុខម្ហូប</button>
                </div>
            `;
        }
    }

    window._skmSetNhFilter = function (side) {
        activeSideFilter = side;
        syncBarsAndButtons();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
    };

    // =========================================================================
    // 3. HOOK POS PRODUCT FILTER & CART ITEM CUSTOMIZER (SPICY 0-7 + HOT POT BROTH)
    // =========================================================================
    function hookPosRendering() {
        // A. Hook renderPOSProducts so clicking 🍜 មីហឹរ or 🍲 ស៊ុបចិន filters the grid cleanly
        if (typeof window.renderPOSProducts === 'function' && !window.renderPOSProducts.__skmNhHooked) {
            const origRenderPos = window.renderPOSProducts;
            window.renderPOSProducts = function () {
                const res = origRenderPos.apply(this, arguments);
                if (!isEnabled() || activeSideFilter === 'all') return res;
                try {
                    const grid = document.getElementById('posProductGridContainer');
                    if (!grid) return res;
                    const invById = new Map((window.inventory || []).filter(Boolean).map(p => [String(p.id), p]));
                    grid.querySelectorAll('[onclick*="addToCart"]').forEach(card => {
                        const m = String(card.getAttribute('onclick') || '').match(/addToCart\(\s*['"]([^'"]+)['"]\s*\)/);
                        if (!m) return;
                        const prod = invById.get(String(m[1]));
                        if (!prod) return;
                        const side = detectItemDivision(prod);
                        const wrap = card.closest('.pos-card, .product-card, tr') || card;
                        wrap.style.display = (side === activeSideFilter) ? '' : 'none';
                    });
                } catch (_) {}
                return res;
            };
            window.renderPOSProducts.__skmNhHooked = true;
        }

        // B. Hook addToCart to stamp nhSide onto newly added items
        if (typeof window.addToCart === 'function' && !window.addToCart.__skmNhHooked) {
            const origAdd = window.addToCart;
            window.addToCart = function (id) {
                const res = origAdd.apply(this, arguments);
                if (isEnabled() && Array.isArray(window.cart)) {
                    const item = window.cart.find(c => c && String(c.id) === String(id));
                    if (item && !item.nhSide) {
                        item.nhSide = detectItemDivision(item);
                    }
                }
                return res;
            };
            window.addToCart.__skmNhHooked = true;
        }

        // C. Hook renderCart to inject 🌶️ ហឹរ 0-7 (for Noodle) or 🍲 ទឹកស៊ុប (for Hot Pot) buttons
        if (typeof window.renderCart === 'function' && !window.renderCart.__skmNhHooked) {
            const origRenderCart = window.renderCart;
            window.renderCart = function () {
                const res = origRenderCart.apply(this, arguments);
                if (!isEnabled() || !Array.isArray(window.cart) || !window.cart.length) return res;
                try {
                    const rows = document.querySelectorAll('#cartItems .cart-item');
                    rows.forEach((rowEl, idx) => {
                        const c = window.cart[idx];
                        if (!c || c.isFoc) return;
                        const side = detectItemDivision(c);
                        c.nhSide = side;
                        if (side === 'other') return;

                        // Avoid duplicating if pfSpicyNoodlePro already rendered its button
                        if (rowEl.querySelector('[onclick*="openSpicyNoodleBowlModal"]') || rowEl.querySelector('.skm-nh-item-btn')) return;

                        const titleWrap = rowEl.querySelector('div[style*="word-break:break-word"]');
                        if (!titleWrap) return;

                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = 'skm-nh-item-btn';
                        if (side === 'noodle') {
                            const hasSp = (c.spicyLevel !== undefined && c.spicyLevel !== '') || Boolean(c.kitchenNote);
                            const lbl = (c.spicyLevel !== undefined && c.spicyLevel !== '') ? `🌶️កម្រិត ${c.spicyLevel}` : (c.kitchenNote ? '🌶️Note✓' : '🌶️ហឹរ 0-7');
                            btn.style.cssText = `border:1px solid ${hasSp ? '#ef4444' : 'var(--border)'}; background:${hasSp ? 'rgba(239,68,68,0.18)' : 'transparent'}; color:${hasSp ? '#ef4444' : 'var(--text-muted)'}; border-radius:5px; padding:1px 6px; font-size:10px; font-weight:800; cursor:pointer; margin-left:4px;`;
                            btn.textContent = lbl;
                            btn.onclick = () => window.openNhItemCustomModal(String(c.id), 'noodle');
                        } else if (side === 'hotpot') {
                            const hasHp = Boolean(c.hotpotBroth || c.kitchenNote);
                            const lbl = c.hotpotBroth ? `🍲${c.hotpotBroth}` : (c.kitchenNote ? '🍲Note✓' : '🍲ទឹកស៊ុប');
                            btn.style.cssText = `border:1px solid ${hasHp ? '#f59e0b' : 'var(--border)'}; background:${hasHp ? 'rgba(245,158,11,0.20)' : 'transparent'}; color:${hasHp ? '#f59e0b' : 'var(--text-muted)'}; border-radius:5px; padding:1px 6px; font-size:10px; font-weight:800; cursor:pointer; margin-left:4px;`;
                            btn.textContent = lbl;
                            btn.onclick = () => window.openNhItemCustomModal(String(c.id), 'hotpot');
                        }
                        titleWrap.appendChild(btn);
                    });
                } catch (_) {}
                return res;
            };
            window.renderCart.__skmNhHooked = true;
        }
    }

    // =========================================================================
    // 4. TOUCH MODAL FOR SPICY NOODLE (0-7) & CHINESE HOT POT BROTH SELECTION
    // =========================================================================
    const HOTPOT_BROTHS = [
        '🔥 ស៊ុបម៉ាឡាហឹរ (Mala)',
        '🦴 ស៊ុបឆ្អឹង/ស៊ុបថ្លា',
        '🍄 ស៊ុបផ្សិត',
        '🍅 ស៊ុបប៉េងប៉ោះ',
        '☯️ ឆ្នាំងភ្លោះ ២ រសជាតិ'
    ];
    const NOODLE_QUICK_NOTES = ['អត់សណ្តែកបណ្តុះ', 'អត់ជី', 'អត់ខ្ទឹម', 'ថែមហឹរ', 'ខ្ចប់បំបែកទឹកស៊ុប'];
    const HOTPOT_QUICK_NOTES = ['ហឹរតិច', 'ហឹរកណ្តាល', 'ហឹរខ្លាំង', 'ថែមទឹកស៊ុប', 'អត់គ្រឿងក្នុង', 'ខ្ចប់'];

    window.openNhItemCustomModal = function (cartId, side) {
        ensureStyles();
        const c = (window.cart || []).find(x => x && String(x.id) === String(cartId));
        if (!c) return;
        const actualSide = side || detectItemDivision(c);
        const baseName = String(c.baseName || c.name || '').replace(/\s*\[[^\]]+\]\s*$/g, '').trim();

        let modal = document.getElementById('skmNhItemModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmNhItemModal';
            modal.className = 'skm-nh-modal-bg';
            modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('open'); };
            document.body.appendChild(modal);
        }

        const isNoodle = actualSide === 'noodle';
        const curSpice = (c.spicyLevel !== undefined && c.spicyLevel !== '') ? String(c.spicyLevel) : '';
        const curBroth = c.hotpotBroth || '';
        const curNote = c.kitchenNote || '';

        modal.innerHTML = `
            <div class="skm-nh-box" style="max-width:460px;">
                <div class="skm-nh-head">
                    <strong style="font-size:15px;">${isNoodle ? '🍜 កំណត់កម្រិតហឹរ & Note មីហឹរ' : '🍲 រើសរសជាតិទឹកស៊ុបចិន Hot Pot'}</strong>
                    <button type="button" class="btn btn-outline" style="padding:3px 9px; border:none; font-size:17px;" onclick="document.getElementById('skmNhItemModal').classList.remove('open')">✕</button>
                </div>
                <div class="skm-nh-body">
                    <div style="font-weight:900; font-size:14px; color:#38bdf8;">${esc(baseName)} (ចំនួនក្នុងកន្ត្រក៖ ${c.cartQty})</div>
                    <input type="hidden" id="nhModalCartId" value="${esc(c.id)}">
                    <input type="hidden" id="nhModalSide" value="${esc(actualSide)}">
                    <input type="hidden" id="nhModalChoiceVal" value="${esc(isNoodle ? curSpice : curBroth)}">

                    ${isNoodle ? `
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:6px;">🌶️ ជ្រើសរើសកម្រិតហឹរ (0 ដល់ 7)៖</label>
                            <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:6px;" id="nhChoiceBtns">
                                ${[0,1,2,3,4,5,6,7].map(lvl => `
                                    <button type="button" class="skm-nh-pill ${curSpice === String(lvl) ? 'active-noodle' : ''}" style="justify-content:center; padding:8px 4px;" onclick="window._skmSelectNhChoice(this, '${lvl}')">
                                        ${lvl === 0 ? '0 (អត់ហឹរ)' : '🌶️ កម្រិត ' + lvl}
                                    </button>
                                `).join('')}
                            </div>
                        </div>
                    ` : `
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:6px;">🍲 ជ្រើសរើសទឹកស៊ុប / ប្រភេទឆ្នាំង៖</label>
                            <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:6px;" id="nhChoiceBtns">
                                ${HOTPOT_BROTHS.map(br => `
                                    <button type="button" class="skm-nh-pill ${curBroth === br ? 'active-hotpot' : ''}" style="justify-content:center; padding:8px 6px;" onclick="window._skmSelectNhChoice(this, '${escJs(br)}')">
                                        ${esc(br)}
                                    </button>
                                `).join('')}
                            </div>
                        </div>
                    `}

                    <div>
                        <label style="font-size:12px; font-weight:800; display:block; margin-bottom:6px;">📝 ចំណាំរហ័សជូនផ្ទះបាយ (Quick Note)៖</label>
                        <div style="display:flex; flex-wrap:wrap; gap:5px; margin-bottom:7px;">
                            ${(isNoodle ? NOODLE_QUICK_NOTES : HOTPOT_QUICK_NOTES).map(nt => `
                                <button type="button" class="skm-nh-pill" style="font-size:11px; padding:4px 9px;" onclick="window._skmAppendNhNote('${escJs(nt)}')">+ ${esc(nt)}</button>
                            `).join('')}
                        </div>
                        <input id="nhModalNoteInp" class="skm-nh-inp" style="width:100%;" value="${esc(curNote)}" placeholder="វាយចំណាំបន្ថែម...">
                    </div>

                    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
                        ${c.cartQty > 1 ? `<button type="button" class="btn btn-outline" style="flex:1; font-size:12px; border-color:#f59e0b; color:#f59e0b;" onclick="window._skmSaveNhItemCustom(true)">✂️ បំបែក ១ ចាន/ឆ្នាំងផ្សេង</button>` : ''}
                        <button type="button" class="btn btn-success" style="flex:1.4; padding:10px; font-weight:900;" onclick="window._skmSaveNhItemCustom(false)">✅ រក្សាទុក</button>
                    </div>
                </div>
            </div>
        `;
        modal.classList.add('open');
    };

    window._skmSelectNhChoice = function (btnEl, val) {
        const side = document.getElementById('nhModalSide')?.value || 'noodle';
        document.getElementById('nhModalChoiceVal').value = val;
        document.querySelectorAll('#nhChoiceBtns .skm-nh-pill').forEach(b => {
            b.classList.remove('active-noodle', 'active-hotpot');
        });
        btnEl.classList.add(side === 'noodle' ? 'active-noodle' : 'active-hotpot');
    };

    window._skmAppendNhNote = function (txt) {
        const inp = document.getElementById('nhModalNoteInp');
        if (!inp) return;
        const cur = inp.value.trim();
        if (!cur) inp.value = txt;
        else if (!cur.includes(txt)) inp.value = cur + ', ' + txt;
    };

    window._skmSaveNhItemCustom = function (splitOne) {
        const cartId = document.getElementById('nhModalCartId')?.value;
        const side = document.getElementById('nhModalSide')?.value || 'noodle';
        const choice = (document.getElementById('nhModalChoiceVal')?.value || '').trim();
        const note = (document.getElementById('nhModalNoteInp')?.value || '').trim();
        const item = (window.cart || []).find(c => c && String(c.id) === String(cartId));
        if (!item) return;

        const baseName = String(item.baseName || item.name || '').replace(/\s*\[[^\]]+\]\s*$/g, '').trim();
        const tag = side === 'noodle'
            ? (choice !== '' ? ` [🌶️ កម្រិត ${choice}]` : '')
            : (choice !== '' ? ` [${choice}]` : '');

        if (splitOne && item.cartQty > 1) {
            item.cartQty -= 1;
            item.qty = item.cartQty;
            const origId = (item.isSpicyBowl && item.baseProdId) ? item.baseProdId : item.id;
            window.cart.push({
                ...item,
                id: `NH_${origId}_${Date.now()}`,
                baseProdId: origId,
                baseName,
                name: baseName + tag,
                isSpicyBowl: true,
                nhSide: side,
                spicyLevel: side === 'noodle' ? choice : '',
                hotpotBroth: side === 'hotpot' ? choice : '',
                kitchenNote: note,
                cartQty: 1,
                qty: 1
            });
        } else {
            item.baseName = baseName;
            item.name = baseName + tag;
            item.nhSide = side;
            if (side === 'noodle') item.spicyLevel = choice;
            else item.hotpotBroth = choice;
            item.kitchenNote = note;
        }

        document.getElementById('skmNhItemModal')?.classList.remove('open');
        if (typeof window.renderCart === 'function') window.renderCart();
        toast('✅ បានរក្សាទុកជម្រើសក្នុងកន្ត្រក!');
    };

    // =========================================================================
    // 5. CATEGORY / ITEM DIVISION SETUP MODAL (មីហឹរ vs ស៊ុបចិន Hot Pot)
    // =========================================================================
    window.openNoodleHotpotSetupModal = function () {
        ensureStyles();
        const map = getDivisionMap();
        const cats = [...new Set((window.inventory || []).filter(p => p && p.category).map(p => String(p.category).trim()).filter(Boolean))];

        let modal = document.getElementById('skmNhSetupModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmNhSetupModal';
            modal.className = 'skm-nh-modal-bg';
            modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('open'); };
            document.body.appendChild(modal);
        }

        modal.innerHTML = `
            <div class="skm-nh-box" style="max-width:680px;">
                <div class="skm-nh-head">
                    <strong style="font-size:15px;">⚙️ កំណត់ការបែងចែកបញ្ជី៖ 🍜 មីហឹរ ↔ 🍲 ស៊ុបចិន Hot Pot</strong>
                    <button type="button" class="btn btn-outline" style="padding:3px 9px; border:none; font-size:17px;" onclick="document.getElementById('skmNhSetupModal').classList.remove('open')">✕</button>
                </div>
                <div class="skm-nh-body">
                    <div style="font-size:12.5px; color:var(--text-muted); line-height:1.5;">
                        💡 កំណត់ថាក្រុមមុខម្ហូប (Category) នីមួយៗស្ថិតនៅផ្នែក <b>🍜 មីហឹរ</b> ឬ <b>🍲 ស៊ុបចិន Hot Pot</b> ដើម្បីឱ្យប្រព័ន្ធបូកបំបែកបញ្ជីចំណូលប្រចាំថ្ងៃ និងចុងខែបានត្រឹមត្រូវ ១០០% (ទោះភ្ញៀវកុម្ម៉ង់ក្នុងបុងតែមួយក៏ដោយ)៖
                    </div>
                    <table class="skm-nh-tbl">
                        <thead><tr><th>ប្រភេទមុខម្ហូប (Category)</th><th>ចំនួនមុខ</th><th>ផ្នែកគណនេយ្យ (Division)</th></tr></thead>
                        <tbody>
                            ${cats.length ? cats.map(c => {
                                const cnt = (window.inventory || []).filter(p => p && String(p.category || '').trim() === c).length;
                                const cur = (map.categories && map.categories[c]) || detectItemDivision({ category: c, name: c });
                                return `<tr>
                                    <td><b>${esc(c)}</b></td>
                                    <td>${cnt} មុខ</td>
                                    <td>
                                        <select class="skm-nh-inp" onchange="window._skmSetCatDivision('${escJs(c)}', this.value)">
                                            <option value="noodle" ${cur === 'noodle' ? 'selected' : ''}>🍜 ផ្នែកមីហឹរ (Spicy Noodle)</option>
                                            <option value="hotpot" ${cur === 'hotpot' ? 'selected' : ''}>🍲 ផ្នែកស៊ុបចិន Hot Pot</option>
                                            <option value="other" ${cur === 'other' ? 'selected' : ''}>🥤 ភេសជ្ជៈ / ផ្សេងៗ</option>
                                        </select>
                                    </td>
                                </tr>`;
                            }).join('') : `<tr><td colspan="3" style="text-align:center; padding:18px; color:var(--text-muted);">មិនទាន់មានប្រភេទមុខម្ហូប (Category) ក្នុងស្តុកទេ</td></tr>`}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
        modal.classList.add('open');
    };

    window._skmSetCatDivision = function (catName, divVal) {
        const map = getDivisionMap();
        if (!map.categories) map.categories = {};
        map.categories[catName] = divVal;
        saveDivisionMap(map);
        toast(`✅ បានកំណត់ "${catName}" ទៅផ្នែក ${divVal === 'noodle' ? '🍜 មីហឹរ' : (divVal === 'hotpot' ? '🍲 ស៊ុបចិន Hot Pot' : '🥤 ភេសជ្ជៈ/ផ្សេងៗ')}!`);
    };

    // =========================================================================
    // 6. SEPARATE DAILY / MONTHLY ACCOUNTING REPORT (មីហឹរ vs ស៊ុបចិន HOT POT)
    // =========================================================================
    function getPresetRange(preset) {
        const now = new Date();
        const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
        const pad = n => String(n).padStart(2, '0');
        const iso = dt => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;

        if (preset === 'today') {
            const s = iso(now);
            return { from: s, to: s, label: `ថ្ងៃនេះ (${s})` };
        }
        if (preset === 'yesterday') {
            const yest = new Date(y, m, d - 1);
            const s = iso(yest);
            return { from: s, to: s, label: `ម្សិលមិញ (${s})` };
        }
        if (preset === 'month') {
            const first = new Date(y, m, 1);
            return { from: iso(first), to: iso(now), label: `ខែនេះ (${y}-${pad(m + 1)})` };
        }
        if (preset === 'last_month') {
            const first = new Date(y, m - 1, 1);
            const last = new Date(y, m, 0);
            return { from: iso(first), to: iso(last), label: `ខែមុន (${first.getFullYear()}-${pad(first.getMonth() + 1)})` };
        }
        const f = document.getElementById('nhRepFrom')?.value || iso(now);
        const t = document.getElementById('nhRepTo')?.value || iso(now);
        return { from: f, to: t, label: `${f} ដល់ ${t}` };
    }

    function computeDualDivisionStats(fromStr, toStr) {
        const fromMs = new Date(fromStr + 'T00:00:00.000').getTime();
        const toMs = new Date(toStr + 'T23:59:59.999').getTime();
        const rate = getRate();
        const invById = new Map((window.inventory || []).filter(Boolean).map(p => [String(p.id), p]));

        const sides = {
            noodle: { key: 'noodle', title: '🍜 ផ្នែកមីហឹរ (Spicy Noodle)', revUsd: 0, costUsd: 0, qty: 0, invSet: new Set(), topMap: {} },
            hotpot: { key: 'hotpot', title: '🍲 ផ្នែកស៊ុបចិន Hot Pot', revUsd: 0, costUsd: 0, qty: 0, invSet: new Set(), topMap: {} },
            other:  { key: 'other',  title: '🥤 ភេសជ្ជៈ / ផ្សេងៗ', revUsd: 0, costUsd: 0, qty: 0, invSet: new Set(), topMap: {} }
        };

        let totalInvoices = 0;
        let grandRevUsd = 0;

        (window.invoices || []).forEach(inv => {
            if (!inv) return;
            const ts = Number(inv.timestamp) || Date.parse(inv.date || '') || 0;
            if (ts < fromMs || ts > toMs) return;

            const items = Array.isArray(inv.items) ? inv.items.filter(Boolean) : [];
            if (!items.length) return;
            totalInvoices++;

            // Calculate raw line totals first so any invoice-level discount is allocated proportionally!
            let rawSum = 0;
            const parsedLines = items.map(it => {
                const qty = parseFloat(it.cartQty !== undefined ? it.cartQty : it.qty) || 1;
                const priceUsd = parseFloat(it.price) > 0 ? parseFloat(it.price) : ((parseFloat(it.riel) || 0) / rate);
                const lineRev = priceUsd * qty;
                const baseId = String((it.isSpicyBowl && it.baseProdId) ? it.baseProdId : (it.id || ''));
                const origP = invById.get(baseId);
                const unitCost = parseFloat(it.cost) || (origP ? (parseFloat(origP.cost) || 0) : 0);
                const side = detectItemDivision(it);
                rawSum += lineRev;
                return { it, qty, lineRev, lineCost: unitCost * qty, side };
            });

            const invFinal = parseFloat(inv.totalAmount !== undefined ? inv.totalAmount : (inv.total || rawSum)) || 0;
            const ratio = rawSum > 0 ? (invFinal / rawSum) : 1;
            grandRevUsd += invFinal;

            parsedLines.forEach(ln => {
                const bucket = sides[ln.side] || sides.other;
                const netLineRev = ln.lineRev * ratio;
                bucket.revUsd += netLineRev;
                bucket.costUsd += ln.lineCost;
                bucket.qty += ln.qty;
                bucket.invSet.add(String(inv.id || ts));

                const cleanName = String(ln.it.baseName || ln.it.name || 'មុខម្ហូប').replace(/\s*\[[^\]]+\]\s*$/g, '').trim();
                if (!bucket.topMap[cleanName]) bucket.topMap[cleanName] = { name: cleanName, qty: 0, rev: 0 };
                bucket.topMap[cleanName].qty += ln.qty;
                bucket.topMap[cleanName].rev += netLineRev;
            });
        });

        return { sides, totalInvoices, grandRevUsd, rate };
    }

    window.openNoodleHotpotReportModal = function (presetOverride) {
        ensureStyles();
        if (presetOverride) activeReportPreset = presetOverride;
        const range = getPresetRange(activeReportPreset);
        const { sides, totalInvoices, grandRevUsd, rate } = computeDualDivisionStats(range.from, range.to);

        const pctOf = (v) => grandRevUsd > 0 ? ((v / grandRevUsd) * 100).toFixed(1) : '0.0';
        const topNoodle = Object.values(sides.noodle.topMap).sort((a, b) => b.rev - a.rev).slice(0, 6);
        const topHotpot = Object.values(sides.hotpot.topMap).sort((a, b) => b.rev - a.rev).slice(0, 6);

        let modal = document.getElementById('skmNhReportModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmNhReportModal';
            modal.className = 'skm-nh-modal-bg';
            modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('open'); };
            document.body.appendChild(modal);
        }

        modal.innerHTML = `
            <div class="skm-nh-box">
                <div class="skm-nh-head">
                    <div>
                        <strong style="font-size:16px;">📊 បញ្ជីបំបែកចំណូល៖ 🍜 ផ្នែកមីហឹរ ↔ 🍲 ផ្នែកស៊ុបចិន Hot Pot</strong>
                        <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">លក់ក្នុងបុងតែមួយជូនភ្ញៀវ តែបំបែកបញ្ជីចំណូល និងចំនួនលក់ដាច់ដោយឡែក ១០០%</div>
                    </div>
                    <button type="button" class="btn btn-outline" style="padding:4px 10px; border:none; font-size:18px;" onclick="document.getElementById('skmNhReportModal').classList.remove('open')">✕</button>
                </div>
                <div class="skm-nh-body">
                    <!-- Period Switcher -->
                    <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; justify-content:space-between;">
                        <div style="display:flex; gap:5px; flex-wrap:wrap;">
                            <button type="button" class="skm-nh-pill ${activeReportPreset === 'today' ? 'active-all' : ''}" onclick="window.openNoodleHotpotReportModal('today')">📅 ថ្ងៃនេះ</button>
                            <button type="button" class="skm-nh-pill ${activeReportPreset === 'yesterday' ? 'active-all' : ''}" onclick="window.openNoodleHotpotReportModal('yesterday')">⏮️ ម្សិលមិញ</button>
                            <button type="button" class="skm-nh-pill ${activeReportPreset === 'month' ? 'active-all' : ''}" onclick="window.openNoodleHotpotReportModal('month')">🗓️ ខែនេះ</button>
                            <button type="button" class="skm-nh-pill ${activeReportPreset === 'last_month' ? 'active-all' : ''}" onclick="window.openNoodleHotpotReportModal('last_month')">📆 ខែមុន</button>
                        </div>
                        <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
                            <input type="date" id="nhRepFrom" class="skm-nh-inp" value="${range.from}" onchange="window.openNoodleHotpotReportModal('custom')">
                            <span style="font-size:12px; color:var(--text-muted);">ដល់</span>
                            <input type="date" id="nhRepTo" class="skm-nh-inp" value="${range.to}" onchange="window.openNoodleHotpotReportModal('custom')">
                        </div>
                    </div>

                    <!-- Side-by-Side KPI Cards -->
                    <div class="skm-nh-kpis">
                        <div class="skm-nh-kpi" style="border-left:4px solid #ef4444;">
                            <div style="font-size:12px; font-weight:800; color:#ef4444;">🍜 ផ្នែកមីហឹរ (Spicy Noodle)</div>
                            <div style="font-size:22px; font-weight:900; margin:4px 0;">${fUsd(sides.noodle.revUsd)} <small style="font-size:12px; color:var(--text-muted);">(${pctOf(sides.noodle.revUsd)}%)</small></div>
                            <div style="font-size:11.5px; color:var(--text-muted);">
                                ≈ ${Math.round(sides.noodle.revUsd * rate).toLocaleString()} ៛ • លក់បាន <b>${sides.noodle.qty}</b> ចាន/មុខ (${sides.noodle.invSet.size} បុង)
                            </div>
                        </div>

                        <div class="skm-nh-kpi" style="border-left:4px solid #f59e0b;">
                            <div style="font-size:12px; font-weight:800; color:#f59e0b;">🍲 ផ្នែកស៊ុបចិន Hot Pot</div>
                            <div style="font-size:22px; font-weight:900; margin:4px 0;">${fUsd(sides.hotpot.revUsd)} <small style="font-size:12px; color:var(--text-muted);">(${pctOf(sides.hotpot.revUsd)}%)</small></div>
                            <div style="font-size:11.5px; color:var(--text-muted);">
                                ≈ ${Math.round(sides.hotpot.revUsd * rate).toLocaleString()} ៛ • លក់បាន <b>${sides.hotpot.qty}</b> ឈុត/មុខ (${sides.hotpot.invSet.size} បុង)
                            </div>
                        </div>

                        <div class="skm-nh-kpi" style="border-left:4px solid #10b981;">
                            <div style="font-size:12px; font-weight:800; color:#10b981;">💰 សរុបរួមទាំងអស់ (${totalInvoices} បុង)</div>
                            <div style="font-size:22px; font-weight:900; margin:4px 0; color:#10b981;">${fUsd(grandRevUsd)}</div>
                            <div style="font-size:11.5px; color:var(--text-muted);">
                                ≈ ${Math.round(grandRevUsd * rate).toLocaleString()} ៛ ${sides.other.revUsd > 0 ? `• ភេសជ្ជៈ/ផ្សេងៗ៖ <b>${fUsd(sides.other.revUsd)}</b>` : ''}
                            </div>
                        </div>
                    </div>

                    <!-- Summary Accounting Table -->
                    <div style="overflow-x:auto; border-radius:12px; border:1px solid var(--border);">
                        <table class="skm-nh-tbl">
                            <thead><tr><th>ផ្នែកអាជីវកម្ម</th><th>ចំនួនបុង</th><th>ចំនួនលក់</th><th>ចំណូល ($)</th><th>ចំណូល (៛)</th><th>ចំណែក %</th><th>ចំណេញប៉ាន់ស្មាន</th></tr></thead>
                            <tbody>
                                ${[sides.noodle, sides.hotpot, sides.other].filter(s => s.key !== 'other' || s.revUsd > 0).map(s => `
                                    <tr>
                                        <td><b>${s.title}</b></td>
                                        <td>${s.invSet.size}</td>
                                        <td><b>${s.qty}</b></td>
                                        <td style="font-weight:900; color:#10b981;">${fUsd(s.revUsd)}</td>
                                        <td>${Math.round(s.revUsd * rate).toLocaleString()} ៛</td>
                                        <td><b>${pctOf(s.revUsd)}%</b></td>
                                        <td style="font-weight:800;">${fUsd(s.revUsd - s.costUsd)}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>

                    <!-- Top Items Side-by-Side -->
                    <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(270px,1fr)); gap:12px;">
                        <div class="skm-nh-kpi">
                            <strong style="font-size:13px; color:#ef4444; display:block; margin-bottom:6px;">🍜 មុខម្ហូបលក់ដាច់ខាង «មីហឹរ»</strong>
                            ${topNoodle.length ? topNoodle.map((x, i) => `<div style="display:flex; justify-content:space-between; font-size:12px; padding:3px 0; border-bottom:1px dashed var(--border);"><span>${i + 1}. ${esc(x.name)} (×${x.qty})</span><b>${fUsd(x.rev)}</b></div>`).join('') : '<div style="font-size:12px; color:var(--text-muted);">មិនទាន់មានទិន្នន័យ</div>'}
                        </div>
                        <div class="skm-nh-kpi">
                            <strong style="font-size:13px; color:#f59e0b; display:block; margin-bottom:6px;">🍲 មុខម្ហូបលក់ដាច់ខាង «ស៊ុបចិន Hot Pot»</strong>
                            ${topHotpot.length ? topHotpot.map((x, i) => `<div style="display:flex; justify-content:space-between; font-size:12px; padding:3px 0; border-bottom:1px dashed var(--border);"><span>${i + 1}. ${esc(x.name)} (×${x.qty})</span><b>${fUsd(x.rev)}</b></div>`).join('') : '<div style="font-size:12px; color:var(--text-muted);">មិនទាន់មានទិន្នន័យ</div>'}
                        </div>
                    </div>

                    <!-- Action Buttons -->
                    <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:flex-end;">
                        <button type="button" class="btn btn-outline" onclick="window._skmExportNhCsv()">📥 Export Excel (CSV)</button>
                        <button type="button" class="btn btn-outline" onclick="window._skmPrintNhReport()">🖨️ ព្រីនរបាយការណ៍បំបែក</button>
                        <button type="button" class="btn btn-primary" onclick="window._skmSendNhTelegram()">📲 ផ្ញើសង្ខេបចូល Telegram</button>
                    </div>
                </div>
            </div>
        `;
        modal.classList.add('open');
    };

    window._skmSendNhTelegram = async function () {
        const range = getPresetRange(activeReportPreset);
        const { sides, totalInvoices, grandRevUsd, rate } = computeDualDivisionStats(range.from, range.to);
        const sys = window.sysSettings || {};
        const tok = String(sys.orderTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
        const cid = String(sys.antiFraudTelegramChatId || sys.orderTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
        if (!tok || !cid) return toast('⚠️ សូមដាក់ Bot Token & Chat ID ក្នុងការកំណត់ហាងសិន!', true);

        const lines = [
            `📊 <b>របាយការណ៍បំបែកបញ្ជី៖ មីហឹរ ↔ ស៊ុបចិន Hot Pot</b>`,
            `🏪 ហាង៖ <b>${esc(window.shopName || getBranch())}</b>`,
            `📅 កាលបរិច្ឆេទ៖ <b>${esc(range.label)}</b>`,
            `──────────────`,
            `🍜 <b>ផ្នែកមីហឹរ៖</b> ${fUsd(sides.noodle.revUsd)} (${Math.round(sides.noodle.revUsd * rate).toLocaleString()} ៛) — ${sides.noodle.qty} មុខ`,
            `🍲 <b>ផ្នែកស៊ុបចិន Hot Pot៖</b> ${fUsd(sides.hotpot.revUsd)} (${Math.round(sides.hotpot.revUsd * rate).toLocaleString()} ៛) — ${sides.hotpot.qty} មុខ`,
            sides.other.revUsd > 0 ? `🥤 <b>ភេសជ្ជៈ/ផ្សេងៗ៖</b> ${fUsd(sides.other.revUsd)}` : '',
            `──────────────`,
            `💰 <b>សរុបរួម (${totalInvoices} បុង)៖ ${fUsd(grandRevUsd)}</b> (${Math.round(grandRevUsd * rate).toLocaleString()} ៛)`
        ].filter(Boolean);

        try {
            const r = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: cid, text: lines.join('\n'), parse_mode: 'HTML' })
            });
            const j = await r.json().catch(() => ({}));
            if (r.ok && j.ok) toast('📲 បានផ្ញើបញ្ជីបំបែក មីហឹរ ↔ ស៊ុបចិន ចូល Telegram ជោគជ័យ!');
            else toast('❌ Telegram Error: ' + (j.description || 'Error'), true);
        } catch (_) {
            toast('❌ ផ្ញើ Telegram បរាជ័យ!', true);
        }
    };

    window._skmPrintNhReport = function () {
        const range = getPresetRange(activeReportPreset);
        const { sides, totalInvoices, grandRevUsd, rate } = computeDualDivisionStats(range.from, range.to);
        const html = `
            <div style="text-align:center; font-family:'Kantumruy Pro','Battambang',sans-serif;">
                <h2 style="margin:0 0 4px;">${esc(window.shopName || 'SKM POS')}</h2>
                <div style="font-weight:bold; font-size:14px;">របាយការណ៍បំបែកបញ្ជី៖ មីហឹរ ↔ ស៊ុបចិន Hot Pot</div>
                <div style="font-size:12px; margin-bottom:8px;">កាលបរិច្ឆេទ៖ ${esc(range.label)}</div>
                <div style="border-bottom:1px dashed #000; margin:6px 0;"></div>
                <table style="width:100%; font-size:13px; border-collapse:collapse;">
                    <tr><td style="text-align:left; padding:4px 0;">🍜 ផ្នែកមីហឹរ (${sides.noodle.qty} មុខ):</td><td style="text-align:right; font-weight:bold;">${fUsd(sides.noodle.revUsd)}</td></tr>
                    <tr><td style="text-align:left; padding:4px 0;">🍲 ផ្នែកស៊ុបចិន Hot Pot (${sides.hotpot.qty} មុខ):</td><td style="text-align:right; font-weight:bold;">${fUsd(sides.hotpot.revUsd)}</td></tr>
                    ${sides.other.revUsd > 0 ? `<tr><td style="text-align:left; padding:4px 0;">🥤 ភេសជ្ជៈ/ផ្សេងៗ:</td><td style="text-align:right; font-weight:bold;">${fUsd(sides.other.revUsd)}</td></tr>` : ''}
                    <tr><td colspan="2"><div style="border-bottom:1px dashed #000; margin:4px 0;"></div></td></tr>
                    <tr><td style="text-align:left; padding:4px 0; font-weight:900; font-size:15px;">សរុបរួម (${totalInvoices} បុង):</td><td style="text-align:right; font-weight:900; font-size:15px;">${fUsd(grandRevUsd)}</td></tr>
                    <tr><td></td><td style="text-align:right; font-size:12px;">${Math.round(grandRevUsd * rate).toLocaleString()} ៛</td></tr>
                </table>
            </div>`;
        if (typeof window.executePrint === 'function') window.executePrint(html, 'Noodle vs HotPot Report', { skipPngRaster: true });
    };

    window._skmExportNhCsv = function () {
        const range = getPresetRange(activeReportPreset);
        const { sides, rate } = computeDualDivisionStats(range.from, range.to);
        const rows = [
            ['Division', 'Invoices', 'ItemsQty', 'RevenueUSD', 'RevenueKHR', 'EstCostUSD', 'EstProfitUSD'],
            ...[sides.noodle, sides.hotpot, sides.other].map(s => [
                s.title, s.invSet.size, s.qty, s.revUsd.toFixed(2), Math.round(s.revUsd * rate), s.costUsd.toFixed(2), (s.revUsd - s.costUsd).toFixed(2)
            ])
        ];
        const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
        a.download = `Noodle_HotPot_Report_${getBranch()}_${range.from}_to_${range.to}.csv`;
        a.click();
    };

    function boot() {
        syncBarsAndButtons();
        hookPosRendering();
        setTimeout(() => { syncBarsAndButtons(); hookPosRendering(); }, 800);
        setTimeout(() => { syncBarsAndButtons(); hookPosRendering(); }, 2200);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
