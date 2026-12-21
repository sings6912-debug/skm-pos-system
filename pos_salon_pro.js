/**
 * ============================================================================
 * SKM INTEGRATE POS — SALON & SPA PRO MODULE v12.60 (Strictly Opt-In / Default OFF)
 * Lazy-loaded ONLY when Admin Settings -> Tab 9 -> pfSalonPro === true
 * 0 KB & 0 Supabase Egress on non-Salon branches!
 *
 * Included 7 Pro Salon Features:
 *  1. 👩‍🎨 Stylist Assignment per Cart Item + Commission (% / $) & Tip Split Report
 *  2. 🎟️ Treatment Package Wallet (e.g., 10x Facial — Redeem $0 while crediting Stylist!)
 *  3. 📋 Client Beauty Formula Card (Hair color recipe, Skin type, Allergies, Preferred Stylist)
 *  4. 📅 Stylist Appointment Calendar + Deposit + 21–30 Day Rebooking Reminders
 *  5. 🧴 Backbar Consumables Auto-Deduction (Link Services -> Stock Items deducted on Checkout)
 *  6. 💺 Chair / Spa Room Live Timer + Walk-in Queue
 *  7. 🖥️ Salon VIP Display Integration (Stylist + Package Balance + 1-5 ★ Customer Ratings)
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_SALON_PRO_LOADED__) return;
    window.__SKM_SALON_PRO_LOADED__ = true;

    const getBranch = () => (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    const getStoreKey = () => `ks2_${getBranch()}_salon_pro_v1`;
    const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const fM = (n) => (typeof window.fMoney === 'function' ? window.fMoney(n) : ('$' + (parseFloat(n) || 0).toFixed(2)));
    const toast = (msg, err = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, Boolean(err));
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };

    function getDefaultSalonData() {
        return {
            stylists: [
                { id: 'STY_1', name: 'ជាង ស្រីនាថ', role: 'Hair Stylist', commType: 'percent', commVal: 20 },
                { id: 'STY_2', name: 'ជាង មករា', role: 'Color & Spa', commType: 'percent', commVal: 20 },
                { id: 'STY_3', name: 'ជាង លីណា', role: 'Nail Artist', commType: 'fixed', commVal: 1.5 }
            ],
            packages: [],       // [{ id, custName, custPhone, pkgName, totalSessions, usedSessions, priceUsd, createdAt, stylistCommUsd }]
            formulas: {},       // { [custKey]: { custName, custPhone, colorRecipe, skinType, allergies, prefStylist, notes, updatedAt } }
            appointments: [],   // [{ id, date, time, custName, custPhone, stylistId, serviceName, depositUsd, status, createdAt }]
            backbarLinks: [],   // [{ serviceId, serviceName, stockId, stockName, deductQty }]
            chairs: [
                { id: 'CH_1', name: 'កៅអី ១', status: 'free', custName: '', stylistName: '', durationMin: 30, startedAt: 0 },
                { id: 'CH_2', name: 'កៅអី ២', status: 'free', custName: '', stylistName: '', durationMin: 45, startedAt: 0 },
                { id: 'CH_3', name: 'បន្ទប់ VIP ស្ប៉ា', status: 'free', custName: '', stylistName: '', durationMin: 60, startedAt: 0 }
            ],
            queue: [],          // [{ id, custName, service, joinedAt }]
            commLogs: [],       // [{ id, ts, date, invoiceId, stylistId, stylistName, itemName, saleUsd, commUsd, tipUsd, isPackageRedeem }]
            ratings: []         // [{ ts, stars, invoiceId, customerName }]
        };
    }

    function loadSalonData() {
        try {
            const raw = localStorage.getItem(getStoreKey());
            if (raw) {
                const parsed = JSON.parse(raw);
                return Object.assign(getDefaultSalonData(), parsed || {});
            }
        } catch (_) {}
        const cloud = (window.sysSettings && window.sysSettings.salonProData) ? window.sysSettings.salonProData : null;
        if (cloud && typeof cloud === 'object') return Object.assign(getDefaultSalonData(), cloud);
        return getDefaultSalonData();
    }

    function saveSalonData(data) {
        try {
            localStorage.setItem(getStoreKey(), JSON.stringify(data));
            if (!window.sysSettings) window.sysSettings = {};
            window.sysSettings.salonProData = data;
            localStorage.setItem(`ks2_${getBranch()}_sys_settings`, JSON.stringify(window.sysSettings));
            if (typeof window.saveData === 'function') Promise.resolve(window.saveData(window.userAccounts)).catch(() => {});
        } catch (_) {}
    }

    let salonTab = 'chairs';
    let chairTimerInt = null;

    // =========================================================================
    // 1. POS CART STYLIST PICKER & TIP INPUT (Per-Item Stylist Assignment)
    // =========================================================================
    function renderCartStylistControls() {
        const cartBox = document.getElementById('cartItems');
        if (!cartBox || !Array.isArray(window.cart) || !window.cart.length) return;
        const data = loadSalonData();
        const rows = cartBox.querySelectorAll('.cart-item');
        rows.forEach((rowEl, idx) => {
            const item = window.cart[idx];
            if (!item || rowEl.querySelector('.skm-salon-sty-row')) return;
            const wrap = document.createElement('div');
            wrap.className = 'skm-salon-sty-row';
            wrap.style.cssText = 'width:100%; display:flex; gap:5px; align-items:center; margin-top:6px; padding-top:5px; border-top:1px dotted rgba(236,72,153,0.35);';
            const opts = `<option value="">💇‍♀️ -- រើសជាងធ្វើ --</option>` +
                data.stylists.map(s => `<option value="${esc(s.id)}" ${item.stylistId === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
            wrap.innerHTML = `
                <select class="form-control" style="flex:1.4; height:28px; padding:2px 6px; font-size:11.5px; border-color:#ec4899;" onchange="window.skmSetCartItemStylist(${idx}, this.value)">${opts}</select>
                <input type="number" step="0.5" min="0" class="form-control" placeholder="Tip $" value="${item.tipUsd || ''}" title="ប្រាក់ធីបជូនជាង ($)" style="width:68px; height:28px; padding:2px 6px; font-size:11.5px; text-align:center;" onchange="window.skmSetCartItemTip(${idx}, this.value)">
            `;
            rowEl.style.flexWrap = 'wrap';
            rowEl.appendChild(wrap);
        });
    }

    window.skmSetCartItemStylist = function (idx, stylistId) {
        if (!window.cart || !window.cart[idx]) return;
        const data = loadSalonData();
        const sty = data.stylists.find(s => s.id === stylistId);
        window.cart[idx].stylistId = sty ? sty.id : '';
        window.cart[idx].stylistName = sty ? sty.name : '';
        if (typeof window.renderCart === 'function') window.renderCart();
    };

    window.skmSetCartItemTip = function (idx, val) {
        if (!window.cart || !window.cart[idx]) return;
        window.cart[idx].tipUsd = Math.max(0, parseFloat(val) || 0);
    };

    // Hook checkout to log Stylist Commissions, Tips & Backbar Stock Auto-Deduction!
    function hookSalonCheckout() {
        if (typeof window.checkout !== 'function' || window.checkout.__skmSalonHooked) return;
        const origCheckout = window.checkout;
        window.checkout = function (status) {
            const cartSnapshot = (window.cart || []).map(x => ({ ...x }));
            const res = origCheckout.apply(this, arguments);
            if (status === 'paid' && cartSnapshot.length) {
                try {
                    const data = loadSalonData();
                    const lastInv = (window.invoices && window.invoices[0]) ? window.invoices[0] : null;
                    const invId = lastInv ? (lastInv.id || lastInv.invoiceNo) : ('INV-' + Date.now());
                    const touchedStocks = [];

                    cartSnapshot.forEach(it => {
                        const qty = parseFloat(it.cartQty || it.qty) || 1;
                        const lineUsd = (parseFloat(it.price) || 0) * qty;
                        if (it.stylistId) {
                            const sty = data.stylists.find(s => s.id === it.stylistId);
                            if (sty) {
                                const baseComm = it.isPackageRedeem
                                    ? (parseFloat(it.packageStylistCommUsd) || 1.5) * qty
                                    : (sty.commType === 'fixed' ? (parseFloat(sty.commVal) || 0) * qty : (lineUsd * (parseFloat(sty.commVal) || 0) / 100));
                                data.commLogs.unshift({
                                    id: 'COM_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
                                    ts: Date.now(),
                                    date: new Date().toLocaleDateString('km-KH'),
                                    invoiceId: invId,
                                    stylistId: sty.id,
                                    stylistName: sty.name,
                                    itemName: it.name,
                                    saleUsd: Number(lineUsd.toFixed(2)),
                                    commUsd: Number(baseComm.toFixed(2)),
                                    tipUsd: Number((parseFloat(it.tipUsd) || 0).toFixed(2)),
                                    isPackageRedeem: Boolean(it.isPackageRedeem)
                                });
                            }
                        }
                        // Backbar Consumable Auto-Deduction
                        const baseId = String(it.id || '').split('__VAR__')[0];
                        data.backbarLinks.filter(lk => String(lk.serviceId) === baseId).forEach(lk => {
                            const prod = (window.inventory || []).find(p => p && String(p.id) === String(lk.stockId));
                            if (prod) {
                                const ded = (parseFloat(lk.deductQty) || 1) * qty;
                                prod.qty = Math.max(0, (parseFloat(prod.qty) || 0) - ded);
                                touchedStocks.push(prod);
                            }
                        });
                    });

                    if (data.commLogs.length > 500) data.commLogs = data.commLogs.slice(0, 500);
                    saveSalonData(data);
                    if (touchedStocks.length) {
                        localStorage.setItem(window.getBranchKey('inv_pro'), JSON.stringify(window.inventory));
                        if (typeof window.skmSyncProductsToCloud === 'function') window.skmSyncProductsToCloud(touchedStocks);
                    }
                } catch (err) { console.warn('Salon checkout hook:', err); }
            }
            return res;
        };
        window.checkout.__skmSalonHooked = true;
    }

    // =========================================================================
    // 2. SALON & SPA PRO MASTER MODAL (6 CLEAN TABS)
    // =========================================================================
    window.openSalonProModal = function (initialTab = 'chairs') {
        salonTab = initialTab || 'chairs';
        let modal = document.getElementById('skmSalonProModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmSalonProModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '100180';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:920px; width:96%;">
                    <div class="modal-header" style="background:linear-gradient(135deg,rgba(236,72,153,0.14),rgba(139,92,246,0.12));">
                        <h2 style="font-size:18px; color:#ec4899;">💇‍♀️ មជ្ឈមណ្ឌល សាឡន &amp; ស្ប៉ា Pro (SKM Salon Studio)</h2>
                        <button type="button" class="btn-outline" style="border:none; font-size:20px;" onclick="document.getElementById('skmSalonProModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:78vh; overflow-y:auto;">
                        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:14px;" id="skmSalonTabsBar">
                            <button type="button" class="btn btn-outline" data-st="chairs" onclick="window.switchSalonProTab('chairs')">💺 កៅអី &amp; ជួរចាំ</button>
                            <button type="button" class="btn btn-outline" data-st="packages" onclick="window.switchSalonProTab('packages')">🎟️ កញ្ចប់កាត់តាមដង</button>
                            <button type="button" class="btn btn-outline" data-st="appointments" onclick="window.switchSalonProTab('appointments')">📅 កក់ម៉ោង &amp; រំលឹក</button>
                            <button type="button" class="btn btn-outline" data-st="formulas" onclick="window.switchSalonProTab('formulas')">📋 រូបមន្តភ្ញៀវ</button>
                            <button type="button" class="btn btn-outline" data-st="stylists" onclick="window.switchSalonProTab('stylists')">👩‍🎨 ជាង &amp; កម្រៃជើងសា</button>
                            <button type="button" class="btn btn-outline" data-st="backbar" onclick="window.switchSalonProTab('backbar')">🧴 ស្តុកថ្នាំប្រើក្នុងហាង</button>
                        </div>
                        <div id="skmSalonTabContent"></div>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        }
        modal.style.display = 'flex';
        window.switchSalonProTab(salonTab);
    };

    window.switchSalonProTab = function (tab) {
        salonTab = tab;
        document.querySelectorAll('#skmSalonTabsBar button').forEach(b => {
            const on = b.getAttribute('data-st') === tab;
            b.className = on ? 'btn btn-primary' : 'btn btn-outline';
            if (on) { b.style.background = '#ec4899'; b.style.borderColor = '#ec4899'; }
            else { b.style.background = ''; b.style.borderColor = ''; }
        });
        clearInterval(chairTimerInt);
        renderSalonTabBody();
        if (tab === 'chairs') chairTimerInt = setInterval(updateChairTimerText, 1000);
    };

    function updateChairTimerText() {
        const data = loadSalonData();
        data.chairs.forEach(ch => {
            const el = document.getElementById(`skmChairTimer_${ch.id}`);
            if (!el || ch.status !== 'busy' || !ch.startedAt) return;
            const elapsedSec = Math.floor((Date.now() - ch.startedAt) / 1000);
            const targetSec = (ch.durationMin || 30) * 60;
            const rem = targetSec - elapsedSec;
            const mm = Math.floor(Math.abs(rem) / 60);
            const ss = String(Math.abs(rem) % 60).padStart(2, '0');
            if (rem <= 0) {
                el.textContent = `⏰ លើសម៉ោង +${mm}:${ss}`;
                el.style.color = '#ef4444';
            } else {
                el.textContent = `⏱️ សល់ ${mm}:${ss}`;
                el.style.color = rem <= 300 ? '#f59e0b' : '#10b981';
            }
        });
    }

    function renderSalonTabBody() {
        const box = document.getElementById('skmSalonTabContent');
        if (!box) return;
        const data = loadSalonData();

        if (salonTab === 'chairs') {
            const styOpts = data.stylists.map(s => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('');
            box.innerHTML = `
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:12px; margin-bottom:18px;">
                    ${data.chairs.map((ch, idx) => `
                        <div style="padding:14px; border-radius:14px; border:1.5px solid ${ch.status === 'busy' ? '#ec4899' : '#10b981'}; background:${ch.status === 'busy' ? 'rgba(236,72,153,0.08)' : 'rgba(16,185,129,0.06)'};">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                                <strong style="font-size:15px;">💺 ${esc(ch.name)}</strong>
                                <span class="badge ${ch.status === 'busy' ? 'badge-unpaid' : 'badge-paid'}">${ch.status === 'busy' ? 'កំពុងធ្វើ' : 'ទំនេរ'}</span>
                            </div>
                            ${ch.status === 'busy' ? `
                                <div style="font-size:13px; font-weight:800;">👤 ${esc(ch.custName || 'ភ្ញៀវទូទៅ')}</div>
                                <div style="font-size:12px; color:var(--text-muted);">💇‍♀️ ${esc(ch.stylistName || '-')} • ${ch.durationMin} នាទី</div>
                                <div id="skmChairTimer_${ch.id}" style="font-size:18px; font-weight:900; margin:8px 0; color:#10b981;">⏱️ កំពុងរាប់...</div>
                                <button type="button" class="btn btn-success" style="width:100%; padding:7px;" onclick="window.skmFinishChair(${idx})">✅ រួចរាល់ (ទំនេរវិញ)</button>
                            ` : `
                                <input id="chCust_${idx}" class="form-control" placeholder="ឈ្មោះភ្ញៀវ..." style="height:34px; font-size:12.5px; margin-bottom:6px;">
                                <div style="display:flex; gap:5px; margin-bottom:8px;">
                                    <select id="chSty_${idx}" class="form-control" style="flex:1; height:34px; font-size:12px;">${styOpts}</select>
                                    <input id="chMin_${idx}" type="number" class="form-control" value="${ch.durationMin || 30}" min="5" style="width:66px; height:34px; font-size:12px; text-align:center;" title="នាទី">
                                </div>
                                <button type="button" class="btn btn-primary" style="width:100%; padding:7px; background:#ec4899;" onclick="window.skmStartChair(${idx})">▶ ចាប់ផ្តើមរាប់ម៉ោង</button>
                            `}
                        </div>
                    `).join('')}
                </div>
                <div style="padding:14px; border-radius:12px; border:1px dashed var(--border); background:rgba(148,163,184,0.06);">
                    <div style="font-weight:900; font-size:14px; margin-bottom:8px;">⏳ ជួរភ្ញៀវអង្គុយចាំ (Walk-in Queue: ${data.queue.length})</div>
                    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
                        <input id="salQName" class="form-control" placeholder="ឈ្មោះភ្ញៀវចាំ..." style="flex:1; min-width:140px;">
                        <input id="salQSvc" class="form-control" placeholder="សេវាកម្ម (ឧ. កាត់សក់ / ធ្វើក្រចក)" style="flex:1; min-width:140px;">
                        <button type="button" class="btn btn-success" onclick="window.skmAddWalkinQueue()">➕ ចូលជួរ</button>
                    </div>
                    ${data.queue.map((q, i) => `<div style="display:flex; justify-content:space-between; align-items:center; padding:7px 10px; border-radius:8px; background:var(--bg-card); margin-bottom:5px; border:1px solid var(--border);">
                        <span><b>#${i + 1} ${esc(q.custName)}</b> — ${esc(q.service || 'ទូទៅ')} <small style="opacity:0.7;">(${new Date(q.joinedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })})</small></span>
                        <button type="button" class="btn btn-danger" style="padding:4px 9px; font-size:11px;" onclick="window.skmRemoveWalkinQueue(${i})">ហៅចូលរួច ✓</button>
                    </div>`).join('') || '<div style="font-size:12px; color:var(--text-muted);">គ្មានភ្ញៀវអង្គុយចាំទេ</div>'}
                </div>
            `;
            updateChairTimerText();
        } else if (salonTab === 'packages') {
            box.innerHTML = `
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:8px; padding:12px; border-radius:12px; background:rgba(139,92,246,0.08); border:1px dashed #8b5cf6; margin-bottom:14px;">
                    <input id="pkgCustName" class="form-control" placeholder="ឈ្មោះភ្ញៀវ *">
                    <input id="pkgCustPhone" class="form-control" placeholder="ទូរស័ព្ទភ្ញៀវ">
                    <input id="pkgTitle" class="form-control" placeholder="ឈ្មោះកញ្ចប់ (ឧ. ម៉ាស្សាមុខ) *">
                    <input id="pkgSessions" type="number" class="form-control" value="10" min="1" placeholder="ចំនួនដង">
                    <input id="pkgPrice" type="number" step="0.5" class="form-control" value="100" placeholder="តម្លៃកញ្ចប់ ($)">
                    <input id="pkgStyComm" type="number" step="0.5" class="form-control" value="2" placeholder="កម្រៃជាង/ដង ($)">
                    <button type="button" class="btn btn-success" onclick="window.skmCreateSalonPackage()">➕ បង្កើតកញ្ចប់</button>
                </div>
                <div class="table-responsive">
                    <table style="font-size:13px;">
                        <thead><tr><th>អតិថិជន</th><th>ឈ្មោះកញ្ចប់</th><th style="text-align:center;">នៅសល់</th><th style="text-align:right;">សកម្មភាព</th></tr></thead>
                        <tbody>
                            ${data.packages.map((pk, idx) => {
                                const rem = Math.max(0, (pk.totalSessions || 0) - (pk.usedSessions || 0));
                                return `<tr>
                                    <td><b>${esc(pk.custName)}</b><br><small style="color:var(--text-muted);">${esc(pk.custPhone || '-')}</small></td>
                                    <td><b>${esc(pk.pkgName)}</b><br><small style="color:var(--text-muted);">តម្លៃ ${fM(pk.priceUsd)} • កម្រៃជាង ${fM(pk.stylistCommUsd)}/ដង</small></td>
                                    <td style="text-align:center;"><span class="badge ${rem > 0 ? 'badge-paid' : 'badge-unpaid'}" style="font-size:13px;">${rem} / ${pk.totalSessions} ដង</span></td>
                                    <td style="text-align:right; white-space:nowrap;">
                                        ${rem > 0 ? `<button type="button" class="btn btn-primary" style="padding:5px 10px; font-size:11.5px; background:#8b5cf6;" onclick="window.skmRedeemSalonPackage(${idx})">🎟️ កាត់ ១ ដង ($0)</button>` : ''}
                                        <button type="button" class="btn btn-danger" style="padding:5px 8px; font-size:11px;" onclick="window.skmDeleteSalonPackage(${idx})">🗑️</button>
                                    </td>
                                </tr>`;
                            }).join('') || '<tr><td colspan="4" style="text-align:center; padding:18px; color:var(--text-muted);">មិនទាន់មានកញ្ចប់សេវាកម្មទេ</td></tr>'}
                        </tbody>
                    </table>
                </div>
            `;
        } else if (salonTab === 'appointments') {
            const styOpts = data.stylists.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
            const todayIso = new Date().toISOString().slice(0, 10);
            // Rebooking reminders: customers whose last paid invoice was 21-45 days ago
            const nowMs = Date.now();
            const lastByCust = new Map();
            (window.invoices || []).forEach(i => {
                if (!i || String(i.status || '').toLowerCase() !== 'paid') return;
                const nm = String(i.customerName || i.customer || '').trim();
                if (!nm || nm === 'អតិថិជនទូទៅ') return;
                const ts = Number(i.timestamp) || 0;
                if (!lastByCust.has(nm) || ts > lastByCust.get(nm).ts) lastByCust.set(nm, { name: nm, phone: i.customerPhone || i.phone || '', ts });
            });
            const dueRebook = Array.from(lastByCust.values()).filter(c => {
                const days = Math.floor((nowMs - c.ts) / 86400000);
                return days >= 21 && days <= 60;
            }).slice(0, 8);

            box.innerHTML = `
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(135px,1fr)); gap:8px; padding:12px; border-radius:12px; background:rgba(56,189,248,0.08); border:1px dashed #38bdf8; margin-bottom:14px;">
                    <input id="aptDate" type="date" class="form-control" value="${todayIso}">
                    <input id="aptTime" type="time" class="form-control" value="10:00">
                    <input id="aptCust" class="form-control" placeholder="ឈ្មោះភ្ញៀវ *">
                    <input id="aptPhone" class="form-control" placeholder="ទូរស័ព្ទ">
                    <select id="aptSty" class="form-control">${styOpts}</select>
                    <input id="aptSvc" class="form-control" placeholder="សេវាកម្ម (ឧ. លាបសក់)">
                    <input id="aptDep" type="number" step="0.5" class="form-control" placeholder="កក់មុន ($)">
                    <button type="button" class="btn btn-success" onclick="window.skmAddAppointment()">➕ កក់ម៉ោង</button>
                </div>
                <div class="table-responsive" style="margin-bottom:16px;">
                    <table style="font-size:12.5px;">
                        <thead><tr><th>ថ្ងៃ/ម៉ោង</th><th>ភ្ញៀវ</th><th>ជាង</th><th>សេវាកម្ម</th><th>កក់មុន</th><th style="text-align:right;">សកម្មភាព</th></tr></thead>
                        <tbody>
                            ${data.appointments.map((a, idx) => {
                                const sty = data.stylists.find(s => s.id === a.stylistId);
                                return `<tr>
                                    <td><b>${esc(a.date)}</b><br>${esc(a.time)}</td>
                                    <td><b>${esc(a.custName)}</b><br><small>${esc(a.custPhone || '-')}</small></td>
                                    <td>💇‍♀️ ${esc(sty ? sty.name : '-')}</td>
                                    <td>${esc(a.serviceName || '-')}</td>
                                    <td style="color:#10b981; font-weight:800;">${fM(a.depositUsd || 0)}</td>
                                    <td style="text-align:right;">
                                        <button type="button" class="btn btn-primary" style="padding:4px 8px; font-size:11px;" onclick="window.skmCheckinAppointment(${idx})">🛒 ចូលគិតលុយ</button>
                                        <button type="button" class="btn btn-danger" style="padding:4px 8px; font-size:11px;" onclick="window.skmDeleteAppointment(${idx})">✕</button>
                                    </td>
                                </tr>`;
                            }).join('') || '<tr><td colspan="6" style="text-align:center; padding:16px; color:var(--text-muted);">មិនទាន់មានកាលវិភាគកក់ម៉ោងទេ</td></tr>'}
                        </tbody>
                    </table>
                </div>
                <div style="padding:12px; border-radius:12px; background:rgba(245,158,11,0.08); border:1px dashed #f59e0b;">
                    <div style="font-weight:900; font-size:13.5px; color:#f59e0b; margin-bottom:8px;">🔔 រំលឹកណាត់ភ្ញៀវចាស់ត្រឡប់មកធ្វើម្តងទៀត (២១–៦០ ថ្ងៃក្រោយ)</div>
                    ${dueRebook.map(c => {
                        const dAgo = Math.floor((nowMs - c.ts) / 86400000);
                        return `<div style="display:flex; justify-content:space-between; align-items:center; padding:6px 10px; border-radius:8px; background:var(--bg-card); margin-bottom:5px; font-size:12.5px;">
                            <span><b>${esc(c.name)}</b> (${esc(c.phone || '-')}) — មកចុងក្រោយ ${dAgo} ថ្ងៃមុន</span>
                            <button type="button" class="btn btn-outline" style="padding:3px 9px; font-size:11px;" onclick="window.skmCopyRebookMsg('${esc(c.name)}')">📋 Copy សារ</button>
                        </div>`;
                    }).join('') || '<div style="font-size:12px; color:var(--text-muted);">គ្មានភ្ញៀវដល់ថ្ងៃណាត់រំលឹកទេ</div>'}
                </div>
            `;
        } else if (salonTab === 'formulas') {
            const fList = Object.values(data.formulas || {});
            const styOpts = data.stylists.map(s => `<option value="${esc(s.name)}">${esc(s.name)}</option>`).join('');
            box.innerHTML = `
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(175px,1fr)); gap:8px; padding:12px; border-radius:12px; background:rgba(236,72,153,0.07); border:1px dashed #ec4899; margin-bottom:14px;">
                    <input id="frmCustName" class="form-control" placeholder="ឈ្មោះភ្ញៀវ *">
                    <input id="frmCustPhone" class="form-control" placeholder="ទូរស័ព្ទភ្ញៀវ">
                    <input id="frmRecipe" class="form-control" placeholder="រូបមន្តពណ៌ (ឧ. 6/1 + 7/3 + Oxy 6% • 35m)">
                    <input id="frmSkin" class="form-control" placeholder="ប្រភេទស្បែក / សក់ (ឧ. សក់ស្ងួត)">
                    <input id="frmAllergy" class="form-control" placeholder="អាឡែហ្ស៊ីថ្នាំ (ឧ. គ្មាន)">
                    <select id="frmPrefSty" class="form-control"><option value="">ជាងប្រចាំ...</option>${styOpts}</select>
                    <input id="frmNote" class="form-control" placeholder="ចំណាំលើកក្រោយ..." style="grid-column:1 / -1;">
                    <button type="button" class="btn btn-success" style="grid-column:1 / -1;" onclick="window.skmSaveClientFormula()">💾 រក្សាទុកកាតរូបមន្តភ្ញៀវ</button>
                </div>
                <div style="display:flex; flex-direction:column; gap:8px;">
                    ${fList.map(f => `<div style="padding:11px 14px; border-radius:11px; border:1px solid var(--border); background:rgba(148,163,184,0.06);">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                            <strong style="font-size:14.5px; color:#ec4899;">👤 ${esc(f.custName)} <small style="color:var(--text-muted);">${esc(f.custPhone || '')}</small></strong>
                            <small style="color:var(--text-muted);">💇‍♀️ ${esc(f.prefStylist || '-')}</small>
                        </div>
                        <div style="font-size:12.5px; margin-top:4px;">🎨 <b>រូបមន្ត៖</b> ${esc(f.colorRecipe || '-')}</div>
                        <div style="font-size:12px; color:var(--text-muted); margin-top:2px;">🧴 ស្បែក/សក់៖ ${esc(f.skinType || '-')} &nbsp;•&nbsp; ⚠️ អាឡែហ្ស៊ី៖ ${esc(f.allergies || 'គ្មាន')}</div>
                        ${f.notes ? `<div style="font-size:12px; margin-top:3px;">📝 ${esc(f.notes)}</div>` : ''}
                    </div>`).join('') || '<div style="text-align:center; padding:18px; color:var(--text-muted);">មិនទាន់មានកាតរូបមន្តភ្ញៀវទេ</div>'}
                </div>
            `;
        } else if (salonTab === 'stylists') {
            const totalsBySty = new Map();
            data.stylists.forEach(s => totalsBySty.set(s.id, { jobs: 0, sale: 0, comm: 0, tip: 0 }));
            data.commLogs.forEach(lg => {
                if (!totalsBySty.has(lg.stylistId)) totalsBySty.set(lg.stylistId, { jobs: 0, sale: 0, comm: 0, tip: 0 });
                const t = totalsBySty.get(lg.stylistId);
                t.jobs++; t.sale += (lg.saleUsd || 0); t.comm += (lg.commUsd || 0); t.tip += (lg.tipUsd || 0);
            });
            box.innerHTML = `
                <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:8px; padding:12px; border-radius:12px; background:rgba(16,185,129,0.08); border:1px dashed #10b981; margin-bottom:14px;">
                    <input id="styNewName" class="form-control" placeholder="ឈ្មោះជាងថ្មី *">
                    <input id="styNewRole" class="form-control" placeholder="តួនាទី (ឧ. ជាងសក់/ក្រចក)">
                    <select id="styCommType" class="form-control"><option value="percent">ភាគរយ (%)</option><option value="fixed">ថេរ ($/មុខ)</option></select>
                    <input id="styCommVal" type="number" step="0.5" class="form-control" value="20" placeholder="តម្លៃ">
                    <button type="button" class="btn btn-success" onclick="window.skmAddSalonStylist()">➕ បន្ថែមជាង</button>
                </div>
                <div class="table-responsive">
                    <table style="font-size:13px;">
                        <thead><tr><th>ឈ្មោះជាង</th><th>អត្រាកម្រៃ</th><th style="text-align:center;">ការងារ</th><th style="text-align:right;">លក់សរុប</th><th style="text-align:right;">កម្រៃជើងសា</th><th style="text-align:right;">ប្រាក់ធីប</th><th></th></tr></thead>
                        <tbody>
                            ${data.stylists.map((s, idx) => {
                                const st = totalsBySty.get(s.id) || { jobs: 0, sale: 0, comm: 0, tip: 0 };
                                return `<tr>
                                    <td><b>💇‍♀️ ${esc(s.name)}</b><br><small style="color:var(--text-muted);">${esc(s.role || '')}</small></td>
                                    <td>${s.commType === 'fixed' ? fM(s.commVal) + '/ដង' : s.commVal + '%'}</td>
                                    <td style="text-align:center;">${st.jobs}</td>
                                    <td style="text-align:right;">${fM(st.sale)}</td>
                                    <td style="text-align:right; color:#10b981; font-weight:900;">${fM(st.comm)}</td>
                                    <td style="text-align:right; color:#f59e0b; font-weight:900;">${fM(st.tip)}</td>
                                    <td><button type="button" class="btn btn-danger" style="padding:4px 8px; font-size:11px;" onclick="window.skmDeleteSalonStylist(${idx})">🗑️</button></td>
                                </tr>`;
                            }).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        } else if (salonTab === 'backbar') {
            const prods = (window.inventory || []).filter(Boolean);
            const pOpts = prods.map(p => `<option value="${esc(p.id)}">${esc(p.name)} (ស្តុក: ${p.qty})</option>`).join('');
            box.innerHTML = `
                <div style="font-size:12.5px; color:var(--text-muted); margin-bottom:10px;">ភ្ជាប់សេវាកម្ម (ឧ. លាបសក់) ទៅវត្ថុធាតុដើមប្រើក្នុងហាង (ឧ. ថ្នាំលាប ១ បំពង់) ដើម្បីឱ្យប្រព័ន្ធកាត់ស្តុកថ្នាំអូតូពេលគិតលុយ៖</div>
                <div style="display:grid; grid-template-columns:1fr 1fr 90px auto; gap:8px; margin-bottom:14px;">
                    <select id="bbServiceSel" class="form-control">${pOpts}</select>
                    <select id="bbStockSel" class="form-control">${pOpts}</select>
                    <input id="bbQtyInp" type="number" min="0.1" step="0.5" value="1" class="form-control" style="text-align:center;" title="ចំនួនកាត់">
                    <button type="button" class="btn btn-success" onclick="window.skmAddBackbarLink()">➕ ភ្ជាប់</button>
                </div>
                <div style="display:flex; flex-direction:column; gap:6px;">
                    ${data.backbarLinks.map((lk, idx) => `<div style="display:flex; justify-content:space-between; align-items:center; padding:8px 12px; border-radius:9px; border:1px solid var(--border); background:rgba(148,163,184,0.06); font-size:13px;">
                        <span>💇‍♀️ <b>${esc(lk.serviceName)}</b> ➔ កាត់ស្តុក 🧴 <b>${esc(lk.stockName)}</b> (−${lk.deductQty})</span>
                        <button type="button" class="btn btn-danger" style="padding:4px 8px; font-size:11px;" onclick="window.skmDeleteBackbarLink(${idx})">✕</button>
                    </div>`).join('') || '<div style="text-align:center; padding:16px; color:var(--text-muted);">មិនទាន់មានការភ្ជាប់ Backbar ទេ</div>'}
                </div>
            `;
        }
    }

    // Actions for Salon Pro tabs
    window.skmStartChair = function (idx) {
        const data = loadSalonData();
        const ch = data.chairs[idx]; if (!ch) return;
        ch.status = 'busy';
        ch.custName = (document.getElementById(`chCust_${idx}`)?.value || '').trim() || 'ភ្ញៀវទូទៅ';
        ch.stylistName = document.getElementById(`chSty_${idx}`)?.value || '';
        ch.durationMin = Math.max(5, parseInt(document.getElementById(`chMin_${idx}`)?.value || '30', 10));
        ch.startedAt = Date.now();
        saveSalonData(data); renderSalonTabBody();
        toast(`⏱️ ចាប់ផ្តើមរាប់ម៉ោង ${ch.name} (${ch.durationMin} នាទី)!`);
    };
    window.skmFinishChair = function (idx) {
        const data = loadSalonData();
        const ch = data.chairs[idx]; if (!ch) return;
        ch.status = 'free'; ch.custName = ''; ch.startedAt = 0;
        saveSalonData(data); renderSalonTabBody();
    };
    window.skmAddWalkinQueue = function () {
        const nm = (document.getElementById('salQName')?.value || '').trim();
        if (!nm) return toast('⚠️ សូមវាយឈ្មោះភ្ញៀវ!', true);
        const data = loadSalonData();
        data.queue.push({ id: 'Q_' + Date.now(), custName: nm, service: (document.getElementById('salQSvc')?.value || '').trim(), joinedAt: Date.now() });
        saveSalonData(data); renderSalonTabBody();
    };
    window.skmRemoveWalkinQueue = function (i) {
        const data = loadSalonData(); data.queue.splice(i, 1); saveSalonData(data); renderSalonTabBody();
    };
    window.skmCreateSalonPackage = function () {
        const custName = (document.getElementById('pkgCustName')?.value || '').trim();
        const pkgName = (document.getElementById('pkgTitle')?.value || '').trim();
        if (!custName || !pkgName) return toast('⚠️ សូមបញ្ចូលឈ្មោះភ្ញៀវ និងឈ្មោះកញ្ចប់!', true);
        const data = loadSalonData();
        data.packages.unshift({
            id: 'PKG_' + Date.now(),
            custName,
            custPhone: (document.getElementById('pkgCustPhone')?.value || '').trim(),
            pkgName,
            totalSessions: Math.max(1, parseInt(document.getElementById('pkgSessions')?.value || '10', 10)),
            usedSessions: 0,
            priceUsd: parseFloat(document.getElementById('pkgPrice')?.value) || 0,
            stylistCommUsd: parseFloat(document.getElementById('pkgStyComm')?.value) || 1.5,
            createdAt: Date.now()
        });
        saveSalonData(data); renderSalonTabBody();
        toast(`✅ បង្កើតកញ្ចប់ "${pkgName}" ជូន ${custName} រួចរាល់!`);
    };
    window.skmRedeemSalonPackage = function (idx) {
        const data = loadSalonData();
        const pk = data.packages[idx];
        if (!pk || pk.usedSessions >= pk.totalSessions) return;
        pk.usedSessions++;
        const rem = pk.totalSessions - pk.usedSessions;
        saveSalonData(data);
        if (!Array.isArray(window.cart)) window.cart = [];
        window.cart.push({
            id: 'SALON_PKG_' + pk.id + '_' + Date.now(),
            name: `[កាត់កញ្ចប់] ${pk.pkgName} (សល់ ${rem}/${pk.totalSessions})`,
            price: 0, riel: 0, cost: 0, cartQty: 1, qty: 1,
            isPackageRedeem: true,
            packageStylistCommUsd: pk.stylistCommUsd || 1.5,
            packageRemainText: `សល់ ${rem}/${pk.totalSessions} ដង`
        });
        const cn = document.getElementById('posCustomerName');
        const cp = document.getElementById('posCustomerPhone');
        if (cn) cn.value = pk.custName;
        if (cp && pk.custPhone) cp.value = pk.custPhone;
        if (typeof window.renderCart === 'function') window.renderCart();
        document.getElementById('skmSalonProModal').style.display = 'none';
        toast(`🎟️ បានកាត់កញ្ចប់ ១ ដង (នៅសល់ ${rem}/${pk.totalSessions}) — សូមរើសជាងក្នុងកន្ត្រក POS!`);
    };
    window.skmDeleteSalonPackage = function (idx) {
        const data = loadSalonData(); data.packages.splice(idx, 1); saveSalonData(data); renderSalonTabBody();
    };
    window.skmAddAppointment = function () {
        const custName = (document.getElementById('aptCust')?.value || '').trim();
        const date = document.getElementById('aptDate')?.value || '';
        const time = document.getElementById('aptTime')?.value || '';
        const stylistId = document.getElementById('aptSty')?.value || '';
        if (!custName || !date || !time) return toast('⚠️ សូមបញ្ចូលឈ្មោះភ្ញៀវ ថ្ងៃ និងម៉ោង!', true);
        const data = loadSalonData();
        if (data.appointments.some(a => a.date === date && a.time === time && a.stylistId === stylistId)) {
            return toast('⚠️ ជាងនេះមានភ្ញៀវកក់ជាន់ម៉ោងគ្នាហើយ! សូមរើសម៉ោង ឬជាងផ្សេង។', true);
        }
        data.appointments.unshift({
            id: 'APT_' + Date.now(), date, time, custName,
            custPhone: (document.getElementById('aptPhone')?.value || '').trim(),
            stylistId,
            serviceName: (document.getElementById('aptSvc')?.value || '').trim(),
            depositUsd: parseFloat(document.getElementById('aptDep')?.value) || 0,
            status: 'booked', createdAt: Date.now()
        });
        saveSalonData(data); renderSalonTabBody();
        toast('✅ បានកក់ម៉ោងជោគជ័យ!');
    };
    window.skmCheckinAppointment = function (idx) {
        const data = loadSalonData();
        const a = data.appointments[idx]; if (!a) return;
        const cn = document.getElementById('posCustomerName');
        const cp = document.getElementById('posCustomerPhone');
        if (cn) cn.value = a.custName;
        if (cp && a.custPhone) cp.value = a.custPhone;
        if (a.depositUsd > 0) {
            const dInp = document.getElementById('posDiscount');
            const dType = document.getElementById('posDiscountType');
            if (dInp && dType) { dType.value = '$'; dInp.value = a.depositUsd; }
            toast(`✅ Check-in ${a.custName} — កាត់ប្រាក់កក់ ${fM(a.depositUsd)} អូតូ!`);
        } else {
            toast(`✅ Check-in ${a.custName} ចូលផ្ទាំង POS!`);
        }
        data.appointments.splice(idx, 1);
        saveSalonData(data);
        document.getElementById('skmSalonProModal').style.display = 'none';
        if (typeof window.switchTab === 'function') window.switchTab('pos', '🛒 ប្រព័ន្ធលក់ (Point of Sale)', document.getElementById('nav-pos'));
    };
    window.skmDeleteAppointment = function (idx) {
        const data = loadSalonData(); data.appointments.splice(idx, 1); saveSalonData(data); renderSalonTabBody();
    };
    window.skmCopyRebookMsg = function (name) {
        const msg = `សួស្តីបង ${name} 🙏 ហាង ${window.shopName || 'សាឡន'} សូមជម្រាបជូនថា ដល់ពេលថែទាំសក់/សម្រស់លើកថ្មីហើយ! បងអាចឆាតកក់ម៉ោងជាមួយជាងប្រចាំបានណាបង ✨`;
        navigator.clipboard?.writeText(msg).catch(() => {});
        toast('📋 បាន Copy សារណាត់ភ្ញៀវរួចរាល់!');
    };
    window.skmOpenSalonFormulaForCustomer = function (name, phone) {
        window.openSalonProModal('formulas');
        setTimeout(() => {
            const nEl = document.getElementById('frmCustName');
            const pEl = document.getElementById('frmCustPhone');
            if (nEl) nEl.value = name || '';
            if (pEl) pEl.value = phone || '';
        }, 50);
    };
    window.skmSaveClientFormula = function () {
        const custName = (document.getElementById('frmCustName')?.value || '').trim();
        if (!custName) return toast('⚠️ សូមវាយឈ្មោះភ្ញៀវ!', true);
        const custPhone = (document.getElementById('frmCustPhone')?.value || '').trim();
        const key = (custPhone || custName).toLowerCase();
        const data = loadSalonData();
        data.formulas[key] = {
            custName, custPhone,
            colorRecipe: (document.getElementById('frmRecipe')?.value || '').trim(),
            skinType: (document.getElementById('frmSkin')?.value || '').trim(),
            allergies: (document.getElementById('frmAllergy')?.value || '').trim(),
            prefStylist: document.getElementById('frmPrefSty')?.value || '',
            notes: (document.getElementById('frmNote')?.value || '').trim(),
            updatedAt: Date.now()
        };
        saveSalonData(data); renderSalonTabBody();
        toast(`✅ រក្សាទុកកាតរូបមន្តសម្រាប់ "${custName}" រួចរាល់!`);
    };
    window.skmAddSalonStylist = function () {
        const name = (document.getElementById('styNewName')?.value || '').trim();
        if (!name) return toast('⚠️ សូមវាយឈ្មោះជាង!', true);
        const data = loadSalonData();
        data.stylists.push({
            id: 'STY_' + Date.now(), name,
            role: (document.getElementById('styNewRole')?.value || '').trim() || 'Stylist',
            commType: document.getElementById('styCommType')?.value || 'percent',
            commVal: parseFloat(document.getElementById('styCommVal')?.value) || 0
        });
        saveSalonData(data); renderSalonTabBody();
        toast(`✅ បន្ថែមជាង "${name}" រួចរាល់!`);
    };
    window.skmDeleteSalonStylist = function (idx) {
        const data = loadSalonData(); data.stylists.splice(idx, 1); saveSalonData(data); renderSalonTabBody();
    };
    window.skmAddBackbarLink = function () {
        const sId = document.getElementById('bbServiceSel')?.value;
        const stId = document.getElementById('bbStockSel')?.value;
        const qty = parseFloat(document.getElementById('bbQtyInp')?.value) || 1;
        const inv = window.inventory || [];
        const sObj = inv.find(p => p && String(p.id) === String(sId));
        const stObj = inv.find(p => p && String(p.id) === String(stId));
        if (!sObj || !stObj) return;
        const data = loadSalonData();
        data.backbarLinks.push({ serviceId: sObj.id, serviceName: sObj.name, stockId: stObj.id, stockName: stObj.name, deductQty: qty });
        saveSalonData(data); renderSalonTabBody();
        toast('✅ ភ្ជាប់ការកាត់ស្តុកថ្នាំប្រើក្នុងហាងរួចរាល់!');
    };
    window.skmDeleteBackbarLink = function (idx) {
        const data = loadSalonData(); data.backbarLinks.splice(idx, 1); saveSalonData(data); renderSalonTabBody();
    };

    // Mount single clean Salon Studio launcher pill on POS & hook renderCart
    function mountSalonLauncher() {
        const posBar = document.getElementById('skmProPosCartBar') || document.querySelector('.pos-checkout-btns');
        if (posBar && !document.getElementById('btnOpenSalonStudio')) {
            const btn = document.createElement('button');
            btn.id = 'btnOpenSalonStudio';
            btn.type = 'button';
            btn.className = 'btn btn-outline';
            btn.style.cssText = 'width:100%; margin-bottom:8px; border-color:#ec4899; color:#ec4899; font-weight:900; padding:7px 10px; font-size:12.5px;';
            btn.innerHTML = '💇‍♀️ សាឡន Pro (កៅអី • កញ្ចប់ • កក់ម៉ោង • កម្រៃជាង)';
            btn.onclick = () => window.openSalonProModal('chairs');
            posBar.before(btn);
        }
        if (typeof window.renderCart === 'function' && !window.renderCart.__skmSalonCartHooked) {
            const origRC = window.renderCart;
            window.renderCart = function () {
                const r = origRC.apply(this, arguments);
                renderCartStylistControls();
                return r;
            };
            window.renderCart.__skmSalonCartHooked = true;
        }
        hookSalonCheckout();
        renderCartStylistControls();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(mountSalonLauncher, 250));
    else setTimeout(mountSalonLauncher, 250);
})();
