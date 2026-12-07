/**
 * ============================================================================
 * SKM INTEGRATE POS — UI UPGRADE SUITE (v12.54)
 * File: skm_ui_upgrade.js (Root Folder — 100% Decoupled, 0 Cloud Egress)
 *
 * Included Upgrades:
 *   [1] ✨ SaaS Clean Light Theme Mode (Modern bright white/slate SaaS UI)
 *       - 1-click toggle inside Settings -> Appearance alongside Dark & Light
 *       - Saved locally per device (never overwrites other devices unless synced)
 *   [2] 🔢 Quick Staff PIN Keypad Login on #authScreen
 *       - Clean 2-tab pill switcher: Password Login <-> Quick 4-Digit PIN Pad
 *       - Reads real staff profiles from window.userAccounts / localStorage
 *       - Tactile 3x4 numeric keypad + keyboard support, delegates to window.handleLogin()
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_UI_UPGRADE_READY__) return;
    window.__SKM_UI_UPGRADE_READY__ = true;

    const getBranch = () => (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    const getSaasKey = () => `ks2_${getBranch()}_saas_clean_light_v1`;

    // =========================================================================
    // PART 1: ✨ SAAS CLEAN LIGHT THEME
    // =========================================================================
    function injectUpgradeStyles() {
        if (document.getElementById('skmUiUpgradeStyles')) return;
        const st = document.createElement('style');
        st.id = 'skmUiUpgradeStyles';
        st.textContent = `
            /* ---------- 1. SAAS CLEAN LIGHT THEME ---------- */
            :root.skm-saas-clean-light {
                --bg-dark: #F6F8FB !important;
                --bg-card: #FFFFFF !important;
                --bg-input: #F1F5F9 !important;
                --bg-alt: #F8FAFC !important;
                --border: #E2E8F0 !important;
                --text-main: #0F172A !important;
                --text-muted: #64748B !important;
                --primary: #2563EB !important;
                --primary-hover: #1D4ED8 !important;
                --success: #10B981 !important;
                --warning: #F59E0B !important;
                --danger: #EF4444 !important;
            }
            :root.skm-saas-clean-light body {
                background: #F6F8FB !important;
                color: #0F172A !important;
            }
            :root.skm-saas-clean-light .sidebar {
                background: #FFFFFF !important;
                border-right: 1px solid #E2E8F0 !important;
                box-shadow: 2px 0 14px rgba(15, 23, 42, 0.03) !important;
            }
            :root.skm-saas-clean-light .sidebar .nav-item {
                color: #475569 !important;
                border-radius: 12px !important;
                margin: 3px 10px !important;
                font-weight: 600 !important;
                transition: all 0.18s ease !important;
            }
            :root.skm-saas-clean-light .sidebar .nav-item:hover {
                background: #F1F5F9 !important;
                color: #0F172A !important;
            }
            :root.skm-saas-clean-light .sidebar .nav-item.active {
                background: #2563EB !important;
                color: #FFFFFF !important;
                box-shadow: 0 6px 16px -4px rgba(37, 99, 235, 0.45) !important;
            }
            :root.skm-saas-clean-light #topHeaderBar {
                background: #FFFFFF !important;
                color: #0F172A !important;
                border-bottom: 1px solid #E2E8F0 !important;
                box-shadow: 0 2px 10px rgba(15, 23, 42, 0.03) !important;
            }
            :root.skm-saas-clean-light #topHeaderBar h2,
            :root.skm-saas-clean-light #topHeaderBar .sidebar-toggle-btn {
                color: #0F172A !important;
            }
            :root.skm-saas-clean-light #topHeaderBar #currentUserDisplay,
            :root.skm-saas-clean-light #topHeaderBar #globalLangSelect,
            :root.skm-saas-clean-light #topHeaderBar #globalSyncBadge {
                background: #F1F5F9 !important;
                color: #0F172A !important;
                border-color: #CBD5E1 !important;
            }
            :root.skm-saas-clean-light #topHeaderBar button[onclick*="manualCloudSync"] {
                background: #EFF6FF !important;
                color: #2563EB !important;
                border-color: #BFDBFE !important;
            }
            :root.skm-saas-clean-light .stat-card,
            :root.skm-saas-clean-light .pos-cart,
            :root.skm-saas-clean-light .product-card,
            :root.skm-saas-clean-light .pos-product-card,
            :root.skm-saas-clean-light .toolbar,
            :root.skm-saas-clean-light .table-responsive {
                background: #FFFFFF !important;
                border: 1px solid #E2E8F0 !important;
                border-radius: 16px !important;
                box-shadow: 0 2px 8px rgba(15, 23, 42, 0.035) !important;
            }
            :root.skm-saas-clean-light .pos-product-card:hover,
            :root.skm-saas-clean-light .product-card:hover {
                border-color: #93C5FD !important;
                box-shadow: 0 10px 24px -8px rgba(37, 99, 235, 0.16) !important;
                transform: translateY(-2px);
            }
            :root.skm-saas-clean-light #posCategoryTabs button {
                border-radius: 999px !important;
                border: 1px solid #E2E8F0 !important;
                background: #FFFFFF !important;
                color: #475569 !important;
                font-weight: 600 !important;
            }
            :root.skm-saas-clean-light #posCategoryTabs button.active {
                background: #2563EB !important;
                color: #FFFFFF !important;
                border-color: #2563EB !important;
            }
            :root.skm-saas-clean-light .form-control {
                background: #F8FAFC !important;
                border: 1px solid #CBD5E1 !important;
                color: #0F172A !important;
                border-radius: 10px !important;
            }
            :root.skm-saas-clean-light .form-control:focus {
                background: #FFFFFF !important;
                border-color: #2563EB !important;
                box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12) !important;
            }
            :root.skm-saas-clean-light table thead th {
                background: #F8FAFC !important;
                color: #475569 !important;
                border-bottom: 1px solid #E2E8F0 !important;
            }

            /* ---------- 2. QUICK STAFF PIN LOGIN UI ---------- */
            .skm-auth-mode-tabs {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 6px;
                padding: 4px;
                background: rgba(15, 23, 42, 0.45);
                border: 1px solid rgba(255, 255, 255, 0.18);
                border-radius: 14px;
                margin-bottom: 18px;
            }
            .skm-auth-tab-btn {
                border: none;
                border-radius: 10px;
                padding: 8px 10px;
                font-size: 12.5px;
                font-weight: 700;
                cursor: pointer;
                background: transparent;
                color: rgba(255, 255, 255, 0.78);
                transition: all 0.2s ease;
            }
            .skm-auth-tab-btn.active {
                background: #FFFFFF;
                color: #0F172A;
                box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
            }
            .skm-pin-staff-grid {
                display: flex;
                gap: 8px;
                overflow-x: auto;
                padding-bottom: 6px;
                margin-bottom: 12px;
                scrollbar-width: none;
            }
            .skm-pin-staff-grid::-webkit-scrollbar { display: none; }
            .skm-pin-staff-chip {
                flex: 0 0 auto;
                min-width: 82px;
                padding: 8px 10px;
                border-radius: 13px;
                background: rgba(15, 23, 42, 0.45);
                border: 1px solid rgba(255, 255, 255, 0.18);
                color: #fff;
                cursor: pointer;
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 4px;
                transition: all 0.2s ease;
            }
            .skm-pin-staff-chip.active {
                background: rgba(37, 99, 235, 0.35);
                border-color: #60A5FA;
                box-shadow: 0 0 14px rgba(59, 130, 246, 0.45);
            }
            .skm-pin-avatar {
                width: 34px; height: 34px; border-radius: 50%;
                display: flex; align-items: center; justify-content: center;
                font-weight: 800; font-size: 12px; color: #fff;
                background: linear-gradient(135deg, #3B82F6, #6366F1);
            }
            .skm-pin-dots {
                display: flex; justify-content: center; gap: 14px; margin: 10px 0 6px;
            }
            .skm-pin-dot {
                width: 13px; height: 13px; border-radius: 50%;
                background: rgba(255, 255, 255, 0.18);
                border: 1.5px solid rgba(255, 255, 255, 0.4);
                transition: all 0.18s ease;
            }
            .skm-pin-dot.filled {
                background: #38BDF8; border-color: #fff;
                transform: scale(1.2); box-shadow: 0 0 12px #38BDF8;
            }
            .skm-pin-dots.err .skm-pin-dot {
                background: #EF4444; border-color: #FCA5A5; box-shadow: 0 0 12px #EF4444;
            }
            .skm-pin-dots.ok .skm-pin-dot {
                background: #10B981; border-color: #A7F3D0; box-shadow: 0 0 12px #10B981;
            }
            @keyframes skmPinShake {
                15%, 85% { transform: translateX(-5px); }
                35%, 65% { transform: translateX(6px); }
            }
            .skm-pin-dots.shake { animation: skmPinShake 0.38s ease; }
            .skm-pin-keypad {
                display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 10px;
            }
            .skm-pin-key {
                height: 44px; border-radius: 11px;
                border: 1px solid rgba(255, 255, 255, 0.22);
                background: rgba(15, 23, 42, 0.45);
                color: #fff; font-size: 17px; font-weight: 700;
                cursor: pointer; transition: all 0.14s ease;
            }
            .skm-pin-key:hover { background: rgba(255, 255, 255, 0.2); }
            .skm-pin-key:active { transform: scale(0.94); background: rgba(56, 189, 248, 0.35); }
            .skm-pin-key.ok-btn {
                background: linear-gradient(135deg, #2563EB, #06B6D4);
                border-color: rgba(255, 255, 255, 0.35);
                font-size: 13px;
            }
        `;
        document.head.appendChild(st);
    }

    function applySaasCleanLight(enabled, save = true) {
        injectUpgradeStyles();
        const root = document.documentElement;
        if (enabled) {
            root.classList.add('light-theme', 'skm-saas-clean-light');
            if (typeof window.setThemeMode === 'function' && !window.__skmInSaasApply) {
                window.__skmInSaasApply = true;
                try { window.setThemeMode('light'); } catch (_) {}
                window.__skmInSaasApply = false;
                root.classList.add('light-theme', 'skm-saas-clean-light');
            }
        } else {
            root.classList.remove('skm-saas-clean-light');
        }
        if (save) {
            try { localStorage.setItem(getSaasKey(), enabled ? '1' : '0'); } catch (_) {}
        }
        updateThemeButtonsUI();
        if (typeof window.skmSyncAdaptiveContrast === 'function') {
            setTimeout(window.skmSyncAdaptiveContrast, 120);
        }
    }

    window.setSkmSaasCleanTheme = function () {
        applySaasCleanLight(true, true);
        if (typeof window.showToast === 'function') window.showToast('✨ បានប្តូរទៅ Theme ភ្លឺ SaaS Clean Light!');
    };

    function updateThemeButtonsUI() {
        const isSaas = document.documentElement.classList.contains('skm-saas-clean-light');
        const btnSaas = document.getElementById('themeModeSaasBtn');
        const btnLight = document.getElementById('themeModeLightBtn');
        const btnDark = document.getElementById('themeModeDarkBtn');
        if (btnSaas) btnSaas.classList.toggle('active', isSaas);
        if (isSaas) {
            if (btnLight) btnLight.classList.remove('active');
            if (btnDark) btnDark.classList.remove('active');
        }
    }

    function mountSaasThemeButton() {
        const btnLight = document.getElementById('themeModeLightBtn');
        if (!btnLight || document.getElementById('themeModeSaasBtn')) return;
        const wrap = btnLight.parentElement;
        if (!wrap) return;
        wrap.style.flexWrap = 'wrap';

        const btn = document.createElement('button');
        btn.id = 'themeModeSaasBtn';
        btn.type = 'button';
        btn.className = 'btn btn-outline';
        btn.style.cssText = 'flex: 1; min-width: 150px; justify-content: center; padding: 12px; border-color: #2563EB; color: #2563EB;';
        btn.innerHTML = '✨ ភ្លឺ SaaS (Clean)';
        btn.onclick = () => window.setSkmSaasCleanTheme();
        wrap.appendChild(btn);

        // Hook window.setThemeMode so switching back to Dark/Light removes SaaS class cleanly
        if (typeof window.setThemeMode === 'function' && !window.setThemeMode.__skmSaasHooked) {
            const orig = window.setThemeMode;
            window.setThemeMode = function (mode) {
                if (!window.__skmInSaasApply) {
                    applySaasCleanLight(false, true);
                }
                const res = orig.apply(this, arguments);
                updateThemeButtonsUI();
                return res;
            };
            window.setThemeMode.__skmSaasHooked = true;
        }
        updateThemeButtonsUI();
    }

    // =========================================================================
    // PART 2: 🔢 QUICK STAFF PIN KEYPAD LOGIN (NON-INVASIVE ON #authScreen)
    // =========================================================================
    let pinModeActive = false;
    let selectedStaffIdx = 0;
    let enteredPin = '';

    function getStaffAccounts() {
        if (Array.isArray(window.userAccounts) && window.userAccounts.length > 0) {
            return window.userAccounts;
        }
        try {
            const raw = localStorage.getItem(`ks2_${getBranch()}_auth_users_pro`);
            const parsed = raw ? JSON.parse(raw) : [];
            if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (_) {}
        return [];
    }

    function getRoleBadge(role) {
        const r = String(role || '').toLowerCase();
        if (r === 'admin') return '👑 Admin';
        if (r === 'manager') return '💼 Manager';
        if (r === 'warehouse') return '📦 Warehouse';
        return '🛒 Sales';
    }

    function getInitials(name) {
        const parts = String(name || 'U').trim().split(/\s+/);
        if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
        return String(name || 'U').slice(0, 2).toUpperCase();
    }

    function renderPinStaffChips() {
        const grid = document.getElementById('skmPinStaffGrid');
        const msg = document.getElementById('skmPinStatusMsg');
        if (!grid) return;
        const list = getStaffAccounts();
        if (list.length === 0) {
            grid.innerHTML = '<div style="font-size:12px;color:rgba(255,255,255,0.75);text-align:center;width:100%;padding:8px;">សូមចូលតាម Username ជាមុន ដើម្បីទាញបញ្ជីបុគ្គលិក</div>';
            return;
        }
        if (selectedStaffIdx >= list.length) selectedStaffIdx = 0;
        const colors = [
            'linear-gradient(135deg,#3B82F6,#6366F1)',
            'linear-gradient(135deg,#10B981,#06B6D4)',
            'linear-gradient(135deg,#F59E0B,#F97316)',
            'linear-gradient(135deg,#EC4899,#8B5CF6)'
        ];
        grid.innerHTML = list.map((u, idx) => `
            <button type="button" class="skm-pin-staff-chip ${idx === selectedStaffIdx ? 'active' : ''}" data-sidx="${idx}">
                <div class="skm-pin-avatar" style="background:${colors[idx % colors.length]};">${getInitials(u.fullName || u.username)}</div>
                <div style="font-size:11.5px;font-weight:700;max-width:74px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${u.fullName || u.username}</div>
                <div style="font-size:10px;opacity:0.8;">${getRoleBadge(u.role)}</div>
            </button>
        `).join('');

        grid.querySelectorAll('.skm-pin-staff-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                selectedStaffIdx = parseInt(btn.dataset.sidx, 10) || 0;
                enteredPin = '';
                updatePinDots();
                renderPinStaffChips();
                if (msg) { msg.style.color = 'rgba(255,255,255,0.78)'; msg.textContent = 'បញ្ចូលលេខ PIN ៤ ខ្ទង់របស់អ្នក'; }
            });
        });
    }

    function updatePinDots(stateCls = '') {
        const wrap = document.getElementById('skmPinDotsWrap');
        if (!wrap) return;
        wrap.className = 'skm-pin-dots' + (stateCls ? ' ' + stateCls : '');
        const dots = wrap.querySelectorAll('.skm-pin-dot');
        dots.forEach((d, i) => d.classList.toggle('filled', i < enteredPin.length));
    }

    function verifyQuickPin() {
        const list = getStaffAccounts();
        const user = list[selectedStaffIdx];
        const msg = document.getElementById('skmPinStatusMsg');
        if (!user) return;

        const expectedPin = String(user.pin || '').trim();
        if (!expectedPin) {
            updatePinDots('err shake');
            if (msg) { msg.style.color = '#FDE047'; msg.textContent = 'គណនីនេះមិនទាន់កំណត់លេខ PIN ទេ — សូមប្រើ Username'; }
            setTimeout(() => { enteredPin = ''; updatePinDots(); }, 600);
            return;
        }

        if (enteredPin === expectedPin) {
            updatePinDots('ok');
            if (msg) { msg.style.color = '#6EE7B7'; msg.textContent = '✅ ត្រឹមត្រូវ! កំពុងចូលប្រព័ន្ធ...'; }
            const uInp = document.getElementById('loginUsername');
            const pInp = document.getElementById('loginPassword');
            if (uInp && pInp && user.username && user.password !== undefined) {
                uInp.value = user.username;
                pInp.value = user.password;
                setTimeout(() => {
                    enteredPin = '';
                    updatePinDots();
                    if (typeof window.handleLogin === 'function') window.handleLogin();
                }, 180);
            } else {
                if (msg) { msg.style.color = '#FCA5A5'; msg.textContent = 'សូមបញ្ចូល Password នៅផ្ទាំងវាយកូដ'; }
            }
        } else {
            updatePinDots('err shake');
            if (msg) { msg.style.color = '#FCA5A5'; msg.textContent = '❌ លេខ PIN មិនត្រឹមត្រូវទេ!'; }
            setTimeout(() => { enteredPin = ''; updatePinDots(); }, 500);
        }
    }

    function pressQuickPinKey(k) {
        if (!pinModeActive) return;
        const msg = document.getElementById('skmPinStatusMsg');
        if (k === 'del') {
            enteredPin = enteredPin.slice(0, -1);
            updatePinDots();
            return;
        }
        if (k === 'ok') {
            if (enteredPin.length > 0) verifyQuickPin();
            return;
        }
        if (enteredPin.length >= 4) return;
        enteredPin += k;
        updatePinDots();
        if (msg) { msg.style.color = 'rgba(255,255,255,0.78)'; msg.textContent = 'បញ្ចូលលេខ PIN ៤ ខ្ទង់របស់អ្នក'; }
        if (enteredPin.length === 4) {
            setTimeout(verifyQuickPin, 140);
        }
    }

    function setAuthMode(mode) {
        pinModeActive = (mode === 'pin');
        const loginForm = document.getElementById('loginForm');
        const pinPanel = document.getElementById('skmQuickPinPanel');
        const btnPass = document.getElementById('skmAuthTabPass');
        const btnPin = document.getElementById('skmAuthTabPin');
        if (!loginForm || !pinPanel) return;

        loginForm.style.display = pinModeActive ? 'none' : 'block';
        pinPanel.style.display = pinModeActive ? 'block' : 'none';
        if (btnPass) btnPass.classList.toggle('active', !pinModeActive);
        if (btnPin) btnPin.classList.toggle('active', pinModeActive);

        if (pinModeActive) {
            enteredPin = '';
            renderPinStaffChips();
            updatePinDots();
        }
    }

    function mountQuickPinLogin() {
        const loginForm = document.getElementById('loginForm');
        if (!loginForm || document.getElementById('skmAuthModeTabs')) return;
        const card = loginForm.parentElement;
        if (!card) return;

        // 1. Insert 2-tab pill switcher above #loginForm
        const tabs = document.createElement('div');
        tabs.id = 'skmAuthModeTabs';
        tabs.className = 'skm-auth-mode-tabs';
        tabs.innerHTML = `
            <button type="button" id="skmAuthTabPass" class="skm-auth-tab-btn active">🔑 វាយកូដ</button>
            <button type="button" id="skmAuthTabPin" class="skm-auth-tab-btn">🔢 ចុច PIN រហ័ស</button>
        `;
        card.insertBefore(tabs, loginForm);

        // 2. Insert Quick PIN Panel right after #loginForm
        const pinPanel = document.createElement('div');
        pinPanel.id = 'skmQuickPinPanel';
        pinPanel.style.display = 'none';
        pinPanel.innerHTML = `
            <div style="font-size:12px; color:rgba(255,255,255,0.85); font-weight:700; margin-bottom:6px; text-align:center;">ជ្រើសរើសបុគ្គលិក &amp; ចុចលេខ PIN</div>
            <div id="skmPinStaffGrid" class="skm-pin-staff-grid"></div>
            <div id="skmPinDotsWrap" class="skm-pin-dots">
                <span class="skm-pin-dot"></span><span class="skm-pin-dot"></span>
                <span class="skm-pin-dot"></span><span class="skm-pin-dot"></span>
            </div>
            <div id="skmPinStatusMsg" style="text-align:center; font-size:11.5px; color:rgba(255,255,255,0.78); min-height:17px;">បញ្ចូលលេខ PIN ៤ ខ្ទង់របស់អ្នក</div>
            <div class="skm-pin-keypad" id="skmPinKeypad">
                <button type="button" class="skm-pin-key" data-k="1">1</button>
                <button type="button" class="skm-pin-key" data-k="2">2</button>
                <button type="button" class="skm-pin-key" data-k="3">3</button>
                <button type="button" class="skm-pin-key" data-k="4">4</button>
                <button type="button" class="skm-pin-key" data-k="5">5</button>
                <button type="button" class="skm-pin-key" data-k="6">6</button>
                <button type="button" class="skm-pin-key" data-k="7">7</button>
                <button type="button" class="skm-pin-key" data-k="8">8</button>
                <button type="button" class="skm-pin-key" data-k="9">9</button>
                <button type="button" class="skm-pin-key" data-k="del">⌫</button>
                <button type="button" class="skm-pin-key" data-k="0">0</button>
                <button type="button" class="skm-pin-key ok-btn" data-k="ok">OK</button>
            </div>
        `;
        loginForm.insertAdjacentElement('afterend', pinPanel);

        document.getElementById('skmAuthTabPass').addEventListener('click', () => setAuthMode('pass'));
        document.getElementById('skmAuthTabPin').addEventListener('click', () => setAuthMode('pin'));
        document.getElementById('skmPinKeypad').addEventListener('click', (e) => {
            const btn = e.target.closest('.skm-pin-key');
            if (btn) pressQuickPinKey(btn.dataset.k);
        });

        // Physical keyboard support when authScreen is open and PIN tab is active
        window.addEventListener('keydown', (e) => {
            if (!pinModeActive) return;
            const auth = document.getElementById('authScreen');
            if (!auth || getComputedStyle(auth).display === 'none') return;
            if (e.key >= '0' && e.key <= '9') { e.preventDefault(); pressQuickPinKey(e.key); }
            else if (e.key === 'Backspace') { e.preventDefault(); pressQuickPinKey('del'); }
            else if (e.key === 'Enter') { e.preventDefault(); pressQuickPinKey('ok'); }
        });
    }

    function init() {
        injectUpgradeStyles();
        mountSaasThemeButton();
        mountQuickPinLogin();
        try {
            if (localStorage.getItem(getSaasKey()) === '1') {
                applySaasCleanLight(true, false);
            }
        } catch (_) {}
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init, 120));
    else setTimeout(init, 120);
})();
