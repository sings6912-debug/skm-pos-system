/**
 * ============================================================================
 * SKM INTEGRATE POS — ULTIMATE SUITE v12.60 (Decoupled Zero-Egress Module)
 * Features:
 *  1. Checkout Studio Pro (Cash / ABA-KHQR / Split Payment, Quick Cash $ & ៛,
 *     Mixed Change Helper, Smart KHR Rounding 100៛/500៛, Coupon Apply)
 *  2. Smart Mistake Guard (Barcode-in-Qty & KHR-in-USD guard) + Web Audio Beep/Buzz
 *  3. Auto-Promo & Smart Upsell Engine (feeds display.html Upsell Motivation Bar)
 *  4. POS Speed Bar (Pinned Top-8 Best Sellers, Keyboard Shortcut Bar, Ctrl+K Search,
 *     Offline Queue Pill, Live Shift Status Pill on Sidebar)
 *  5. Dashboard Analytics Pro (Avg Order Value, Items Sold, X/Y/Z Reports with
 *     Cash/Bank/Split breakdown, SVG Sales Trend Line + Category Donut Charts,
 *     Owner Executive Mobile Pulse)
 *  6. Inventory Quick Stock Drawer (-1 / +1 / +10 / +25 / +50 -> Cloud Sync)
 *  7. Customer Intelligence Drawer (Filter VIP/Debt/New, Stats, Order History,
 *     1-Click Repeat Last Order into POS Cart)
 *  8. Receipt Studio Controls (Classic / Compact / Detailed Templates + 2-Copy Print)
 *     + Partial Return / Exchange per Item (PIN-Gated, Auto-Restock, Telegram Alert)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_ULTIMATE_SUITE_V1260__) return;
    window.__SKM_ULTIMATE_SUITE_V1260__ = true;

    const getBranch = () => (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    const getSys = () => window.sysSettings || {};
    const getPF = () => (getSys().proFeatures && typeof getSys().proFeatures === 'object') ? getSys().proFeatures : {};
    const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const fM = (n) => (typeof window.fMoney === 'function' ? window.fMoney(n) : ('$' + (parseFloat(n) || 0).toFixed(2)));
    const toast = (msg, isErr = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, Boolean(isErr));
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, isErr ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };

    // =========================================================================
    // 0. STYLES (Clean, Responsive PC / iPad / Xiaomi 14T Pro Mobile)
    // =========================================================================
    if (!document.getElementById('skm-ult-style')) {
        const st = document.createElement('style');
        st.id = 'skm-ult-style';
        st.textContent = `
            .skm-ult-tabs { display:flex; gap:6px; margin-bottom:12px; background:rgba(148,163,184,0.14); padding:4px; border-radius:12px; }
            .skm-ult-tab { flex:1; padding:8px 6px; border:none; border-radius:9px; background:transparent; color:inherit; font-weight:800; font-size:12.5px; cursor:pointer; transition:all 0.16s; }
            .skm-ult-tab.active { background:linear-gradient(135deg,#10b981,#059669); color:#fff !important; box-shadow:0 3px 10px rgba(16,185,129,0.3); }
            .skm-ult-chips { display:flex; flex-wrap:wrap; gap:5px; justify-content:center; margin-bottom:12px; }
            .skm-ult-chip { padding:5px 9px; border-radius:8px; border:1px solid var(--border,#cbd5e1); background:var(--bg-alt,rgba(148,163,184,0.12)); color:inherit; font-size:11.5px; font-weight:800; cursor:pointer; transition:all 0.15s; }
            .skm-ult-chip:hover { border-color:#10b981; color:#10b981; transform:translateY(-1px); }
            .skm-ult-chip.exact { background:rgba(16,185,129,0.16); border-color:#10b981; color:#10b981; }
            .skm-ult-drawer-bg { position:fixed; inset:0; background:rgba(2,6,23,0.62); z-index:100150; display:none; justify-content:flex-end; align-items:stretch; }
            .skm-ult-drawer-bg.open { display:flex; }
            .skm-ult-drawer { width:100%; max-width:440px; background:var(--bg-card,#1e293b); color:var(--text-main,#f8fafc); border-left:1px solid var(--border,#334155); display:flex; flex-direction:column; box-shadow:-12px 0 36px rgba(0,0,0,0.4); animation:skmSlideLeft 0.22s ease; }
            @keyframes skmSlideLeft { from { transform:translateX(100%); } to { transform:translateX(0); } }
            @media (max-width: 720px) {
                .skm-ult-drawer-bg { align-items:flex-end; justify-content:center; }
                .skm-ult-drawer { max-width:100%; max-height:86dvh; border-left:none; border-top:1px solid var(--border,#334155); border-radius:22px 22px 0 0; animation:skmSlideUp 0.22s ease; }
                @keyframes skmSlideUp { from { transform:translateY(100%); } to { transform:translateY(0); } }
            }
            .skm-drawer-head { padding:15px 18px; border-bottom:1px solid var(--border,#334155); display:flex; align-items:center; justify-content:space-between; gap:10px; }
            .skm-drawer-body { flex:1; overflow-y:auto; padding:16px 18px; display:flex; flex-direction:column; gap:12px; }
            .skm-qstock-grid { display:grid; grid-template-columns:repeat(5,1fr); gap:6px; }
            .skm-qstock-btn { padding:10px 4px; border-radius:10px; border:1px solid var(--border,#334155); background:rgba(16,185,129,0.12); color:#10b981; font-weight:900; font-size:13px; cursor:pointer; }
            .skm-qstock-btn.neg { background:rgba(239,68,68,0.12); color:#ef4444; }
            .skm-pinned-bar { display:flex; align-items:center; gap:6px; overflow-x:auto; padding:4px 2px 8px; margin-bottom:6px; scrollbar-width:none; flex-shrink:0; }
            .skm-pinned-bar::-webkit-scrollbar { display:none; }
            .skm-pin-chip { display:inline-flex; align-items:center; gap:5px; padding:5px 11px; border-radius:999px; border:1px solid rgba(245,158,11,0.45); background:rgba(245,158,11,0.1); color:var(--text-main); font-size:12px; font-weight:800; cursor:pointer; white-space:nowrap; flex-shrink:0; transition:all 0.15s; }
            .skm-pin-chip:hover { background:rgba(245,158,11,0.22); transform:translateY(-1px); }
            .skm-shortcut-bar { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; padding:5px 10px; border-radius:9px; background:rgba(148,163,184,0.1); border:1px solid var(--border); font-size:11px; font-weight:700; color:var(--text-muted); margin-top:6px; flex-shrink:0; }
            @media (max-width: 768px) { .skm-shortcut-bar { display:none; } }
            .skm-kbd { display:inline-block; padding:1px 5px; border-radius:4px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-main); font-family:monospace; font-size:10.5px; font-weight:800; }
            .skm-charts-grid { display:grid; grid-template-columns:1.35fr 1fr; gap:16px; margin:0 0 22px; }
            @media (max-width: 860px) { .skm-charts-grid { grid-template-columns:1fr; } }
            .skm-chart-card { background:var(--bg-card); border:1px solid var(--border); border-radius:14px; padding:16px; display:flex; flex-direction:column; gap:10px; }
            .skm-pulse-card { background:linear-gradient(135deg,rgba(16,185,129,0.12),rgba(56,189,248,0.10)); border:1px solid rgba(16,185,129,0.35); border-radius:14px; padding:14px 16px; margin-bottom:18px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; }
            .skm-cust-filters { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px; }
            .skm-cf-pill { padding:5px 12px; border-radius:999px; border:1px solid var(--border); background:var(--bg-card); color:var(--text-muted); font-size:12px; font-weight:800; cursor:pointer; }
            .skm-cf-pill.active { background:var(--primary,#10b981); color:#fff; border-color:transparent; }
            .skm-cmd-bg { position:fixed; inset:0; background:rgba(2,6,23,0.72); z-index:100300; display:none; justify-content:center; align-items:flex-start; padding-top:10vh; padding-left:14px; padding-right:14px; }
            .skm-cmd-box { width:100%; max-width:560px; background:var(--bg-card); color:var(--text-main); border:1px solid var(--primary); border-radius:18px; overflow:hidden; box-shadow:0 24px 60px rgba(0,0,0,0.5); }
            .skm-cmd-res { max-height:52vh; overflow-y:auto; padding:8px; display:flex; flex-direction:column; gap:4px; }
            .skm-cmd-item { display:flex; justify-content:space-between; align-items:center; gap:10px; padding:9px 12px; border-radius:10px; cursor:pointer; font-size:13px; }
            .skm-cmd-item:hover { background:rgba(16,185,129,0.14); }
        `;
        document.head.appendChild(st);
    }

    // =========================================================================
    // 1. WEB AUDIO FEEDBACK (Beep on Scan / Buzz on Error — 0 KB File)
    // =========================================================================
    window.skmPlayAudioCue = function (kind = 'beep') {
        if (getSys().enableSound === false) return;
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            const ctx = new AC();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            if (kind === 'error') {
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(190, ctx.currentTime);
                gain.gain.setValueAtTime(0.08, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
                osc.connect(gain); gain.connect(ctx.destination);
                osc.start(); osc.stop(ctx.currentTime + 0.19);
            } else if (kind === 'success') {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(660, ctx.currentTime);
                osc.frequency.setValueAtTime(880, ctx.currentTime + 0.08);
                gain.gain.setValueAtTime(0.07, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
                osc.connect(gain); gain.connect(ctx.destination);
                osc.start(); osc.stop(ctx.currentTime + 0.25);
            } else {
                osc.type = 'sine';
                osc.frequency.setValueAtTime(1050, ctx.currentTime);
                gain.gain.setValueAtTime(0.05, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.07);
                osc.connect(gain); gain.connect(ctx.destination);
                osc.start(); osc.stop(ctx.currentTime + 0.08);
            }
        } catch (_) {}
    };

    // =========================================================================
    // 2. SMART KHR ROUNDING, CUSTOMER LOOKUP & UPSELL PROMO EVALUATOR
    // =========================================================================
    window.skmRoundKhr = function (rawKhr) {
        const step = parseInt(getSys().smartKhrRounding || '0', 10) || 0;
        if (!step || step <= 0) return Math.round(rawKhr || 0);
        return Math.round((Number(rawKhr) || 0) / step) * step;
    };

    window.skmGetCurrentCartCustomerMeta = function () {
        const nameInp = (document.getElementById('posCustomerName')?.value || '').trim();
        const phoneInp = (document.getElementById('posCustomerPhone')?.value || '').trim();
        const custs = Array.isArray(window.customers) ? window.customers : [];
        let found = null;
        if (phoneInp) found = custs.find(c => c && String(c.phone || '').trim() === phoneInp);
        if (!found && nameInp) found = custs.find(c => c && String(c.name || '').trim().toLowerCase() === nameInp.toLowerCase());
        const invs = Array.isArray(window.invoices) ? window.invoices : [];
        let spent = 0;
        if (nameInp || phoneInp) {
            invs.forEach(i => {
                if (!i) return;
                const matchN = nameInp && String(i.customerName || i.customer || '').trim().toLowerCase() === nameInp.toLowerCase();
                const matchP = phoneInp && String(i.customerPhone || i.phone || '').trim() === phoneInp;
                if ((matchN || matchP) && String(i.status || '').toLowerCase() === 'paid') {
                    spent += parseFloat(i.totalAmount || i.total || 0) || 0;
                }
            });
        }
        const ptsPerUsd = parseInt(getSys().appMenuPointsPerUsd || '10', 10) || 10;
        const points = (found && found.points !== undefined) ? Number(found.points) : Math.floor(spent * ptsPerUsd);
        const isVip = Boolean((found && found.isVip) || spent >= 100);
        return {
            name: nameInp || (found && found.name) || 'អតិថិជនទូទៅ',
            phone: phoneInp || (found && found.phone) || '',
            points,
            spent,
            isVip
        };
    };

    window.skmComputeSmartUpsell = function (subtotalUsd) {
        const pf = getPF();
        const sys = getSys();
        if (!pf.smartUpsellDisplay) return null;
        const target = parseFloat(sys.autoPromoMinSpend || '20') || 20;
        const pct = parseFloat(sys.autoPromoDiscountPct || '10') || 10;
        if (target <= 0 || subtotalUsd <= 0) return null;
        const ratio = Math.min(100, Math.round((subtotalUsd / target) * 100));
        if (subtotalUsd >= target) {
            return {
                reached: true,
                pct: 100,
                discountPct: pct,
                text: `🎉 អបអរសាទរ! ទិញគ្រប់ $${target.toFixed(2)} ទទួលបានការបញ្ចុះតម្លៃ ${pct}%!`
            };
        }
        const need = Math.max(0.01, target - subtotalUsd);
        return {
            reached: false,
            pct: ratio,
            discountPct: pct,
            text: `✨ ទិញថែម $${need.toFixed(2)} ទៀត ដើម្បីទទួលបានការបញ្ចុះតម្លៃ ${pct}%!`
        };
    };

    // =========================================================================
    // 3. ANTI-FRAUD LIVE RADAR (Instant Telegram Notification)
    // =========================================================================
    window.skmSendAntiFraudAlert = async function (title, detailLines) {
        const pf = getPF();
        const sys = getSys();
        if (!pf.antiFraudTelegram || !navigator.onLine) return;
        const tok = (sys.orderTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
        const cid = (sys.antiFraudTelegramChatId || sys.orderTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
        if (!tok || !cid) return;
        const user = window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'Unknown';
        const lines = [
            `🚨 <b>SKM Anti-Fraud Radar — ${esc(title)}</b>`,
            `🏪 ហាង៖ <b>${esc(window.shopName || getBranch())}</b>`,
            `👤 បុគ្គលិក៖ ${esc(user)} • 🕒 ${new Date().toLocaleString('km-KH')}`,
            ...detailLines
        ];
        try {
            await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: cid, text: lines.join('\n'), parse_mode: 'HTML' })
            });
        } catch (_) {}
    };

    // =========================================================================
    // 4. CHECKOUT STUDIO PRO (3 Payment Tabs + Quick Cash + Mixed Change + Coupon)
    // =========================================================================
    let activePayTab = 'cash'; // 'cash' | 'bank' | 'split'

    function mountCheckoutStudioUI() {
        const modal = document.getElementById('checkoutModal');
        const glass = modal ? modal.querySelector('.skm-checkout-glass') : null;
        if (!glass || document.getElementById('skmCheckoutStudioWrap')) return;

        const qrBox = document.getElementById('checkoutQrContainer');
        const studio = document.createElement('div');
        studio.id = 'skmCheckoutStudioWrap';
        studio.style.cssText = 'margin-bottom:12px;';
        studio.innerHTML = `
            <!-- 3 Payment Method Tabs -->
            <div class="skm-ult-tabs" id="skmPayModeTabs">
                <button type="button" class="skm-ult-tab active" data-pm="cash" onclick="window.skmSetCheckoutPayTab('cash')">💵 សាច់ប្រាក់</button>
                <button type="button" class="skm-ult-tab" data-pm="bank" onclick="window.skmSetCheckoutPayTab('bank')">📱 ABA / KHQR</button>
                <button type="button" class="skm-ult-tab" data-pm="split" onclick="window.skmSetCheckoutPayTab('split')">🔀 បំបែក (Split)</button>
            </div>

            <!-- Coupon / Promo Code Row -->
            <div id="skmCheckoutCouponRow" style="display:flex; gap:6px; margin-bottom:10px;">
                <input type="text" id="skmCheckoutCouponInput" class="form-control" placeholder="🎟️ កូដបញ្ចុះតម្លៃ (Coupon / Promo)..." style="height:36px; font-size:12.5px; text-transform:uppercase;">
                <button type="button" class="btn btn-outline" style="height:36px; padding:0 12px; font-size:12px; border-color:#10b981; color:#10b981;" onclick="window.skmApplyCheckoutCoupon()">ប្រើកូដ</button>
            </div>

            <!-- Bank Channel Selector (visible for Bank & Split) -->
            <div id="skmBankChannelRow" style="display:none; gap:6px; align-items:center; margin-bottom:10px; background:rgba(6,182,212,0.1); border:1px dashed rgba(6,182,212,0.45); padding:8px 10px; border-radius:10px;">
                <span style="font-size:12px; font-weight:800; white-space:nowrap;">🏦 ធនាគារ៖</span>
                <select id="skmBankChannelSelect" class="form-control" style="height:34px; font-size:12.5px; padding:2px 8px;">
                    <option value="ABA / KHQR">ABA / Bakong KHQR</option>
                    <option value="ACLEDA">ACLEDA Mobile</option>
                    <option value="Wing">Wing Bank</option>
                    <option value="Card">Credit / Debit Card</option>
                </select>
            </div>

            <!-- Split Payment Summary Box -->
            <div id="skmSplitSummaryBox" style="display:none; background:rgba(139,92,246,0.1); border:1px dashed #8b5cf6; padding:9px 12px; border-radius:10px; margin-bottom:10px; font-size:12.5px; text-align:left;">
                <div style="display:flex; justify-content:space-between; font-weight:800;">
                    <span>💵 សាច់ប្រាក់ទទួល៖</span><span id="skmSplitCashLbl" style="color:#10b981;">$0.00</span>
                </div>
                <div style="display:flex; justify-content:space-between; font-weight:900; margin-top:4px; font-size:14px;">
                    <span>📱 នៅសល់ស្កេន KHQR៖</span><span id="skmSplitBankLbl" style="color:#8b5cf6;">$0.00</span>
                </div>
            </div>

            <!-- Quick Cash Chips ($ & ៛) -->
            <div id="skmQuickCashChips" class="skm-ult-chips">
                <button type="button" class="skm-ult-chip exact" onclick="window.skmQuickTender('exact')">✓ គ្រប់ល្មម</button>
                <button type="button" class="skm-ult-chip" onclick="window.skmQuickTender('usd', 1)">+$1</button>
                <button type="button" class="skm-ult-chip" onclick="window.skmQuickTender('usd', 5)">+$5</button>
                <button type="button" class="skm-ult-chip" onclick="window.skmQuickTender('usd', 10)">+$10</button>
                <button type="button" class="skm-ult-chip" onclick="window.skmQuickTender('usd', 20)">+$20</button>
                <button type="button" class="skm-ult-chip" onclick="window.skmQuickTender('usd', 50)">+$50</button>
                <button type="button" class="skm-ult-chip" onclick="window.skmQuickTender('usd', 100)">+$100</button>
                <button type="button" class="skm-ult-chip" onclick="window.skmQuickTender('khr', 10000)">+10k៛</button>
                <button type="button" class="skm-ult-chip" onclick="window.skmQuickTender('khr', 20000)">+20k៛</button>
                <button type="button" class="skm-ult-chip" onclick="window.skmQuickTender('khr', 50000)">+50k៛</button>
                <button type="button" class="skm-ult-chip" onclick="window.skmQuickTender('khr', 100000)">+100k៛</button>
                <button type="button" class="skm-ult-chip" style="color:#ef4444;" onclick="window.skmQuickTender('clear')">↺</button>
            </div>
        `;
        if (qrBox) qrBox.before(studio);

        // Add Mixed Change helper line right below #checkoutChangeDisplay
        const chgEl = document.getElementById('checkoutChangeDisplay');
        if (chgEl && !document.getElementById('skmMixedChangeHint')) {
            const mh = document.createElement('div');
            mh.id = 'skmMixedChangeHint';
            mh.style.cssText = 'font-size:12.5px; font-weight:800; color:#10b981; margin-top:4px;';
            chgEl.after(mh);
        }
    }

    window.skmSetCheckoutPayTab = function (mode) {
        activePayTab = (mode === 'bank' || mode === 'split') ? mode : 'cash';
        document.querySelectorAll('#skmPayModeTabs .skm-ult-tab').forEach(b => {
            b.classList.toggle('active', b.getAttribute('data-pm') === activePayTab);
        });
        const bankRow = document.getElementById('skmBankChannelRow');
        const splitBox = document.getElementById('skmSplitSummaryBox');
        const quickChips = document.getElementById('skmQuickCashChips');
        const uInp = document.getElementById('checkoutReceivedUsd');
        const rInp = document.getElementById('checkoutReceivedRiel');
        if (bankRow) bankRow.style.display = (activePayTab === 'bank' || activePayTab === 'split') ? 'flex' : 'none';
        if (splitBox) splitBox.style.display = activePayTab === 'split' ? 'block' : 'none';
        if (quickChips) quickChips.style.display = activePayTab === 'bank' ? 'none' : 'flex';

        if (activePayTab === 'bank') {
            if (uInp) uInp.value = Number(window.cartFinalUsd || 0).toFixed(2);
            if (rInp) rInp.value = '';
        } else if (activePayTab === 'split') {
            if (uInp && parseFloat(uInp.value) >= (window.cartFinalUsd || 0)) uInp.value = '';
        }
        window.skmSyncCheckoutLiveState();
    };

    window.skmQuickTender = function (kind, val) {
        const uInp = document.getElementById('checkoutReceivedUsd');
        const rInp = document.getElementById('checkoutReceivedRiel');
        if (!uInp || !rInp) return;
        if (kind === 'clear') { uInp.value = ''; rInp.value = ''; }
        else if (kind === 'exact') { uInp.value = Number(window.cartFinalUsd || 0).toFixed(2); rInp.value = ''; }
        else if (kind === 'usd') { uInp.value = ((parseFloat(uInp.value) || 0) + val).toFixed(2); }
        else if (kind === 'khr') { rInp.value = Math.round((parseFloat(rInp.value) || 0) + val); }
        window.skmPlayAudioCue('beep');
        if (typeof window.calculateChange === 'function') window.calculateChange();
    };

    window.skmApplyCheckoutCoupon = function () {
        const inp = document.getElementById('skmCheckoutCouponInput');
        const code = (inp?.value || '').trim().toUpperCase();
        if (!code) return toast('⚠️ សូមវាយកូដបញ្ចុះតម្លៃជាមុនសិន!', true);
        const list = Array.isArray(getSys().promoCodes) ? getSys().promoCodes : [];
        const match = list.find(p => p && String(p.code || '').trim().toUpperCase() === code);
        if (!match) {
            window.skmPlayAudioCue('error');
            return toast(`❌ មិនមានកូដប្រូម៉ូសិន "${code}" ទេ!`, true);
        }
        if (match.limit > 0 && (match.usedCount || 0) >= match.limit) {
            window.skmPlayAudioCue('error');
            return toast(`⚠️ កូដ "${code}" ត្រូវបានប្រើអស់កំណត់ហើយ!`, true);
        }
        const discInp = document.getElementById('posDiscount');
        const discType = document.getElementById('posDiscountType');
        if (match.type === 'percent' && discInp && discType) {
            discType.value = '%';
            discInp.value = match.value;
        } else if (match.type === 'fixed' && discInp && discType) {
            discType.value = '$';
            discInp.value = match.value;
        }
        if (typeof window.renderCart === 'function') window.renderCart();
        const totEl = document.getElementById('checkoutTotalDisplay');
        if (totEl) {
            totEl.innerHTML = `${fM(window.cartFinalUsd)}<br><span style="font-size:18px; color:var(--text-muted);">${Math.round(window.cartFinalRiel).toLocaleString()} ៛</span>`;
        }
        window.skmPlayAudioCue('success');
        toast(`✅ បានអនុវត្តកូដ "${code}" ជោគជ័យ!`);
        window.skmSyncCheckoutLiveState();
    };

    window.skmSyncCheckoutLiveState = function () {
        const rate = parseFloat(window.cartRate || 4000) || 4000;
        const totUsd = Number(window.cartFinalUsd || 0);
        const totKhr = window.skmRoundKhr(window.cartFinalRiel || (totUsd * rate));
        const recvUsd = parseFloat(document.getElementById('checkoutReceivedUsd')?.value) || 0;
        const recvRiel = parseFloat(document.getElementById('checkoutReceivedRiel')?.value) || 0;
        const cashCombinedUsd = recvUsd + (recvRiel / rate);

        // Smart Mistake Guard: warn if cashier accidentally typed Khmer Riels (e.g. >= 1000) into USD box!
        if (recvUsd >= 1000 && totUsd < 200) {
            const uInp = document.getElementById('checkoutReceivedUsd');
            const rInp = document.getElementById('checkoutReceivedRiel');
            if (uInp && rInp && !uInp.dataset.guardConfirmed) {
                uInp.dataset.guardConfirmed = '1';
                setTimeout(() => { delete uInp.dataset.guardConfirmed; }, 2000);
                window.skmPlayAudioCue('error');
                toast(`🛡️ ប្រយ័ត្ន! អ្នកវាយ ${recvUsd.toLocaleString()} ចូលប្រអប់ដុល្លារ ($) — បើជាលុយរៀល សូមវាយចូលប្រអប់ (៛)!`, true);
            }
        }

        let bankAmtUsd = 0;
        let qrAmountUsd = totUsd;
        if (activePayTab === 'bank') {
            bankAmtUsd = totUsd;
            qrAmountUsd = totUsd;
        } else if (activePayTab === 'split') {
            bankAmtUsd = Math.max(0, Number((totUsd - cashCombinedUsd).toFixed(2)));
            qrAmountUsd = bankAmtUsd;
            const cLbl = document.getElementById('skmSplitCashLbl');
            const bLbl = document.getElementById('skmSplitBankLbl');
            if (cLbl) cLbl.textContent = `${fM(cashCombinedUsd)} (${Math.round(cashCombinedUsd * rate).toLocaleString()} ៛)`;
            if (bLbl) bLbl.textContent = `${fM(bankAmtUsd)} (${Math.round(bankAmtUsd * rate).toLocaleString()} ៛)`;
        }

        // Update Dynamic QR inside Checkout Modal for Bank or Split Remaining!
        const qrImg = document.getElementById('checkoutQrImage');
        const qrWrap = document.getElementById('checkoutQrContainer');
        const bakongId = (getSys().bakongId || '').trim();
        const bakongName = getSys().bakongName || window.shopName || 'SKM SHOP';
        if (qrImg && qrWrap && bakongId && navigator.onLine && qrAmountUsd > 0 && typeof window.getBakongQrImageUrl === 'function') {
            qrImg.src = window.getBakongQrImageUrl(bakongId, bakongName, qrAmountUsd, 'USD');
            qrWrap.style.display = 'block';
        }

        // Mixed Change Helper (e.g., $2 + 2,000 ៛)
        const recvKhr = Math.round((recvUsd * rate) + recvRiel);
        const rawChgKhr = Math.max(0, (activePayTab === 'cash') ? (recvKhr - totKhr) : 0);
        const roundedChgKhr = window.skmRoundKhr(rawChgKhr);
        const chgUsdExact = roundedChgKhr / rate;
        const chgEl = document.getElementById('checkoutChangeDisplay');
        if (chgEl && activePayTab === 'cash') {
            chgEl.innerText = `${fM(chgUsdExact)} | ${roundedChgKhr.toLocaleString()} ៛`;
        }
        const mh = document.getElementById('skmMixedChangeHint');
        if (mh) {
            if (activePayTab === 'cash' && roundedChgKhr >= 500) {
                const wholeUsd = Math.floor(chgUsdExact);
                const remKhr = window.skmRoundKhr(roundedChgKhr - (wholeUsd * rate));
                mh.textContent = (wholeUsd > 0 && remKhr >= 100) ? `💡 អាប់ចម្រុះងាយ៖ $${wholeUsd} + ${remKhr.toLocaleString()} ៛` : '';
            } else {
                mh.textContent = '';
            }
        }

        // Broadcast LIVE Received / Change / Split QR to Customer Display!
        if (typeof window.broadcastToCustomerDisplay === 'function') {
            const cMeta = window.skmGetCurrentCartCustomerMeta();
            const upsell = window.skmComputeSmartUpsell(totUsd);
            window.broadcastToCustomerDisplay('checkout_live', {
                items: window.cart || [],
                totalUsd: totUsd,
                totalRiel: totKhr,
                rate,
                receivedUsd: activePayTab === 'bank' ? totUsd : recvUsd,
                receivedRiel: activePayTab === 'bank' ? 0 : recvRiel,
                changeUsd: chgUsdExact,
                changeRiel: roundedChgKhr,
                paymentMethod: activePayTab,
                showQr: (activePayTab === 'bank' || (activePayTab === 'split' && bankAmtUsd > 0) || Boolean(bakongId || window.shopQR)),
                qrAmountUsd,
                customerName: cMeta.name,
                customerPoints: cMeta.points,
                customerVip: cMeta.isVip,
                upsell
            });
        }
    };

    // Hook openCheckoutModal, calculateChange, processCheckoutPaid cleanly
    function installCheckoutHooks() {
        mountCheckoutStudioUI();

        if (typeof window.openCheckoutModal === 'function' && !window.openCheckoutModal.__skmUltHooked) {
            const origOpen = window.openCheckoutModal;
            window.openCheckoutModal = function () {
                const res = origOpen.apply(this, arguments);
                mountCheckoutStudioUI();
                const studio = document.getElementById('skmCheckoutStudioWrap');
                if (studio) {
                    const showPro = getPF().checkoutStudioPro !== false; // Enabled cleanly unless explicitly disabled
                    studio.style.display = showPro ? 'block' : 'none';
                }
                const cInp = document.getElementById('skmCheckoutCouponInput');
                if (cInp) cInp.value = '';
                window.skmSetCheckoutPayTab('cash');
                return res;
            };
            window.openCheckoutModal.__skmUltHooked = true;
        }

        if (typeof window.calculateChange === 'function' && !window.calculateChange.__skmUltHooked) {
            const origCalc = window.calculateChange;
            window.calculateChange = function () {
                const res = origCalc.apply(this, arguments);
                window.skmSyncCheckoutLiveState();
                return res;
            };
            window.calculateChange.__skmUltHooked = true;
        }

        if (typeof window.processCheckoutPaid === 'function' && !window.processCheckoutPaid.__skmUltHooked) {
            const origProc = window.processCheckoutPaid;
            window.processCheckoutPaid = function () {
                const rate = parseFloat(window.cartRate || 4000) || 4000;
                const totUsd = Number(window.cartFinalUsd || 0);
                const bankName = document.getElementById('skmBankChannelSelect')?.value || 'ABA / KHQR';
                const uInp = document.getElementById('checkoutReceivedUsd');
                const rInp = document.getElementById('checkoutReceivedRiel');
                const recvUsd = parseFloat(uInp?.value) || 0;
                const recvRiel = parseFloat(rInp?.value) || 0;

                // Anti-Fraud high-discount check
                const discVal = parseFloat(document.getElementById('posDiscount')?.value) || 0;
                const discType = document.getElementById('posDiscountType')?.value || '%';
                const discLimit = parseFloat(getSys().antiFraudDiscountLimit || '15') || 15;
                if (discType === '%' && discVal > discLimit) {
                    window.skmSendAntiFraudAlert('បញ្ចុះតម្លៃលើសកម្រិត!', [
                        `🏷️ បញ្ចុះតម្លៃ៖ <b>${discVal}%</b> (កម្រិតអនុញ្ញាត ≤ ${discLimit}%)`,
                        `💰 ទឹកប្រាក់សរុប៖ <b>${fM(totUsd)}</b>`
                    ]);
                }

                if (activePayTab === 'bank') {
                    window.__skmPendingPaymentMeta = {
                        method: 'bank',
                        label: bankName,
                        breakdown: { cashUsd: 0, cashRiel: 0, bankUsd: totUsd, bankName }
                    };
                    if (uInp) uInp.value = totUsd.toFixed(2);
                    if (rInp) rInp.value = '';
                } else if (activePayTab === 'split') {
                    const cashCombined = recvUsd + (recvRiel / rate);
                    const bankPart = Math.max(0, Number((totUsd - cashCombined).toFixed(2)));
                    window.__skmPendingPaymentMeta = {
                        method: 'split',
                        label: `Split: Cash ${fM(cashCombined)} + ${bankName} ${fM(bankPart)}`,
                        breakdown: { cashUsd: recvUsd, cashRiel: recvRiel, bankUsd: bankPart, bankName }
                    };
                    document.getElementById('checkoutModal').style.display = 'none';
                    window.skmPlayAudioCue('success');
                    return window.checkout('paid', totUsd, 0, 0, 0);
                } else {
                    window.__skmPendingPaymentMeta = {
                        method: 'cash',
                        label: 'Cash',
                        breakdown: { cashUsd: recvUsd || totUsd, cashRiel: recvRiel, bankUsd: 0, bankName: '' }
                    };
                }
                const out = origProc.apply(this, arguments);
                window.skmPlayAudioCue('success');
                return out;
            };
            window.processCheckoutPaid.__skmUltHooked = true;
        }
    }

    // =========================================================================
    // 5. POS SPEED ENHANCERS (Pinned Top-8, Shortcut Bar, Ctrl+K, Offline/Shift Pills)
    // =========================================================================
    function renderPinnedTopItemsBar() {
        const catTabs = document.getElementById('posCategoryTabs');
        if (!catTabs) return;
        let bar = document.getElementById('skmPosPinnedTopBar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'skmPosPinnedTopBar';
            bar.className = 'skm-pinned-bar';
            catTabs.after(bar);
        }
        const counts = new Map();
        (window.invoices || []).slice(0, 150).forEach(inv => {
            if (!inv || !Array.isArray(inv.items)) return;
            inv.items.forEach(it => {
                if (!it || !it.id) return;
                const baseId = String(it.id).split('__VAR__')[0].replace(/__BUNDLE$/, '');
                counts.set(baseId, (counts.get(baseId) || 0) + (parseFloat(it.cartQty || it.qty) || 1));
            });
        });
        const inv = (window.inventory || []).filter(p => p && (parseFloat(p.qty) > 0 || (typeof window.isRestaurantUnlimitedItem === 'function' && window.isRestaurantUnlimitedItem(p))));
        const top = inv.slice().sort((a, b) => (counts.get(String(b.id)) || 0) - (counts.get(String(a.id)) || 0)).slice(0, 8);
        if (!top.length) { bar.style.display = 'none'; return; }
        bar.style.display = 'flex';
        bar.innerHTML = `<span style="font-size:11px; font-weight:900; color:#f59e0b; white-space:nowrap;">⭐ លក់ញឹក៖</span>` +
            top.map(p => `<button type="button" class="skm-pin-chip" onclick="window.addToCart && window.addToCart('${esc(p.id)}'); window.skmPlayAudioCue('beep');">
                <span>${esc(String(p.name || '').slice(0, 18))}</span>
                <b style="color:#10b981;">${fM(p.price || 0)}</b>
            </button>`).join('');
    }

    function mountShortcutAndStatusPills() {
        // Shortcut bar at bottom of POS products column
        const gridWrap = document.getElementById('posProductGridContainer');
        if (gridWrap && gridWrap.parentElement && !document.getElementById('skmPosShortcutBar')) {
            const bar = document.createElement('div');
            bar.id = 'skmPosShortcutBar';
            bar.className = 'skm-shortcut-bar';
            bar.innerHTML = `
                <div><span class="skm-kbd">F1</span> រកទំនិញ &nbsp;•&nbsp; <span class="skm-kbd">F2</span> គិតលុយ &nbsp;•&nbsp; <span class="skm-kbd">Ctrl+K</span> ស្វែងរកសកល &nbsp;•&nbsp; <span class="skm-kbd">Esc</span> បិទផ្ទាំង</div>
                <div id="skmOfflineQueuePill" style="color:#10b981;">🟢 Online • Synced</div>
            `;
            gridWrap.after(bar);
        }

        // Live Shift Pill in Sidebar
        const roleBox = document.getElementById('sidebarUserRoleDisplay')?.parentElement;
        if (roleBox && !document.getElementById('skmSidebarShiftPill')) {
            const sp = document.createElement('div');
            sp.id = 'skmSidebarShiftPill';
            sp.style.cssText = 'margin-top:6px; font-size:11px; font-weight:800; padding:3px 8px; border-radius:999px; background:rgba(16,185,129,0.14); color:#10b981; cursor:pointer;';
            sp.onclick = () => {
                if (typeof window.openShiftModal === 'function') window.openShiftModal();
                else if (typeof window.printXReport === 'function') window.printXReport();
            };
            roleBox.appendChild(sp);
        }
        updateLivePills();
    }

    function updateLivePills() {
        const pill = document.getElementById('skmOfflineQueuePill');
        if (pill) {
            let pendingCnt = 0;
            try {
                const q = JSON.parse(localStorage.getItem(`ks2_${getBranch()}_pending_orders_v1`) || '[]');
                if (Array.isArray(q)) pendingCnt = q.length;
            } catch (_) {}
            if (!navigator.onLine) {
                pill.style.color = '#f59e0b';
                pill.textContent = `🟠 Offline — រក្សាទុកក្នុងម៉ាស៊ីន (${pendingCnt} វិក្កយបត្រ)`;
            } else if (pendingCnt > 0) {
                pill.style.color = '#38bdf8';
                pill.textContent = `🔄 កំពុង Sync វិក្កយបត្រ (${pendingCnt})...`;
            } else {
                pill.style.color = '#10b981';
                pill.textContent = '🟢 Online • Cloud Synced';
            }
        }
        const sp = document.getElementById('skmSidebarShiftPill');
        if (sp) {
            let openShift = null;
            try { openShift = JSON.parse(localStorage.getItem(`ks2_${getBranch()}_active_shift`) || 'null'); } catch (_) {}
            if (openShift && openShift.openedAt) {
                const tm = new Date(openShift.openedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
                sp.textContent = `⏱️ វេនកំពុងបើក • ${tm}`;
                sp.style.background = 'rgba(16,185,129,0.16)';
                sp.style.color = '#10b981';
            } else {
                sp.textContent = '📑 ឆែក X-Report ថ្ងៃនេះ';
                sp.style.background = 'rgba(56,189,248,0.14)';
                sp.style.color = '#38bdf8';
            }
        }
    }

    // Global Command Search (Ctrl + K) + Mistake Guard on Qty inputs
    function mountCommandPalette() {
        if (document.getElementById('skmCmdModal')) return;
        const bg = document.createElement('div');
        bg.id = 'skmCmdModal';
        bg.className = 'skm-cmd-bg';
        bg.onclick = (e) => { if (e.target === bg) bg.style.display = 'none'; };
        bg.innerHTML = `
            <div class="skm-cmd-box">
                <div style="padding:12px 14px; border-bottom:1px solid var(--border); display:flex; align-items:center; gap:8px;">
                    <span style="font-size:16px;">🔎</span>
                    <input type="text" id="skmCmdInput" class="form-control" placeholder="ស្វែងរកទំនិញ, អតិថិជន ឬលេខវិក្កយបត្រ... (Ctrl+K)" style="border:none; background:transparent; padding:4px; font-size:14.5px;" oninput="window.skmRunCmdSearch(this.value)">
                    <button type="button" class="btn btn-outline" style="padding:3px 9px; font-size:11px;" onclick="document.getElementById('skmCmdModal').style.display='none'">Esc</button>
                </div>
                <div id="skmCmdResults" class="skm-cmd-res"></div>
            </div>
        `;
        document.body.appendChild(bg);
    }

    window.skmOpenCmdPalette = function () {
        mountCommandPalette();
        const bg = document.getElementById('skmCmdModal');
        const inp = document.getElementById('skmCmdInput');
        if (!bg || !inp) return;
        bg.style.display = 'flex';
        inp.value = '';
        window.skmRunCmdSearch('');
        setTimeout(() => inp.focus(), 40);
    };

    window.skmRunCmdSearch = function (qRaw) {
        const res = document.getElementById('skmCmdResults');
        if (!res) return;
        const q = String(qRaw || '').trim().toLowerCase();
        const out = [];
        (window.inventory || []).filter(p => p && (!q || String(p.name).toLowerCase().includes(q) || String(p.customId || p.id).toLowerCase().includes(q))).slice(0, 6).forEach(p => {
            out.push(`<div class="skm-cmd-item" onclick="document.getElementById('skmCmdModal').style.display='none'; window.skmOpenInventoryDrawer('${esc(p.id)}')">
                <span>📦 <b>${esc(p.name)}</b> <small style="opacity:0.7;">(ស្តុក: ${p.qty})</small></span>
                <b style="color:#10b981;">${fM(p.price)}</b>
            </div>`);
        });
        (window.customers || []).filter(c => c && (!q || String(c.name).toLowerCase().includes(q) || String(c.phone || '').includes(q))).slice(0, 4).forEach(c => {
            out.push(`<div class="skm-cmd-item" onclick="document.getElementById('skmCmdModal').style.display='none'; window.skmOpenCustomerDrawer('${esc(c.name)}','${esc(c.phone || '')}')">
                <span>👤 <b>${esc(c.name)}</b> <small style="opacity:0.7;">${esc(c.phone || '')}</small></span>
                <span style="color:#38bdf8; font-size:11.5px; font-weight:800;">ប្រវត្តិ ➔</span>
            </div>`);
        });
        (window.invoices || []).filter(i => i && q && (String(i.id || i.invoiceNo).toLowerCase().includes(q) || String(i.customerName || i.customer || '').toLowerCase().includes(q))).slice(0, 4).forEach(i => {
            const id = i.id || i.invoiceNo;
            out.push(`<div class="skm-cmd-item" onclick="document.getElementById('skmCmdModal').style.display='none'; window.viewInvoiceDetails && window.viewInvoiceDetails('${esc(id)}')">
                <span>🧾 <b>${esc(id)}</b> — ${esc(i.customerName || i.customer || 'ទូទៅ')}</span>
                <b style="color:#f59e0b;">${fM(i.totalAmount || i.total)}</b>
            </div>`);
        });
        res.innerHTML = out.length ? out.join('') : '<div style="text-align:center; padding:18px; color:var(--text-muted); font-size:13px;">រកមិនឃើញលទ្ធផលទេ</div>';
    };

    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            window.skmOpenCmdPalette();
        } else if (e.key === 'Escape') {
            ['skmCmdModal', 'skmInvQuickDrawerBg', 'skmCustDetailDrawerBg', 'skmPartialReturnModal'].forEach(id => {
                const el = document.getElementById(id);
                if (el) { el.classList.remove('open'); if (id !== 'skmInvQuickDrawerBg' && id !== 'skmCustDetailDrawerBg') el.style.display = 'none'; }
            });
        }
    });

    // Smart Mistake Guard: prevent scanning an 8+ digit barcode into Cart Qty box!
    document.addEventListener('input', (e) => {
        const el = e.target;
        if (el && el.classList && el.classList.contains('cart-qty-input')) {
            const v = parseFloat(el.value) || 0;
            if (v > 9999) {
                el.value = '1';
                window.skmPlayAudioCue('error');
                toast('🛡️ ប្រយ័ត្ន! អ្នកទំនងជាច្រឡំស្កេនបាកូដចូលប្រអប់ចំនួន (Qty) — បានប្តូរមក 1 វិញ!', true);
            }
        }
    });

    // =========================================================================
    // 6. DASHBOARD ANALYTICS PRO (Avg Order, Items Sold, X/Y/Z, SVG Charts, Owner Pulse)
    // =========================================================================
    function renderDashboardAnalyticsPro() {
        const dash = document.getElementById('tab-dashboard');
        if (!dash) return;

        // Add X-Report & Y-Report buttons right beside Z-Report button
        const zBtn = dash.querySelector('button[onclick*="printZReport"]');
        if (zBtn && !document.getElementById('btnDashXReport')) {
            const xBtn = document.createElement('button');
            xBtn.id = 'btnDashXReport';
            xBtn.className = 'btn btn-outline';
            xBtn.style.cssText = 'padding:8px 12px; font-size:var(--fs-12); border-color:#38bdf8; color:#38bdf8;';
            xBtn.textContent = '📊 X-Report (កណ្តាលវេន)';
            xBtn.onclick = () => window.printXReport && window.printXReport();
            const yBtn = document.createElement('button');
            yBtn.id = 'btnDashYReport';
            yBtn.className = 'btn btn-outline';
            yBtn.style.cssText = 'padding:8px 12px; font-size:var(--fs-12); border-color:#f59e0b; color:#f59e0b;';
            yBtn.textContent = '👥 Y-Report (តាមបុគ្គលិក)';
            yBtn.onclick = () => window.printYReport && window.printYReport();
            zBtn.before(xBtn, yBtn);
        }

        // Date bounds from Dashboard
        const dFrom = document.getElementById('dashDateFrom')?.value;
        const dTo = document.getElementById('dashDateTo')?.value;
        const now = new Date();
        const startDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const endDay = startDay + 86400000 - 1;
        const fromMs = dFrom ? new Date(dFrom + 'T00:00:00').getTime() : 0;
        const toMs = dTo ? new Date(dTo + 'T23:59:59.999').getTime() : Date.now() + 86400000;

        let ordCnt = 0, revSum = 0, itemsSold = 0;
        let todayRev = 0, yestRev = 0, todayCash = 0, todayBank = 0;
        const yestStart = startDay - 86400000;
        const dailyMap = new Map();
        const catMap = new Map();
        const invById = new Map((window.inventory || []).filter(Boolean).map(p => [String(p.id), p]));

        (window.invoices || []).forEach(inv => {
            if (!inv) return;
            const st = String(inv.status || 'unpaid').toLowerCase();
            if (st === 'void' || st === 'cancelled') return;
            const ts = Number(inv.timestamp) || Date.parse(inv.date || '') || 0;
            const tot = parseFloat(inv.totalAmount !== undefined ? inv.totalAmount : (inv.total || 0)) || 0;
            const paid = st === 'paid' ? tot : (parseFloat(inv.paidUsd || inv.paidAmount || 0) || 0);

            if (ts >= startDay && ts <= endDay) {
                todayRev += paid;
                const pm = String(inv.paymentMethod || 'cash').toLowerCase();
                if (pm === 'bank') todayBank += paid;
                else if (pm === 'split' && inv.paymentBreakdown) {
                    todayBank += parseFloat(inv.paymentBreakdown.bankUsd || 0);
                    todayCash += Math.max(0, paid - parseFloat(inv.paymentBreakdown.bankUsd || 0));
                } else {
                    todayCash += paid;
                }
            } else if (ts >= yestStart && ts < startDay) {
                yestRev += paid;
            }

            if (ts >= fromMs && ts <= toMs) {
                ordCnt++;
                revSum += paid;
                const dk = ts ? new Date(ts).toISOString().slice(5, 10) : 'N/A';
                dailyMap.set(dk, (dailyMap.get(dk) || 0) + paid);
                (inv.items || []).forEach(it => {
                    if (!it) return;
                    const q = parseFloat(it.cartQty !== undefined ? it.cartQty : it.qty) || 1;
                    itemsSold += q;
                    const baseId = String(it.id || '').split('__VAR__')[0].replace(/__BUNDLE$/, '');
                    const pObj = invById.get(baseId);
                    const cat = (it.category || (pObj && pObj.category) || 'ផ្សេងៗ').trim() || 'ផ្សេងៗ';
                    catMap.set(cat, (catMap.get(cat) || 0) + ((parseFloat(it.price) || 0) * q));
                });
            }
        });

        // Add Avg Order Value & Items Sold cards into .stats-grid
        const statsGrid = dash.querySelector('.stats-grid');
        if (statsGrid) {
            if (!document.getElementById('skmStatAvgOrder')) {
                const c1 = document.createElement('div');
                c1.className = 'stat-card';
                c1.style.borderLeft = '4px solid #06b6d4';
                c1.innerHTML = '<span>មធ្យម ១ វិក្កយបត្រ (Avg Order)</span><h3 id="skmStatAvgOrder">$0.00</h3>';
                const c2 = document.createElement('div');
                c2.className = 'stat-card';
                c2.style.borderLeft = '4px solid #ec4899';
                c2.innerHTML = '<span>ទំនិញលក់ចេញ (Items Sold)</span><h3 id="skmStatItemsSold">0</h3>';
                statsGrid.appendChild(c1);
                statsGrid.appendChild(c2);
            }
            const avg = ordCnt > 0 ? (revSum / ordCnt) : 0;
            const elAvg = document.getElementById('skmStatAvgOrder');
            const elSold = document.getElementById('skmStatItemsSold');
            if (elAvg) elAvg.textContent = fM(avg);
            if (elSold) elSold.textContent = Math.round(itemsSold).toLocaleString();
        }

        // Owner Executive Pulse Card (Today vs Yesterday % + Cash vs Bank + Low Stock)
        let pulse = document.getElementById('skmOwnerPulseCard');
        if (!pulse && statsGrid) {
            pulse = document.createElement('div');
            pulse.id = 'skmOwnerPulseCard';
            pulse.className = 'skm-pulse-card';
            statsGrid.before(pulse);
        }
        if (pulse) {
            const pctDiff = yestRev > 0 ? Math.round(((todayRev - yestRev) / yestRev) * 100) : (todayRev > 0 ? 100 : 0);
            const trendBadge = pctDiff >= 0
                ? `<span style="color:#10b981; font-weight:900;">▲ +${pctDiff}% ធៀបម្សិលមិញ</span>`
                : `<span style="color:#ef4444; font-weight:900;">▼ ${pctDiff}% ធៀបម្សិលមិញ</span>`;
            const lowCnt = (window.inventory || []).filter(p => p && (parseFloat(p.qty) || 0) <= 5).length;
            pulse.innerHTML = `
                <div>
                    <div style="font-size:11.5px; font-weight:800; color:var(--text-muted);">📱 ជីពចរហាងថ្ងៃនេះ (Owner Executive Pulse)</div>
                    <div style="font-size:20px; font-weight:900; margin-top:2px;">${fM(todayRev)} <span style="font-size:12.5px; margin-left:6px;">${trendBadge}</span></div>
                </div>
                <div style="display:flex; gap:14px; flex-wrap:wrap; font-size:12.5px; font-weight:800;">
                    <span>💵 សាច់ប្រាក់៖ <b style="color:#10b981;">${fM(todayCash)}</b></span>
                    <span>📱 ធនាគារ/KHQR៖ <b style="color:#38bdf8;">${fM(todayBank)}</b></span>
                    <span>⚠️ ជិតអស់ស្តុក៖ <b style="color:#f59e0b;">${lowCnt} មុខ</b></span>
                </div>
            `;
        }

        // Lightweight Zero-Library SVG Charts (Sales Trend Line + Category Donut)
        let chartsWrap = document.getElementById('skmDashSvgCharts');
        if (!chartsWrap && statsGrid) {
            chartsWrap = document.createElement('div');
            chartsWrap.id = 'skmDashSvgCharts';
            chartsWrap.className = 'skm-charts-grid';
            statsGrid.after(chartsWrap);
        }
        if (chartsWrap) {
            // 1. Sales Trend Line SVG (last 10 active dates)
            const pts = Array.from(dailyMap.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-10);
            const W = 420, H = 155, pad = 26;
            let lineSvg = '<div style="text-align:center; padding:40px 10px; color:var(--text-muted); font-size:13px;">មិនទាន់មានទិន្នន័យលក់សម្រាប់គូរក្រាហ្វិកទេ</div>';
            if (pts.length > 0) {
                const maxV = Math.max(1, ...pts.map(p => p[1]));
                const coords = pts.map((p, idx) => {
                    const x = pts.length === 1 ? W / 2 : pad + (idx / (pts.length - 1)) * (W - pad * 2);
                    const y = H - pad - ((p[1] / maxV) * (H - pad * 2));
                    return { x, y, lbl: p[0], val: p[1] };
                });
                const poly = coords.map(c => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
                const area = `${coords[0].x.toFixed(1)},${H - pad} ${poly} ${coords[coords.length - 1].x.toFixed(1)},${H - pad}`;
                lineSvg = `<svg viewBox="0 0 ${W} ${H}" style="width:100%; height:165px; display:block;">
                    <defs><linearGradient id="skmGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#10b981" stop-opacity="0.38"/><stop offset="100%" stop-color="#10b981" stop-opacity="0.02"/></linearGradient></defs>
                    <polygon points="${area}" fill="url(#skmGrad)"/>
                    <polyline points="${poly}" fill="none" stroke="#10b981" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
                    ${coords.map(c => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.8" fill="#10b981" stroke="#fff" stroke-width="1.5"><title>${c.lbl}: $${c.val.toFixed(2)}</title></circle>
                        <text x="${c.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#94a3b8" font-size="9.5" font-weight="700">${c.lbl}</text>`).join('')}
                </svg>`;
            }

            // 2. Category Donut SVG (top 5 categories)
            const catEntries = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]);
            const topCats = catEntries.slice(0, 5);
            const catColors = ['#10b981', '#38bdf8', '#f59e0b', '#8b5cf6', '#ec4899'];
            const catTotal = topCats.reduce((s, x) => s + x[1], 0) || 1;
            let offset = 0;
            const r = 46, circ = 2 * Math.PI * r;
            const segs = topCats.map(([nm, val], i) => {
                const len = (val / catTotal) * circ;
                const s = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${catColors[i % catColors.length]}" stroke-width="18" stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 60 60)"/>`;
                offset += len;
                return s;
            }).join('');
            const legend = topCats.map(([nm, val], i) => {
                const pct = Math.round((val / catTotal) * 100);
                return `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; font-size:12px;">
                    <span style="display:flex; align-items:center; gap:6px; min-width:0;"><span style="width:9px; height:9px; border-radius:50%; background:${catColors[i % catColors.length]}; flex-shrink:0;"></span><span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(nm)}</span></span>
                    <b>${pct}% (${fM(val)})</b>
                </div>`;
            }).join('') || '<div style="font-size:12px; color:var(--text-muted);">គ្មានទិន្នន័យ</div>';

            chartsWrap.innerHTML = `
                <div class="skm-chart-card">
                    <div style="font-size:14px; font-weight:900; color:var(--primary);">📈 ក្រាហ្វិកចំណូលលក់តាមថ្ងៃ (Sales Trend)</div>
                    ${lineSvg}
                </div>
                <div class="skm-chart-card">
                    <div style="font-size:14px; font-weight:900; color:#38bdf8;">🍩 ការលក់តាមប្រភេទទំនិញ (Sales by Category)</div>
                    <div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap;">
                        <svg viewBox="0 0 120 120" style="width:124px; height:124px; flex-shrink:0;">
                            <circle cx="60" cy="60" r="${r}" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="18"/>
                            ${segs}
                            <text x="60" y="63" text-anchor="middle" fill="currentColor" font-size="11" font-weight="900">${topCats.length} ក្រុម</text>
                        </svg>
                        <div style="flex:1; min-width:140px; display:flex; flex-direction:column; gap:6px;">${legend}</div>
                    </div>
                </div>
            `;
        }
    }

    // =========================================================================
    // 7. INVENTORY QUICK STOCK DRAWER (-1 / +1 / +10 / +25 / +50 -> Cloud Sync)
    // =========================================================================
    let activeDrawerProdId = null;
    function ensureInventoryDrawer() {
        if (document.getElementById('skmInvQuickDrawerBg')) return;
        const bg = document.createElement('div');
        bg.id = 'skmInvQuickDrawerBg';
        bg.className = 'skm-ult-drawer-bg';
        bg.onclick = (e) => { if (e.target === bg) bg.classList.remove('open'); };
        bg.innerHTML = `
            <div class="skm-ult-drawer">
                <div class="skm-drawer-head">
                    <h3 style="margin:0; font-size:16px; font-weight:900;">📦 ព័ត៌មាន &amp; កែស្តុករហ័ស</h3>
                    <button type="button" class="btn btn-outline" style="padding:4px 10px;" onclick="document.getElementById('skmInvQuickDrawerBg').classList.remove('open')">✕</button>
                </div>
                <div class="skm-drawer-body" id="skmInvQuickDrawerBody"></div>
            </div>
        `;
        document.body.appendChild(bg);
    }

    window.skmOpenInventoryDrawer = function (pid) {
        ensureInventoryDrawer();
        const p = (window.inventory || []).find(x => x && String(x.id) === String(pid));
        if (!p) return;
        activeDrawerProdId = p.id;
        const body = document.getElementById('skmInvQuickDrawerBody');
        const cost = parseFloat(p.cost) || 0;
        const price = parseFloat(p.price) || 0;
        const margin = price > 0 ? Math.round(((price - cost) / price) * 100) : 0;
        const img = p.image || window.SKM_IMG_FALLBACK || '';

        body.innerHTML = `
            <div style="display:flex; gap:12px; align-items:center;">
                <img src="${esc(img)}" style="width:76px; height:76px; border-radius:14px; object-fit:cover; border:1px solid var(--border); background:#0f172a;">
                <div style="min-width:0; flex:1;">
                    <div style="font-size:16px; font-weight:900;">${esc(p.name)}</div>
                    <div style="font-size:12px; color:var(--text-muted); font-family:monospace;">SKU: ${esc(p.customId || p.id)}</div>
                    <div style="margin-top:4px;"><span class="badge badge-add">${esc(p.category || 'ទូទៅ')}</span></div>
                </div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; text-align:center;">
                <div style="background:rgba(148,163,184,0.1); padding:10px; border-radius:10px;"><div style="font-size:11px; color:var(--text-muted);">តម្លៃលក់</div><div style="font-size:17px; font-weight:900; color:#10b981;">${fM(price)}</div></div>
                <div style="background:rgba(148,163,184,0.1); padding:10px; border-radius:10px;"><div style="font-size:11px; color:var(--text-muted);">ចំណេញ</div><div style="font-size:17px; font-weight:900; color:#38bdf8;">${margin}%</div></div>
                <div style="background:rgba(148,163,184,0.1); padding:10px; border-radius:10px;"><div style="font-size:11px; color:var(--text-muted);">ស្តុកសល់</div><div id="skmDrawerQtyVal" style="font-size:19px; font-weight:900; color:#f59e0b;">${parseFloat(p.qty) || 0}</div></div>
            </div>
            <div style="background:rgba(16,185,129,0.08); border:1px dashed rgba(16,185,129,0.4); padding:12px; border-radius:12px;">
                <div style="font-size:12.5px; font-weight:900; margin-bottom:8px;">⚡ កែចំនួនស្តុករហ័ស ១ ចុច (Sync Cloud អូតូ)៖</div>
                <div class="skm-qstock-grid">
                    <button type="button" class="skm-qstock-btn neg" onclick="window.skmQuickAdjustStock('${esc(p.id)}', -1)">-1</button>
                    <button type="button" class="skm-qstock-btn" onclick="window.skmQuickAdjustStock('${esc(p.id)}', 1)">+1</button>
                    <button type="button" class="skm-qstock-btn" onclick="window.skmQuickAdjustStock('${esc(p.id)}', 10)">+10</button>
                    <button type="button" class="skm-qstock-btn" onclick="window.skmQuickAdjustStock('${esc(p.id)}', 25)">+25</button>
                    <button type="button" class="skm-qstock-btn" onclick="window.skmQuickAdjustStock('${esc(p.id)}', 50)">+50</button>
                </div>
            </div>
            <div style="display:flex; gap:8px; margin-top:auto;">
                <button type="button" class="btn btn-primary" style="flex:1;" onclick="document.getElementById('skmInvQuickDrawerBg').classList.remove('open'); window.editProduct && window.editProduct('${esc(p.id)}')">✏️ កែព័ត៌មានពេញ</button>
                <button type="button" class="btn btn-success" style="flex:1;" onclick="document.getElementById('skmInvQuickDrawerBg').classList.remove('open'); window.addToCart && window.addToCart('${esc(p.id)}'); toast('✅ បានដាក់ចូលកន្ត្រក POS!')">🛒 ដាក់លក់</button>
            </div>
        `;
        document.getElementById('skmInvQuickDrawerBg').classList.add('open');
    };

    window.skmQuickAdjustStock = async function (pid, delta) {
        if (typeof window.updateQty === 'function') {
            await window.updateQty(pid, delta);
            const p = (window.inventory || []).find(x => x && String(x.id) === String(pid));
            const el = document.getElementById('skmDrawerQtyVal');
            if (el && p) el.textContent = parseFloat(p.qty) || 0;
            window.skmPlayAudioCue('beep');
            toast(`✅ កែស្តុក ${delta > 0 ? '+' + delta : delta} រួចរាល់!`);
        }
    };

    // Inject quick drawer button on Inventory cards & rows cleanly
    function enhanceInventoryCards() {
        const container = document.getElementById('productGridContainer');
        if (!container) return;
        container.querySelectorAll('.product-card').forEach(card => {
            if (card.dataset.skmDrawerBound) return;
            const editBtn = card.querySelector('button[onclick*="editProduct"]');
            const qtyBtn = card.querySelector('button[onclick*="updateQty"]');
            const ref = editBtn || qtyBtn;
            if (!ref) return;
            const m = String(ref.getAttribute('onclick') || '').match(/'([^']+)'/);
            if (!m) return;
            const pid = m[1];
            card.dataset.skmDrawerBound = '1';
            const titleEl = card.querySelector('.p-title');
            if (titleEl) {
                titleEl.style.cursor = 'pointer';
                titleEl.title = 'ចុចដើម្បីបើកផ្ទាំងកែស្តុករហ័ស (+10/+25/+50)';
                titleEl.addEventListener('click', () => window.skmOpenInventoryDrawer(pid));
            }
        });
        container.querySelectorAll('#mainInventoryTable tbody tr[data-id]').forEach(tr => {
            if (tr.dataset.skmDrawerBound) return;
            const pid = tr.getAttribute('data-id');
            tr.dataset.skmDrawerBound = '1';
            const td = tr.children[1];
            if (td) {
                td.style.cursor = 'pointer';
                td.addEventListener('click', () => window.skmOpenInventoryDrawer(pid));
            }
        });
    }

    // =========================================================================
    // 8. CUSTOMER INTELLIGENCE DRAWER (VIP Filter, History, 1-Click Repeat Order)
    // =========================================================================
    let activeCustFilter = 'all';

    function ensureCustomerDrawer() {
        if (document.getElementById('skmCustDetailDrawerBg')) return;
        const bg = document.createElement('div');
        bg.id = 'skmCustDetailDrawerBg';
        bg.className = 'skm-ult-drawer-bg';
        bg.onclick = (e) => { if (e.target === bg) bg.classList.remove('open'); };
        bg.innerHTML = `
            <div class="skm-ult-drawer">
                <div class="skm-drawer-head">
                    <h3 style="margin:0; font-size:16px; font-weight:900;">👤 ព័ត៌មាន &amp; ប្រវត្តិអតិថិជន</h3>
                    <button type="button" class="btn btn-outline" style="padding:4px 10px;" onclick="document.getElementById('skmCustDetailDrawerBg').classList.remove('open')">✕</button>
                </div>
                <div class="skm-drawer-body" id="skmCustDetailDrawerBody"></div>
            </div>
        `;
        document.body.appendChild(bg);
    }

    window.skmOpenCustomerDrawer = function (custName, custPhone) {
        ensureCustomerDrawer();
        const nm = String(custName || '').trim();
        const ph = String(custPhone || '').trim();
        const invs = (window.invoices || []).filter(i => i && (
            (nm && String(i.customerName || i.customer || '').trim().toLowerCase() === nm.toLowerCase()) ||
            (ph && String(i.customerPhone || i.phone || '').trim() === ph)
        )).sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));

        let paidSum = 0, unpaidSum = 0;
        invs.forEach(i => {
            const st = String(i.status || 'unpaid').toLowerCase();
            const tot = parseFloat(i.totalAmount || i.total || 0) || 0;
            if (st === 'paid') paidSum += tot;
            else {
                const p = parseFloat(i.paidUsd || i.paidAmount || 0) || 0;
                paidSum += p;
                unpaidSum += Math.max(0, tot - p);
            }
        });
        const ptsPerUsd = parseInt(getSys().appMenuPointsPerUsd || '10', 10) || 10;
        const pts = Math.floor(paidSum * ptsPerUsd);
        const isVip = paidSum >= 100 || invs.length >= 5;
        const lastInv = invs[0] || null;

        const histHtml = invs.slice(0, 15).map(i => {
            const id = i.id || i.invoiceNo;
            const st = String(i.status || 'unpaid').toLowerCase();
            const badge = st === 'paid' ? '<span class="badge badge-paid">Paid</span>' : '<span class="badge badge-unpaid">Unpaid</span>';
            return `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:9px 11px; border-radius:10px; background:rgba(148,163,184,0.08); border:1px solid var(--border); cursor:pointer;" onclick="window.viewInvoiceDetails && window.viewInvoiceDetails('${esc(id)}')">
                <div style="min-width:0;">
                    <div style="font-size:12.5px; font-weight:800;">${esc(id)} ${badge}</div>
                    <div style="font-size:11px; color:var(--text-muted);">${esc(i.date || '')} • ${(i.items || []).length} មុខ</div>
                </div>
                <b style="color:#10b981;">${fM(i.totalAmount || i.total)}</b>
            </div>`;
        }).join('') || '<div style="text-align:center; padding:16px; color:var(--text-muted); font-size:12.5px;">មិនទាន់មានប្រវត្តិទិញទេ</div>';

        document.getElementById('skmCustDetailDrawerBody').innerHTML = `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
                <div>
                    <div style="font-size:19px; font-weight:900;">${esc(nm || 'អតិថិជន')} ${isVip ? '<span class="badge" style="background:linear-gradient(135deg,#f59e0b,#d97706); color:#fff;">👑 VIP</span>' : ''}</div>
                    <div style="font-size:13px; color:var(--text-muted); margin-top:2px;">📞 ${esc(ph || 'មិនមានលេខទូរស័ព្ទ')}</div>
                </div>
                <div style="padding:5px 12px; border-radius:999px; background:rgba(245,158,11,0.16); color:#f59e0b; font-weight:900; font-size:13px;">★ ${pts.toLocaleString()}</div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; text-align:center;">
                <div style="background:rgba(16,185,129,0.1); padding:9px; border-radius:10px;"><div style="font-size:10.5px; color:var(--text-muted);">ចំណាយសរុប</div><div style="font-size:15px; font-weight:900; color:#10b981;">${fM(paidSum)}</div></div>
                <div style="background:rgba(56,189,248,0.1); padding:9px; border-radius:10px;"><div style="font-size:10.5px; color:var(--text-muted);">ចំនួនវិក្កយបត្រ</div><div style="font-size:15px; font-weight:900; color:#38bdf8;">${invs.length}</div></div>
                <div style="background:rgba(239,68,68,0.1); padding:9px; border-radius:10px;"><div style="font-size:10.5px; color:var(--text-muted);">នៅជំពាក់</div><div style="font-size:15px; font-weight:900; color:#ef4444;">${fM(unpaidSum)}</div></div>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
                ${lastInv ? `<button type="button" class="btn btn-success" style="flex:1;" onclick="window.skmRepeatCustomerLastOrder('${esc(lastInv.id || lastInv.invoiceNo)}','${esc(nm)}','${esc(ph)}')">🔁 ទិញដូចលើកមុន</button>` : ''}
                ${(typeof window.skmOpenSalonFormulaForCustomer === 'function') ? `<button type="button" class="btn btn-outline" style="flex:1; border-color:#ec4899; color:#ec4899;" onclick="window.skmOpenSalonFormulaForCustomer('${esc(nm)}','${esc(ph)}')">📋 រូបមន្តសាឡន</button>` : ''}
            </div>
            <div style="font-size:13px; font-weight:900; margin-top:4px;">📜 ប្រវត្តិវិក្កយបត្រ (${invs.length})</div>
            <div style="display:flex; flex-direction:column; gap:7px;">${histHtml}</div>
        `;
        document.getElementById('skmCustDetailDrawerBg').classList.add('open');
    };

    window.skmRepeatCustomerLastOrder = function (invId, custName, custPhone) {
        const inv = (window.invoices || []).find(i => i && String(i.id || i.invoiceNo) === String(invId));
        if (!inv || !Array.isArray(inv.items) || !inv.items.length) return toast('⚠️ រកមិនឃើញមុខទំនិញក្នុងវិក្កយបត្រមុនទេ!', true);
        let added = 0;
        inv.items.forEach(it => {
            if (!it || !it.id) return;
            const baseId = String(it.id).split('__VAR__')[0].replace(/__BUNDLE$/, '');
            const q = Math.max(1, parseInt(it.cartQty || it.qty) || 1);
            for (let k = 0; k < q; k++) {
                if (typeof window.addToCart === 'function') { window.addToCart(baseId); added++; }
            }
        });
        const nEl = document.getElementById('posCustomerName');
        const pEl = document.getElementById('posCustomerPhone');
        if (nEl && custName) nEl.value = custName;
        if (pEl && custPhone) pEl.value = custPhone;
        document.getElementById('skmCustDetailDrawerBg')?.classList.remove('open');
        const posNav = document.getElementById('nav-pos');
        if (typeof window.switchTab === 'function') window.switchTab('pos', '🛒 ប្រព័ន្ធលក់ (Point of Sale)', posNav);
        toast(`🔁 បានបញ្ចូលទំនិញលើកមុន (${added} ឯកតា) ចូលកន្ត្រក POS រួចរាល់!`);
    };

    function enhanceCustomersTab() {
        const tab = document.getElementById('tab-customers');
        if (!tab) return;
        const toolbar = tab.querySelector('.toolbar');
        if (toolbar && !document.getElementById('skmCustFilterBar')) {
            const bar = document.createElement('div');
            bar.id = 'skmCustFilterBar';
            bar.className = 'skm-cust-filters';
            bar.innerHTML = `
                <button type="button" class="skm-cf-pill active" data-cf="all" onclick="window.skmFilterCustomerRows('all')">👥 ទាំងអស់</button>
                <button type="button" class="skm-cf-pill" data-cf="vip" onclick="window.skmFilterCustomerRows('vip')">👑 VIP (≥ $100)</button>
                <button type="button" class="skm-cf-pill" data-cf="debt" onclick="window.skmFilterCustomerRows('debt')">⏳ មានជំពាក់</button>
            `;
            toolbar.after(bar);
        }
        const tbody = document.getElementById('customerTable');
        if (!tbody) return;
        tbody.querySelectorAll('tr').forEach(tr => {
            if (tr.dataset.skmCustDrawerBound) return;
            const tds = tr.querySelectorAll('td');
            if (tds.length < 4) return;
            tr.dataset.skmCustDrawerBound = '1';
            const nm = (tds[0].textContent || '').trim();
            const ph = (tds[1].textContent || '').trim();
            tds[0].style.cursor = 'pointer';
            tds[0].style.textDecoration = 'underline';
            tds[0].title = 'ចុចដើម្បីមើលផ្ទាំងព័ត៌មានលម្អិត & ទិញដូចលើកមុន';
            tds[0].addEventListener('click', () => window.skmOpenCustomerDrawer(nm, ph));
        });
        window.skmFilterCustomerRows(activeCustFilter);
    }

    window.skmFilterCustomerRows = function (mode) {
        activeCustFilter = mode;
        document.querySelectorAll('#skmCustFilterBar .skm-cf-pill').forEach(b => b.classList.toggle('active', b.getAttribute('data-cf') === mode));
        const tbody = document.getElementById('customerTable');
        if (!tbody) return;
        tbody.querySelectorAll('tr').forEach(tr => {
            const tds = tr.querySelectorAll('td');
            if (tds.length < 4) return;
            const paid = parseFloat((tds[2].textContent || '').replace(/[^0-9.-]/g, '')) || 0;
            const debt = parseFloat((tds[3].textContent || '').replace(/[^0-9.-]/g, '')) || 0;
            let show = true;
            if (mode === 'vip') show = paid >= 100;
            else if (mode === 'debt') show = debt > 0.005;
            tr.style.display = show ? '' : 'none';
        });
    };

    // =========================================================================
    // 9. RECEIPT STUDIO (3 TEMPLATES + 2-COPY) & PARTIAL RETURN / EXCHANGE
    // =========================================================================
    window.__skmReceiptTemplate = 'classic'; // 'classic' | 'compact' | 'detailed'
    window.__skmReceiptTwoCopies = false;

    function mountReceiptStudioBar() {
        const cap = document.getElementById('invoiceCaptureArea');
        if (!cap || document.getElementById('skmReceiptStudioBar')) return;
        const bar = document.createElement('div');
        bar.id = 'skmReceiptStudioBar';
        bar.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; background:#1e293b; color:#f8fafc; padding:8px 12px; border-radius:10px; margin-bottom:10px; font-size:12px;';
        bar.innerHTML = `
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <span style="font-weight:800; color:#94a3b8;">🎨 ម៉ូដ៖</span>
                <select id="skmReceiptTplSel" class="form-control" style="width:auto; height:30px; padding:2px 8px; font-size:12px; background:#0f172a; color:#fff; border-color:#475569;" onchange="window.skmSetReceiptTemplate(this.value)">
                    <option value="classic">Classic (ស្តង់ដារ)</option>
                    <option value="compact">Compact (សន្សំក្រដាស)</option>
                    <option value="detailed">Detailed (លម្អិត)</option>
                </select>
                <label style="display:inline-flex; align-items:center; gap:5px; cursor:pointer; font-weight:800; margin:0 4px;">
                    <input type="checkbox" id="skmReceipt2CopyChk" style="width:15px; height:15px; accent-color:#10b981;" onchange="window.__skmReceiptTwoCopies = this.checked;">
                    <span>🖨️ ២ សន្លឹក</span>
                </label>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button type="button" class="btn btn-outline" style="padding:4px 9px; font-size:11.5px; border-color:#f59e0b; color:#fbbf24;" onclick="window.skmOpenPartialReturnModal()">↩️ ដូរ/សងទំនិញ</button>
                <button type="button" class="btn btn-outline" style="padding:4px 9px; font-size:11.5px; border-color:#38bdf8; color:#38bdf8;" onclick="window.skmSendCurrentInvoiceToTelegram()">📲 Telegram</button>
            </div>
        `;
        cap.before(bar);
    }

    window.skmSetReceiptTemplate = function (tpl) {
        window.__skmReceiptTemplate = tpl || 'classic';
        const cap = document.getElementById('invoiceCaptureArea');
        if (cap) {
            cap.style.lineHeight = tpl === 'compact' ? '1.18' : (tpl === 'detailed' ? '1.55' : '1.4');
            cap.style.fontSize = tpl === 'compact' ? '11px' : (tpl === 'detailed' ? '13.5px' : '');
        }
    };

    window.skmSendCurrentInvoiceToTelegram = async function () {
        const inv = typeof window._skmFindCurrentViewingInvoice === 'function' ? window._skmFindCurrentViewingInvoice() : null;
        if (!inv) return toast('⚠️ រកមិនឃើញវិក្កយបត្រទេ!', true);
        const sys = getSys();
        const tok = (sys.orderTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
        const cid = (sys.orderTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
        if (!tok || !cid) return toast('⚠️ សូមកំណត់ Telegram Bot Token & Chat ID ជាមុនសិន!', true);
        const lines = [
            `🧾 <b>វិក្កយបត្រ ${esc(inv.id || inv.invoiceNo)}</b>`,
            `🏪 ${esc(window.shopName || getBranch())} • 📅 ${esc(inv.date || '')}`,
            `👤 អតិថិជន៖ ${esc(inv.customerName || inv.customer || 'ទូទៅ')}`,
            '──────────',
            ...(inv.items || []).map((it, idx) => `${idx + 1}. ${esc(it.name)} × ${it.cartQty || it.qty || 1} = ${fM((parseFloat(it.price) || 0) * (parseFloat(it.cartQty || it.qty) || 1))}`),
            '──────────',
            `💰 <b>សរុប៖ ${fM(inv.totalAmount || inv.total)}</b>`
        ];
        try {
            const res = await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: cid, text: lines.join('\n'), parse_mode: 'HTML' })
            });
            const j = await res.json();
            if (j.ok) toast('📲 បានផ្ញើវិក្កយបត្រចូល Telegram ជោគជ័យ!');
            else toast('❌ Telegram Error: ' + (j.description || 'Failed'), true);
        } catch (err) { toast('❌ Error: ' + err.message, true); }
    };

    // Partial Return / Exchange Modal (Per-Item Restock + Invoice Update + Audit + Telegram Alert)
    window.skmOpenPartialReturnModal = function () {
        const inv = typeof window._skmFindCurrentViewingInvoice === 'function' ? window._skmFindCurrentViewingInvoice() : null;
        if (!inv || !Array.isArray(inv.items) || !inv.items.length) return toast('⚠️ វិក្កយបត្រនេះគ្មានទំនិញសម្រាប់សងវិញទេ!', true);

        const openFlow = () => {
            let modal = document.getElementById('skmPartialReturnModal');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'skmPartialReturnModal';
                modal.className = 'modal-overlay';
                modal.style.zIndex = '100250';
                modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
                document.body.appendChild(modal);
            }
            const rows = inv.items.map((it, idx) => {
                const maxQ = Math.max(1, parseFloat(it.cartQty !== undefined ? it.cartQty : it.qty) || 1);
                return `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; border-radius:9px; background:rgba(148,163,184,0.08); border:1px solid var(--border);">
                    <div style="flex:1; min-width:0;">
                        <div style="font-size:13px; font-weight:800;">${esc(it.name)}</div>
                        <div style="font-size:11.5px; color:var(--text-muted);">ទិញ៖ ${maxQ} × ${fM(it.price)}</div>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px;">
                        <span style="font-size:11.5px;">សងវិញ៖</span>
                        <input type="number" class="form-control skm-ret-qty" data-idx="${idx}" min="0" max="${maxQ}" value="0" style="width:68px; height:34px; text-align:center; font-weight:900;">
                    </div>
                </div>`;
            }).join('');

            modal.innerHTML = `
                <div class="modal" style="max-width:520px; width:95%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px; color:#f59e0b;">↩️ ដូរ / សងប្រាក់តាមមុខទំនិញ (${esc(inv.id || inv.invoiceNo)})</h2>
                        <button type="button" class="btn-outline" style="border:none; font-size:19px;" onclick="document.getElementById('skmPartialReturnModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:10px;">
                        <div style="font-size:12px; color:var(--text-muted);">វាយចំនួនទំនិញដែលភ្ញៀវសុំសង/ដូរ — ប្រព័ន្ធនឹងបូកស្តុកចូលវិញអូតូ កាត់ចំណូលវិក្កយបត្រ និងផ្ញើដំណឹងទៅ Telegram ម្ចាស់ហាង។</div>
                        <div style="display:flex; flex-direction:column; gap:7px; max-height:260px; overflow-y:auto;">${rows}</div>
                        <input type="text" id="skmReturnReasonInp" class="form-control" placeholder="មូលហេតុដូរ/សង (ឧ. ភ្ញៀវដូរទំហំ / ខុសមុខ)...">
                    </div>
                    <div class="modal-footer">
                        <button type="button" class="btn btn-outline" onclick="document.getElementById('skmPartialReturnModal').style.display='none'">បោះបង់</button>
                        <button type="button" class="btn btn-warning" onclick="window.skmConfirmPartialReturn('${esc(inv.id || inv.invoiceNo)}')">✅ បញ្ជាក់ការសង &amp; បូកស្តុកវិញ</button>
                    </div>
                </div>
            `;
            modal.style.display = 'flex';
        };

        // Respect Delete PIN Guard if enabled
        if (getPF().deletePinGuard && window.currentRole !== 'admin') {
            const pin = prompt('🔑 បញ្ចូលលេខកូដសម្ងាត់ (Delete PIN) ដើម្បីដូរ/សងទំនិញ៖');
            const expected = (getSys().deleteActionPassword || '').trim();
            if (!pin || (expected && pin.trim() !== expected)) return toast('❌ លេខកូដ PIN មិនត្រឹមត្រូវទេ!', true);
        }
        openFlow();
    };

    window.skmConfirmPartialReturn = async function (invId) {
        const inv = (window.invoices || []).find(i => i && String(i.id || i.invoiceNo) === String(invId));
        if (!inv) return;
        const reason = (document.getElementById('skmReturnReasonInp')?.value || '').trim() || 'ដូរ/សងទំនិញ';
        const returnedSummary = [];
        let refundUsd = 0;
        const touchedProducts = [];

        document.querySelectorAll('#skmPartialReturnModal .skm-ret-qty').forEach(inp => {
            const idx = parseInt(inp.getAttribute('data-idx'), 10);
            const rQty = Math.max(0, parseFloat(inp.value) || 0);
            const item = inv.items[idx];
            if (!item || rQty <= 0) return;
            const curQ = parseFloat(item.cartQty !== undefined ? item.cartQty : item.qty) || 1;
            const take = Math.min(curQ, rQty);
            const lineRefund = take * (parseFloat(item.price) || 0);
            refundUsd += lineRefund;
            returnedSummary.push(`${item.name} × ${take} (${fM(lineRefund)})`);

            if (item.cartQty !== undefined) item.cartQty = Math.max(0, curQ - take);
            item.qty = Math.max(0, curQ - take);

            if (typeof window.skmApplyItemStockDelta === 'function') {
                const res = window.skmApplyItemStockDelta(item, take);
                if (res && res.parent) touchedProducts.push(res.parent);
            }
        });

        if (!returnedSummary.length) return toast('⚠️ សូមវាយចំនួនទំនិញត្រូវសងយ៉ាងតិច ១!', true);

        inv.items = inv.items.filter(it => it && (parseFloat(it.cartQty !== undefined ? it.cartQty : it.qty) || 0) > 0);
        const rate = parseFloat(inv.rate || window.cartRate || 4000) || 4000;
        inv.totalAmount = Math.max(0, Number(((parseFloat(inv.totalAmount || inv.total || 0) || 0) - refundUsd).toFixed(2)));
        inv.total = inv.totalAmount;
        inv.totalRiel = Math.round(inv.totalAmount * rate);
        inv.note = [inv.note || '', `[↩️ សងវិញ ${fM(refundUsd)}: ${reason}]`].filter(Boolean).join(' ');
        if (inv.items.length === 0) inv.status = 'refunded';

        // Persist locally & to Supabase
        try {
            localStorage.setItem(window.getBranchKey('invoices_pro'), JSON.stringify(window.invoices));
            localStorage.setItem(window.getBranchKey('inv_pro'), JSON.stringify(window.inventory));
        } catch (_) {}

        if (touchedProducts.length && typeof window.skmSyncProductsToCloud === 'function') {
            await window.skmSyncProductsToCloud(touchedProducts);
        }
        if (window.supabaseClient && navigator.onLine) {
            try {
                await window.supabaseClient.from('pos_orders').update({
                    total_amount: inv.totalAmount,
                    paid_amount: inv.status === 'paid' ? inv.totalAmount : (inv.paidUsd || 0),
                    status: inv.status,
                    order_data: inv.items,
                    note: inv.note
                }).eq('id', String(inv.id || inv.invoiceNo)).eq('branch_id', getBranch());
            } catch (_) {}
        }
        if (typeof window.logAction === 'function') {
            window.logAction('update', `វិក្កយបត្រ ${inv.id || inv.invoiceNo}`, 0, `↩️ សងប្រាក់ ${fM(refundUsd)} (${returnedSummary.join(', ')}) — ${reason}`, window.activeUser);
        }
        window.skmSendAntiFraudAlert('ការដូរ / សងប្រាក់ទំនិញ (Partial Return)', [
            `🧾 វិក្កយបត្រ៖ <b>${esc(inv.id || inv.invoiceNo)}</b>`,
            `↩️ មុខទំនិញសង៖ ${esc(returnedSummary.join(', '))}`,
            `💸 ទឹកប្រាក់សងវិញ៖ <b>${fM(refundUsd)}</b>`,
            `📝 មូលហេតុ៖ ${esc(reason)}`
        ]);

        if (window.SKM && window.SKM.dailySummary && typeof window.SKM.dailySummary.syncCompleteLiveDays === 'function') {
            window.SKM.dailySummary.syncCompleteLiveDays();
        }
        document.getElementById('skmPartialReturnModal').style.display = 'none';
        if (typeof window.renderUnpaid === 'function') window.renderUnpaid();
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        if (typeof window._skmRenderViewInvoiceModalPreview === 'function') window._skmRenderViewInvoiceModalPreview();
        toast(`✅ សងទំនិញ ${fM(refundUsd)} & បូកស្តុកចូលវិញជោគជ័យ!`);
    };

    // =========================================================================
    // 10. BOOT & HOOKS (Zero-Lag Lifecycle)
    // =========================================================================
    function bootUltimateSuite() {
        installCheckoutHooks();
        mountShortcutAndStatusPills();
        mountReceiptStudioBar();
        renderPinnedTopItemsBar();
        renderDashboardAnalyticsPro();
        enhanceInventoryCards();
        enhanceCustomersTab();

        if (typeof window.renderDashboard === 'function' && !window.renderDashboard.__skmUltHooked) {
            const origD = window.renderDashboard;
            window.renderDashboard = function () {
                const r = origD.apply(this, arguments);
                try { renderDashboardAnalyticsPro(); } catch (_) {}
                return r;
            };
            window.renderDashboard.__skmUltHooked = true;
        }
        if (typeof window.renderInventory === 'function' && !window.renderInventory.__skmUltHooked) {
            const origI = window.renderInventory;
            window.renderInventory = function () {
                const r = origI.apply(this, arguments);
                setTimeout(enhanceInventoryCards, 40);
                return r;
            };
            window.renderInventory.__skmUltHooked = true;
        }
        if (typeof window.renderCustomers === 'function' && !window.renderCustomers.__skmUltHooked) {
            const origC = window.renderCustomers;
            window.renderCustomers = function () {
                const r = origC.apply(this, arguments);
                setTimeout(enhanceCustomersTab, 40);
                return r;
            };
            window.renderCustomers.__skmUltHooked = true;
        }
        if (typeof window.renderPOSProducts === 'function' && !window.renderPOSProducts.__skmUltHooked) {
            const origP = window.renderPOSProducts;
            window.renderPOSProducts = function () {
                const r = origP.apply(this, arguments);
                renderPinnedTopItemsBar();
                return r;
            };
            window.renderPOSProducts.__skmUltHooked = true;
        }
        if (typeof window.reprintInvoice === 'function' && !window.reprintInvoice.__skmTwoCopyHooked) {
            const origRep = window.reprintInvoice;
            window.reprintInvoice = async function () {
                await origRep.apply(this, arguments);
                if (window.__skmReceiptTwoCopies) {
                    setTimeout(() => origRep.apply(this, arguments), 1200);
                }
            };
            window.reprintInvoice.__skmTwoCopyHooked = true;
        }

        window.addEventListener('online', updateLivePills);
        window.addEventListener('offline', updateLivePills);
        setInterval(updateLivePills, 15000);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(bootUltimateSuite, 350));
    else setTimeout(bootUltimateSuite, 350);
    window.addEventListener('load', () => setTimeout(bootUltimateSuite, 600));
})();
