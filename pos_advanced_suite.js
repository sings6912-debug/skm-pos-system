/**
 * pos_advanced_suite.js — Modular Point-Hub-Parity Enterprise Suite for SKM POS (index.html)
 * 100% Gated by Admin Settings (admin_settings.html -> Tab 9: sysSettings.proFeatures)
 * Zero UI footprint when toggled OFF!
 *
 * Modules (7):
 *  1. floorPlan        — Visual 2D Floor Plan & Table Zones (Drag/Drop + Live Occupied Status)
 *  2. comboSets        — Combo Sets / Menu Bundles with Automatic Component Stock Deduction
 *  3. shiftManagement  — Shift Open/Close + Cash Drawer Expected vs Actual Discrepancy Log
 *  4. orderModes       — Dine-In / Takeaway / Delivery 3-Mode Bar + Auto Delivery Fee
 *  5. itemDiscounts    — Per-Item Discount (% / $) + Configurable 1-Tap Pre-set Discount Chips
 *  6. posModifiers     — POS Modifiers (Size/Sugar/Ice/Toppings/Note) & Tablet Quick Numpad
 *  7. multiWarehouse   — Multi-Warehouse Stock Locations & Internal Transfer Log (Admin/Manager)
 */
(function() {
    if (window.__SKM_POS_ADVANCED_SUITE_LOADED__) return;
    window.__SKM_POS_ADVANCED_SUITE_LOADED__ = true;

    const getBranch = () => window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
    const getPF = () => (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
    const isAdminOnly = () => {
        const r = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
        return r === 'admin';
    };
    const isManagerOrAdmin = () => {
        const r = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
        return r === 'admin' || r === 'manager';
    };
    const esc = (s) => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    const escJsAttr = (s) => esc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
    const toast = (msg, err = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, err);
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };

    async function persistSysSettings() {
        if (!window.sysSettings) window.sysSettings = {};
        if (typeof window.getBranchKey === 'function') {
            localStorage.setItem(window.getBranchKey('sys_settings'), JSON.stringify(window.sysSettings));
        }
        if (typeof window.saveData === 'function') await window.saveData(window.userAccounts);
    }

    // =========================================================
    // 1. ORDER MODES (DINE-IN / TAKEAWAY / DELIVERY + FEE)
    // =========================================================
    window.currentPosOrderMode = 'dinein'; // 'dinein' | 'takeaway' | 'delivery'
    window.currentDeliveryFeeUsd = 0;

    window.setPosOrderMode = function(mode) {
        const pf = getPF();
        if (!pf.orderModes) return;
        window.currentPosOrderMode = mode || 'dinein';
        if (mode === 'delivery') {
            const defFee = parseFloat(window.sysSettings?.deliveryFee);
            window.currentDeliveryFeeUsd = !isNaN(defFee) ? Math.max(0, defFee) : 1.5;
        } else {
            window.currentDeliveryFeeUsd = 0;
        }
        updateOrderModeUI();
        if (typeof window.renderCart === 'function') window.renderCart();
    };

    window.setCustomDeliveryFee = function(val) {
        window.currentDeliveryFeeUsd = Math.max(0, parseFloat(val) || 0);
        if (typeof window.renderCart === 'function') window.renderCart();
    };

    function updateOrderModeUI() {
        const pf = getPF();
        const bar = document.getElementById('skmOrderModeBar');
        if (!bar) return;
        if (!pf.orderModes) {
            bar.style.display = 'none';
            window.currentDeliveryFeeUsd = 0;
            return;
        }
        bar.style.display = 'block';
        bar.querySelectorAll('.skm-om-btn').forEach(btn => {
            const active = btn.getAttribute('data-om') === window.currentPosOrderMode;
            btn.style.background = active ? 'var(--primary)' : 'var(--bg-dark)';
            btn.style.color = active ? '#fff' : 'var(--text-main)';
            btn.style.borderColor = active ? 'var(--primary)' : 'var(--border)';
        });
        const feeRow = document.getElementById('skmDeliveryFeeRow');
        const feeInp = document.getElementById('skmDeliveryFeeInp');
        if (feeRow) feeRow.style.display = window.currentPosOrderMode === 'delivery' ? 'flex' : 'none';
        if (feeInp && window.currentPosOrderMode === 'delivery') {
            feeInp.value = Number(window.currentDeliveryFeeUsd || 0).toFixed(2);
        }
    }

    // =========================================================
    // 2. PRE-SET DISCOUNT CHIPS & PER-ITEM DISCOUNT MODAL
    // =========================================================
    function parsePresetDiscounts() {
        const raw = (window.sysSettings && window.sysSettings.presetDiscountsList)
            ? String(window.sysSettings.presetDiscountsList)
            : 'Student:5%, VIP:10%, Promo:15%, Nham24:18%, Grab:22%';
        return raw.split(',').map(part => {
            const trimmed = part.trim();
            if (!trimmed) return null;
            const pieces = trimmed.split(':');
            const label = (pieces[0] || '').trim();
            const valPart = (pieces[1] || pieces[0] || '').trim();
            const isDollar = valPart.includes('$');
            const num = parseFloat(valPart.replace(/[^0-9.]/g, '')) || 0;
            if (num <= 0) return null;
            return { label: pieces.length > 1 ? label : valPart, val: num, type: isDollar ? '$' : '%' };
        }).filter(Boolean);
    }

    window.applyPresetCartDiscount = function(val, type) {
        const inp = document.getElementById('posDiscount');
        const sel = document.getElementById('posDiscountType');
        if (inp) inp.value = val;
        if (sel) sel.value = type;
        if (typeof window.renderCart === 'function') window.renderCart();
        toast(`🏷️ បានអនុវត្តបញ្ចុះតម្លៃ ${type === '$' ? '$' + val : val + '%'}!`);
    };

    window.openItemDiscountModal = function(cartId) {
        const pf = getPF();
        if (!pf.itemDiscounts) return;
        const item = (window.cart || []).find(c => c && String(c.id) === String(cartId));
        if (!item) return;

        let modal = document.getElementById('skmItemDiscModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmItemDiscModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10030';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:420px; width:94%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px;">🏷️ បញ្ចុះតម្លៃចំមុខទំនិញ (Item Discount)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmItemDiscModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body">
                        <input type="hidden" id="skmIdiscCartId">
                        <div id="skmIdiscItemName" style="font-weight:900; font-size:15px; margin-bottom:12px; color:var(--primary);"></div>
                        <div style="display:flex; gap:8px; margin-bottom:12px;">
                            <input type="number" id="skmIdiscVal" class="form-control" min="0" step="0.01" placeholder="0" style="flex:1; font-size:18px; text-align:center; font-weight:900;">
                            <select id="skmIdiscType" class="form-control" style="width:90px; font-weight:800;">
                                <option value="%">%</option>
                                <option value="$">$</option>
                            </select>
                        </div>
                        <div id="skmIdiscQuickChips" style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:14px;"></div>
                        <div style="display:flex; gap:8px;">
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="window.saveItemDiscount(true)">⭕ លុបបញ្ចុះតម្លៃ</button>
                            <button type="button" class="btn btn-success" style="flex:1.5;" onclick="window.saveItemDiscount(false)">✅ រក្សាទុក</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        document.getElementById('skmIdiscCartId').value = item.id;
        document.getElementById('skmIdiscItemName').innerText = item.name;
        document.getElementById('skmIdiscVal').value = item.itemDiscVal > 0 ? item.itemDiscVal : '';
        document.getElementById('skmIdiscType').value = item.itemDiscType || '%';

        const chips = parsePresetDiscounts();
        document.getElementById('skmIdiscQuickChips').innerHTML = chips.map(ch =>
            `<button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:11.5px;" onclick="document.getElementById('skmIdiscVal').value='${ch.val}'; document.getElementById('skmIdiscType').value='${ch.type}';">${esc(ch.label)} (${ch.type === '$' ? '$' + ch.val : ch.val + '%'})</button>`
        ).join('');

        modal.style.display = 'flex';
        setTimeout(() => document.getElementById('skmIdiscVal')?.focus(), 60);
    };

    window.saveItemDiscount = function(clearIt = false) {
        const cid = document.getElementById('skmIdiscCartId').value;
        const item = (window.cart || []).find(c => c && String(c.id) === String(cid));
        if (!item) return;
        if (clearIt) {
            item.itemDiscVal = 0;
            item.itemDiscType = '%';
        } else {
            item.itemDiscVal = Math.max(0, parseFloat(document.getElementById('skmIdiscVal').value) || 0);
            item.itemDiscType = document.getElementById('skmIdiscType').value || '%';
        }
        document.getElementById('skmItemDiscModal').style.display = 'none';
        if (typeof window.renderCart === 'function') window.renderCart();
        toast(clearIt ? '⭕ បានដកការបញ្ចុះតម្លៃមុខទំនិញ!' : '✅ បានបញ្ចុះតម្លៃមុខទំនិញរួចរាល់!');
    };

    // =========================================================
    // 3. POS ITEM MODIFIERS & TABLET QUICK NUMPAD (ADMIN CONFIGURABLE)
    // =========================================================
    function parseModifierPairs(rawStr, fallbackStr) {
        const src = (rawStr && String(rawStr).trim()) ? String(rawStr) : fallbackStr;
        return src.split(',').map(part => {
            const t = part.trim();
            if (!t) return null;
            const sepIdx = t.lastIndexOf(':');
            if (sepIdx === -1) return { name: t, price: 0 };
            const name = t.slice(0, sepIdx).trim();
            const price = Math.max(0, parseFloat(t.slice(sepIdx + 1).replace(/[^0-9.]/g, '')) || 0);
            if (!name) return null;
            return { name, price };
        }).filter(Boolean);
    }

    let numpadBuffer = '';
    window.openPosModifierModal = function(cartId) {
        const pf = getPF();
        if (!pf.posModifiers) return;
        const item = (window.cart || []).find(c => c && String(c.id) === String(cartId));
        if (!item) return;

        let modal = document.getElementById('skmPosModModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmPosModModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10031';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:580px; width:96%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px;">🧋 ជម្រើសថែមថយ & ក្តារចុចលេខ (Modifiers & Numpad)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmPosModModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:76vh; overflow-y:auto;">
                        <input type="hidden" id="skmModCartId">
                        <div id="skmModProdTitle" style="font-weight:900; font-size:15.5px; color:var(--primary); margin-bottom:12px;"></div>

                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:14px;">
                            <!-- Left: Quick Numpad for Quantity -->
                            <div style="background:rgba(0,0,0,0.06); padding:12px; border-radius:12px; border:1px solid var(--border);">
                                <div style="font-size:12px; font-weight:800; color:var(--text-muted); margin-bottom:6px;">🔢 ចំនួន (Quantity Keypad):</div>
                                <input type="number" id="skmModQtyInp" class="form-control" min="1" value="1" style="width:100%; text-align:center; font-size:22px; font-weight:900; height:44px; margin-bottom:8px;">
                                <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:5px;">
                                    ${[1,2,3,4,5,6,7,8,9].map(n => `<button type="button" class="btn btn-outline" style="padding:10px 0; font-size:15px; font-weight:900; justify-content:center;" onclick="window.tapModNumpad('${n}')">${n}</button>`).join('')}
                                    <button type="button" class="btn btn-outline" style="padding:10px 0; font-size:13px; color:var(--danger); justify-content:center;" onclick="window.tapModNumpad('C')">C</button>
                                    <button type="button" class="btn btn-outline" style="padding:10px 0; font-size:15px; font-weight:900; justify-content:center;" onclick="window.tapModNumpad('0')">0</button>
                                    <button type="button" class="btn btn-outline" style="padding:10px 0; font-size:13px; justify-content:center;" onclick="window.tapModNumpad('BS')">⌫</button>
                                </div>
                            </div>

                            <!-- Right: Dynamic Size / Sugar / Ice / Toppings -->
                            <div style="display:flex; flex-direction:column; gap:10px;">
                                <div>
                                    <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">📐 ទំហំ (Size):</label>
                                    <select id="skmModSize" class="form-control" style="width:100%;"></select>
                                </div>
                                <div>
                                    <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">🍬 កម្រិតស្ករ (Sugar):</label>
                                    <select id="skmModSugar" class="form-control" style="width:100%;">
                                        <option value="">ស្ករធម្មតា (100%)</option>
                                        <option value="ស្ករ 70%">ស្ករ 70%</option>
                                        <option value="ស្ករ 50%">ស្ករ 50%</option>
                                        <option value="ស្ករ 25%">ស្ករ 25%</option>
                                        <option value="អត់ស្ករ 0%">អត់ស្ករ (0%)</option>
                                    </select>
                                </div>
                                <div>
                                    <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">🧊 កម្រិតទឹកកក (Ice):</label>
                                    <select id="skmModIce" class="form-control" style="width:100%;">
                                        <option value="">ទឹកកកធម្មតា (Normal)</option>
                                        <option value="ទឹកកកតិច">ទឹកកកតិច (Less Ice)</option>
                                        <option value="ទឹកកកច្រើន">ទឹកកកច្រើន (More Ice)</option>
                                        <option value="អត់ទឹកកក">អត់ទឹកកក (No Ice)</option>
                                        <option value="ក្តៅ Hot">ក្តៅ (Hot)</option>
                                    </select>
                                </div>
                                <div>
                                    <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">✨ បន្ថែម Topping / Add-ons:</label>
                                    <div id="skmModToppingsGrid" style="display:grid; grid-template-columns:1fr 1fr; gap:5px; font-size:11.5px;"></div>
                                </div>
                                <div>
                                    <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">📝 ចំណាំផ្ទះបាយ (Item Note):</label>
                                    <input type="text" id="skmModCustomNote" class="form-control" placeholder="ឧ. មិនដាក់ខ្ទឹម, មិនហឹរ..." style="width:100%;">
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="modal-footer" style="justify-content:space-between;">
                        <button type="button" class="btn btn-outline" onclick="document.getElementById('skmPosModModal').style.display='none'">បិទ</button>
                        <button type="button" class="btn btn-success" onclick="window.applyPosItemModifiers()">✅ រក្សាទុកជម្រើស</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        // Populate Sizes & Toppings dynamically from Admin Settings (Tab 9.3)
        const sizesArr = parseModifierPairs(window.sysSettings?.modifierSizesList, 'ធម្មតា (S):0, Size M:0.50, Size L:1.00');
        const toppingsArr = parseModifierPairs(window.sysSettings?.modifierToppingsList, 'ថែមគុជ:0.50, ថែមគ្រីម:0.50, ថែមឈីស:0.75, Extra Shot:0.75');

        const sizeSel = document.getElementById('skmModSize');
        if (sizeSel) {
            sizeSel.innerHTML = sizesArr.map((s, idx) => {
                const lbl = s.price > 0 ? `${esc(s.name)} (+$${s.price.toFixed(2)})` : esc(s.name);
                const valKey = (idx === 0 && s.price === 0) ? '|0' : `${esc(s.name)}|${s.price.toFixed(2)}`;
                return `<option value="${valKey}">${lbl}</option>`;
            }).join('');
            const wantedSize = item._modSize || '|0';
            if (Array.from(sizeSel.options).some(o => o.value === wantedSize)) sizeSel.value = wantedSize;
            else if (sizeSel.options.length > 0) sizeSel.selectedIndex = 0;
        }

        const topGrid = document.getElementById('skmModToppingsGrid');
        const savedAddons = Array.isArray(item._modAddons) ? item._modAddons : [];
        if (topGrid) {
            topGrid.innerHTML = toppingsArr.map(tp => {
                const checkedAttr = savedAddons.includes(tp.name) ? 'checked' : '';
                const pTxt = tp.price > 0 ? `+$${tp.price.toFixed(2)}` : 'Free';
                return `<label style="display:flex; align-items:center; gap:4px; cursor:pointer; background:var(--bg-dark); padding:5px 7px; border-radius:8px; border:1px solid var(--border);"><input type="checkbox" class="skm-pos-mod-addon" data-name="${esc(tp.name)}" data-price="${tp.price.toFixed(2)}" ${checkedAttr}> <span>${esc(tp.name)} <small style="color:var(--success);">${pTxt}</small></span></label>`;
            }).join('');
        }

        numpadBuffer = '';
        document.getElementById('skmModCartId').value = item.id;
        document.getElementById('skmModProdTitle').innerText = item.baseName || item.name;
        document.getElementById('skmModQtyInp').value = item.cartQty || 1;
        document.getElementById('skmModSugar').value = item._modSugar || '';
        document.getElementById('skmModIce').value = item._modIce || '';
        document.getElementById('skmModCustomNote').value = item._modNote || '';
        modal.style.display = 'flex';
    };

    window.tapModNumpad = function(key) {
        const inp = document.getElementById('skmModQtyInp');
        if (!inp) return;
        if (key === 'C') { numpadBuffer = ''; inp.value = 1; return; }
        if (key === 'BS') { numpadBuffer = numpadBuffer.slice(0, -1); inp.value = numpadBuffer ? parseInt(numpadBuffer) : 1; return; }
        numpadBuffer = (numpadBuffer + key).slice(0, 4);
        inp.value = Math.max(1, parseInt(numpadBuffer) || 1);
    };

    window.applyPosItemModifiers = function() {
        const cid = document.getElementById('skmModCartId').value;
        const item = (window.cart || []).find(c => c && String(c.id) === String(cid));
        if (!item) return;

        const qty = Math.max(1, parseInt(document.getElementById('skmModQtyInp').value) || 1);
        const sizeRaw = document.getElementById('skmModSize').value || '|0';
        const [sizeLabel, sizePriceStr] = sizeRaw.split('|');
        const sugar = document.getElementById('skmModSugar').value || '';
        const ice = document.getElementById('skmModIce').value || '';
        const customNote = document.getElementById('skmModCustomNote').value.trim();

        let extra = parseFloat(sizePriceStr) || 0;
        const addonNames = [];
        document.querySelectorAll('.skm-pos-mod-addon:checked').forEach(chk => {
            addonNames.push(chk.getAttribute('data-name'));
            extra += parseFloat(chk.getAttribute('data-price')) || 0;
        });

        const baseName = item.baseName || item.name;
        item.baseName = baseName;
        item._modSize = sizeRaw;
        item._modSugar = sugar;
        item._modIce = ice;
        item._modAddons = addonNames;
        item._modNote = customNote;
        item.modifierExtra = extra;

        const parts = [sizeLabel, sugar, ice, ...addonNames.map(a => '+' + a), customNote].filter(Boolean);
        item.modifierLabel = parts.join(' | ');
        item.name = parts.length > 0 ? `${baseName} [${item.modifierLabel}]` : baseName;

        if (typeof window.setCartQtyManually === 'function') {
            window.setCartQtyManually(item.id, qty);
        } else {
            item.cartQty = qty; item.qty = qty;
            if (typeof window.renderCart === 'function') window.renderCart();
        }
        document.getElementById('skmPosModModal').style.display = 'none';
        toast('✅ បានអាប់ដេតជម្រើស & ចំនួនទំនិញ!');
    };

    // =========================================================
    // 4. VISUAL 2D FLOOR PLAN DESIGNER & TABLE ZONES (v2.0 — Resizable Tables, 6 Shapes, Rotation, Canvas Size & Layout Decor)
    // =========================================================
    let fpActiveZone = 'ជាន់ទី ១';
    let fpEditMode = false;
    window.__skmFpEditMode = false;
    let fpDragging = null; // { kind: 'table'|'decor', id, mode: 'move'|'resize', startX, startY, origX, origY, origW, origH }

    const FP_SHAPE_DEFAULTS = {
        square: { label: '⬜ ជ្រុងស្មើ (Square)', w: 112, h: 96, radius: '16px' },
        rect:   { label: '▬ តុវែង (Rectangle)',  w: 164, h: 86, radius: '14px' },
        round:  { label: '⚪ មូល (Circle)',       w: 114, h: 114, radius: '50%' },
        oval:   { label: '⬭ ពងក្រពើ (Oval)',      w: 164, h: 96, radius: '50%' },
        booth:  { label: '🛋️ សាឡុង (VIP Booth)',  w: 156, h: 92, radius: '44px' },
        room:   { label: '🚪 បន្ទប់ (VIP / KTV)',  w: 190, h: 124, radius: '12px' }
    };

    const FP_DECOR_PRESETS = {
        wall:     { name: '🧱 ជញ្ជាំង',       w: 220, h: 20,  bg: 'rgba(148,163,184,0.45)', border: '#94a3b8' },
        door:     { name: '🚪 ទ្វារចូល',       w: 100, h: 36,  bg: 'rgba(56,189,248,0.22)',  border: '#38bdf8' },
        counter:  { name: '💵 កន្លែងគិតលុយ/បារ', w: 190, h: 58,  bg: 'rgba(168,85,247,0.24)',  border: '#a855f7' },
        kitchen:  { name: '👨‍🍳 ផ្ទះបាយ',       w: 180, h: 84,  bg: 'rgba(249,115,22,0.22)',  border: '#fb923c' },
        restroom: { name: '🚻 បន្ទប់ទឹក',       w: 110, h: 64,  bg: 'rgba(100,116,139,0.26)', border: '#94a3b8' },
        stage:    { name: '🎤 ឆាក / តុបតែង',   w: 170, h: 74,  bg: 'rgba(236,72,153,0.22)',  border: '#ec4899' }
    };

    function getFloorPlanData() {
        if (!window.sysSettings) window.sysSettings = {};
        if (!window.sysSettings.floorPlanData || !Array.isArray(window.sysSettings.floorPlanData.tables)) {
            window.sysSettings.floorPlanData = {
                zones: ['ជាន់ទី ១', 'បន្ទប់ VIP', 'ខាងក្រៅ'],
                zoneSettings: {},
                decor: [],
                tables: [
                    { id: 'TB_1', name: 'តុលេខ 1', zone: 'ជាន់ទី ១', x: 24, y: 24, w: 112, h: 96, rot: 0, shape: 'square', seats: 4 },
                    { id: 'TB_2', name: 'តុលេខ 2', zone: 'ជាន់ទី ១', x: 164, y: 24, w: 112, h: 96, rot: 0, shape: 'square', seats: 4 },
                    { id: 'TB_3', name: 'តុលេខ 3', zone: 'ជាន់ទី ១', x: 304, y: 24, w: 114, h: 114, rot: 0, shape: 'round', seats: 2 },
                    { id: 'TB_4', name: 'តុលេខ 4', zone: 'ជាន់ទី ១', x: 24, y: 150, w: 164, h: 96, rot: 0, shape: 'oval', seats: 6 },
                    { id: 'TB_5', name: 'VIP 1', zone: 'បន្ទប់ VIP', x: 30, y: 30, w: 190, h: 124, rot: 0, shape: 'room', seats: 8 },
                    { id: 'TB_6', name: 'VIP 2', zone: 'បន្ទប់ VIP', x: 240, y: 30, w: 190, h: 124, rot: 0, shape: 'room', seats: 10 }
                ]
            };
        }
        const fp = window.sysSettings.floorPlanData;
        if (!Array.isArray(fp.zones) || fp.zones.length === 0) fp.zones = ['ជាន់ទី ១'];
        if (!Array.isArray(fp.decor)) fp.decor = [];
        if (!fp.zoneSettings || typeof fp.zoneSettings !== 'object') fp.zoneSettings = {};
        return fp;
    }

    function getZoneCanvasCfg(fp, zoneName) {
        const zc = (fp.zoneSettings && fp.zoneSettings[zoneName]) ? fp.zoneSettings[zoneName] : {};
        return {
            width: Math.max(600, Math.min(2400, parseInt(zc.width) || 920)),
            height: Math.max(360, Math.min(1600, parseInt(zc.height) || 460)),
            bgStyle: zc.bgStyle || 'dots',
            bgImage: String(zc.bgImage || '').trim()
        };
    }

    function getTableDimensions(t) {
        const def = FP_SHAPE_DEFAULTS[t.shape] || FP_SHAPE_DEFAULTS.square;
        return {
            w: Math.max(64, Math.min(440, parseInt(t.w) || def.w)),
            h: Math.max(64, Math.min(340, parseInt(t.h) || def.h)),
            rot: Number(t.rot || 0) || 0,
            radius: def.radius
        };
    }

    function getTableOccupiedMap() {
        const map = {};
        (window.invoices || []).forEach(inv => {
            if (!inv) return;
            const st = String(inv.status || 'unpaid').toLowerCase();
            if (st === 'paid' || st === 'cancelled' || st === 'void' || st === 'refunded') return;
            const cust = String(inv.customerName || inv.customer || '').trim();
            const note = String(inv.note || '');
            const tot = parseFloat(inv.totalAmount || inv.total || 0);
            const register = (key) => {
                if (!key) return;
                const k = key.toLowerCase();
                if (!map[k]) map[k] = { count: 0, total: 0, lastInvId: inv.id || inv.invoiceNo };
                map[k].count++;
                map[k].total += tot;
            };
            if (cust) register(cust);
            const m = note.match(/\[([^\]]+)\]/g);
            if (m) m.forEach(tag => register(tag.slice(1, -1)));
        });
        return map;
    }

    window.openFloorPlanModal = function() {
        const pf = getPF();
        if (!pf.floorPlan) return toast('⚠️ មុខងារប្លង់តុ 2D ត្រូវបានបិទដោយ Admin Settings!', true);
        const fp = getFloorPlanData();
        if (!fp.zones.includes(fpActiveZone)) fpActiveZone = fp.zones[0] || 'ជាន់ទី ១';
        fpEditMode = false;
        window.__skmFpEditMode = false;

        let modal = document.getElementById('skmFloorPlanModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmFloorPlanModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10025';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width: 1060px; width: 97%;">
                    <div class="modal-header">
                        <h2 style="font-size:18px;">🗺️ ប្លង់តុហាង 2D (Visual Floor Plan Designer)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmFloorPlanModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:82vh; overflow-y:auto;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                            <div id="skmFpZonesBar" style="display:flex; gap:6px; flex-wrap:wrap;"></div>
                            <div id="skmFpAdminControls" style="display:flex; gap:6px; flex-wrap:wrap;"></div>
                        </div>

                        <div id="skmFpAddForm" style="display:none; flex-direction:column; gap:10px; background:rgba(56,189,248,0.07); border:1px dashed var(--primary); padding:12px; border-radius:12px; margin-bottom:10px;">
                            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:end;">
                                <div style="flex:1.3; min-width:125px;"><label style="font-size:11px; font-weight:800; display:block;">ឈ្មោះតុ:</label><input id="fpNewName" class="form-control" placeholder="ឧ. V1, តុលេខ 5" style="width:100%;" onkeydown="if(event.key==='Enter') window.addFloorPlanTable()"></div>
                                <div style="flex:1.2; min-width:135px;"><label style="font-size:11px; font-weight:800; display:block;">រូបរាងតុ (6 Shapes):</label>
                                    <select id="fpNewShape" class="form-control" style="width:100%;" onchange="window.onFpNewShapeChange()">
                                        <option value="square">⬜ ជ្រុងស្មើ (Square)</option>
                                        <option value="rect">▬ តុវែង (Rectangle)</option>
                                        <option value="round">⚪ មូល (Circle)</option>
                                        <option value="oval">⬭ ពងក្រពើ (Oval)</option>
                                        <option value="booth">🛋️ សាឡុង (VIP Booth)</option>
                                        <option value="room">🚪 បន្ទប់ (VIP / KTV)</option>
                                    </select>
                                </div>
                                <div style="width:74px;"><label style="font-size:11px; font-weight:800; display:block;">ទទឹង(W):</label><input id="fpNewW" type="number" min="64" max="440" value="112" class="form-control" style="width:100%; text-align:center;"></div>
                                <div style="width:74px;"><label style="font-size:11px; font-weight:800; display:block;">កម្ពស់(H):</label><input id="fpNewH" type="number" min="64" max="340" value="96" class="form-control" style="width:100%; text-align:center;"></div>
                                <div style="width:72px;"><label style="font-size:11px; font-weight:800; display:block;">កៅអី:</label><input id="fpNewSeats" type="number" min="1" max="30" value="4" class="form-control" style="width:100%; text-align:center;"></div>
                                <button type="button" class="btn btn-success" style="padding:8px 12px;" onclick="window.addFloorPlanTable()">➕ បន្ថែមតុ</button>
                                <button type="button" class="btn btn-outline" style="padding:8px 10px;" onclick="window.addFloorPlanZone()">➕ ជាន់ថ្មី</button>
                            </div>

                            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding-top:8px; border-top:1px dashed rgba(148,163,184,0.3);">
                                <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                                    <span style="font-size:11.5px; font-weight:800; color:#7dd3fc;">🧱 ដាក់ធាតុប្លង់៖</span>
                                    <button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:11px;" onclick="window.addFloorPlanDecor('wall')">🧱 ជញ្ជាំង</button>
                                    <button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:11px;" onclick="window.addFloorPlanDecor('door')">🚪 ទ្វារ</button>
                                    <button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:11px;" onclick="window.addFloorPlanDecor('counter')">💵 បារ/គិតលុយ</button>
                                    <button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:11px;" onclick="window.addFloorPlanDecor('kitchen')">👨‍🍳 ផ្ទះបាយ</button>
                                    <button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:11px;" onclick="window.addFloorPlanDecor('restroom')">🚻 បន្ទប់ទឹក</button>
                                    <button type="button" class="btn btn-outline" style="padding:4px 8px; font-size:11px;" onclick="window.addFloorPlanDecor('stage')">🎤 ឆាក/សួន</button>
                                </div>
                                <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                                    <button type="button" class="btn btn-outline" style="padding:4px 9px; font-size:11px; border-color:#a855f7; color:#c084fc;" onclick="window.openFloorPlanCanvasSettingsModal()">📐 ទំហំ & ផ្ទៃប្លង់</button>
                                    <button type="button" class="btn btn-outline" style="padding:4px 9px; font-size:11px; border-color:#10b981; color:#34d399;" onclick="window.autoArrangeFloorPlanZone()">⊞ រៀបតុស្មើជួរ</button>
                                </div>
                            </div>
                        </div>

                        <div style="display:flex; gap:14px; font-size:12px; margin-bottom:8px; color:var(--text-muted); flex-wrap:wrap;">
                            <span>🟢 <b>ទំនេរ (Available)</b> — ចុចដើម្បីជ្រើសរើសតុលក់</span>
                            <span>🟠 <b>កំពុងមានភ្ញៀវ (Occupied)</b> — មានវិក្កយបត្រមិនទាន់គិតលុយ</span>
                            <span id="skmFpEditHint" style="display:none; color:var(--warning); font-weight:800;">✋ ម៉ូដកែប្លង់៖ អូសដើម្បីប្តូរទីតាំង • អូសជ្រុង ↘ ដើម្បីពង្រីក/បង្រួមទំហំ • ចុច 🔄 បង្វិល • ចុច ✏️ កែរូបរាង/ពណ៌ • ចុច ✕ លុប</span>
                        </div>

                        <div id="skmFpZoomBar" style="display:flex; justify-content:flex-end; align-items:center; gap:5px; margin-bottom:6px; flex-wrap:wrap;">
                            <span style="font-size:11px; color:var(--text-muted);">🔍 ប្លង់ (<b id="skmFpZoomLbl">100%</b>):</span>
                            <button type="button" class="btn btn-outline" style="padding:2px 8px; font-size:11px;" onclick="window.setFloorPlanZoom(0.7)">70%</button>
                            <button type="button" class="btn btn-outline" style="padding:2px 8px; font-size:11px;" onclick="window.setFloorPlanZoom(0.85)">85%</button>
                            <button type="button" class="btn btn-outline" style="padding:2px 8px; font-size:11px;" onclick="window.setFloorPlanZoom(1)">100%</button>
                            <button type="button" class="btn btn-primary" style="padding:2px 9px; font-size:11px;" onclick="window.setFloorPlanZoom('fit')">📱 Fit អេក្រង់</button>
                        </div>
                        <div id="skmFpCanvasWrap" style="width:100%; max-height:520px; overflow:auto; border-radius:16px; border:1.5px dashed var(--border);">
                            <div id="skmFpCanvas" style="position:relative; min-width:100%; width:920px; height:460px; background-color:rgba(15,23,42,0.55); background-image:radial-gradient(rgba(148,163,184,0.22) 1px, transparent 1px); background-size:22px 22px; touch-action:pan-x pan-y;"></div>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }
        window.renderFloorPlanUI();
        modal.style.display = 'flex';
    };

    window.onFpNewShapeChange = function() {
        const sh = document.getElementById('fpNewShape')?.value || 'square';
        const def = FP_SHAPE_DEFAULTS[sh] || FP_SHAPE_DEFAULTS.square;
        const wEl = document.getElementById('fpNewW');
        const hEl = document.getElementById('fpNewH');
        if (wEl) wEl.value = def.w;
        if (hEl) hEl.value = def.h;
    };

    window.toggleFloorPlanEditMode = function() {
        if (!isManagerOrAdmin()) return toast('⛔ មានតែ Admin ឬ Manager ប៉ុណ្ណោះអាចកែប្លង់តុបាន!', true);
        fpEditMode = !fpEditMode;
        window.__skmFpEditMode = fpEditMode;
        if (!fpEditMode) {
            persistSysSettings();
            toast('💾 បានរក្សាទុកប្លង់តុ 2D រួចរាល់!');
        }
        window.renderFloorPlanUI();
    };

    window.addFloorPlanZone = async function() {
        const z = prompt('វាយឈ្មោះជាន់ ឬតំបន់ថ្មី (ឧ. ជាន់ទី ២, បន្ទប់ KTV, សួនច្បារ):');
        if (!z || !z.trim()) return;
        const cleanZ = z.trim();
        const fp = getFloorPlanData();
        if (!fp.zones.includes(cleanZ)) fp.zones.push(cleanZ);
        fpActiveZone = cleanZ;
        window.renderFloorPlanUI();
        await persistSysSettings();
        toast(`✅ បានបន្ថែមជាន់/តំបន់ "${fpActiveZone}"!`);
    };

    window.renameActiveFloorPlanZone = async function() {
        const fp = getFloorPlanData();
        const oldZ = fpActiveZone;
        if (!oldZ) return;
        const next = prompt(`ដូរឈ្មោះជាន់/តំបន់ "${oldZ}" ទៅជា៖`, oldZ);
        if (!next || !next.trim() || next.trim() === oldZ) return;
        const newZ = next.trim();
        if (fp.zones.includes(newZ)) return toast(`⚠️ ឈ្មោះជាន់ "${newZ}" មានរួចហើយ!`, true);
        fp.zones = fp.zones.map(z => (z === oldZ ? newZ : z));
        (fp.tables || []).forEach(t => { if (t && t.zone === oldZ) t.zone = newZ; });
        (fp.decor || []).forEach(d => { if (d && d.zone === oldZ) d.zone = newZ; });
        if (fp.zoneSettings && fp.zoneSettings[oldZ]) {
            fp.zoneSettings[newZ] = fp.zoneSettings[oldZ];
            delete fp.zoneSettings[oldZ];
        }
        fpActiveZone = newZ;
        window.renderFloorPlanUI();
        await persistSysSettings();
        toast(`✅ បានដូរឈ្មោះជាន់ទៅជា "${newZ}"!`);
    };

    window.deleteActiveFloorPlanZone = async function() {
        const fp = getFloorPlanData();
        const targetZ = fpActiveZone;
        if (!targetZ) return;
        if ((fp.zones || []).length <= 1) {
            return toast('⚠️ ត្រូវមានជាន់/តំបន់យ៉ាងតិច ១ ជានិច្ច មិនអាចលុបអស់បានទេ!', true);
        }
        const busyTables = (fp.tables || []).filter(t => t && t.zone === targetZ && findUnpaidInvoicesForTable(t.name).length > 0);
        if (busyTables.length > 0) {
            return toast(`⛔ ជាន់ "${targetZ}" កំពុងមានតុមានភ្ញៀវ (${busyTables.map(x => x.name).join(', ')})! សូមគិតលុយ ឬដូរតុសិន មុននឹងលុប។`, true);
        }
        const countInZone = (fp.tables || []).filter(t => t && t.zone === targetZ).length;
        const msg = countInZone > 0
            ? `ជាន់ "${targetZ}" មានតុចំនួន ${countInZone}។ ចុច OK ដើម្បីលុបទាំងជាន់ និងតុក្នុងជាន់នេះចោល (ឬ Cancel ដើម្បីបោះបង់)?`
            : `តើអ្នកពិតជាចង់លុបជាន់/តំបន់ "${targetZ}" មែនទេ?`;
        if (!confirm(msg)) return;

        fp.zones = fp.zones.filter(z => z !== targetZ);
        fp.tables = (fp.tables || []).filter(t => t && t.zone !== targetZ);
        fp.decor = (fp.decor || []).filter(d => d && d.zone !== targetZ);
        if (fp.zoneSettings) delete fp.zoneSettings[targetZ];
        fpActiveZone = fp.zones[0] || '';
        window.renderFloorPlanUI();
        await persistSysSettings();
        toast(`🗑️ បានលុបជាន់ "${targetZ}" រួចរាល់!`);
    };

    function isDuplicateTableName(fp, name, ignoreId = null) {
        const target = String(name || '').trim().toLowerCase();
        if (!target) return false;
        return (fp.tables || []).some(t =>
            t && t.id !== ignoreId && String(t.name || '').trim().toLowerCase() === target
        );
    }

    window.addFloorPlanTable = async function() {
        const name = (document.getElementById('fpNewName')?.value || '').trim();
        if (!name) return toast('⚠️ សូមបញ្ចូលឈ្មោះតុ!', true);
        const fp = getFloorPlanData();
        if (isDuplicateTableName(fp, name)) {
            return toast(`⚠️ ឈ្មោះតុ "${name}" មានរួចហើយ! សូមដាក់ឈ្មោះផ្សេងកុំឱ្យជាន់គ្នា។`, true);
        }
        const shape = document.getElementById('fpNewShape')?.value || 'square';
        const def = FP_SHAPE_DEFAULTS[shape] || FP_SHAPE_DEFAULTS.square;
        const w = Math.max(64, Math.min(440, parseInt(document.getElementById('fpNewW')?.value) || def.w));
        const h = Math.max(64, Math.min(340, parseInt(document.getElementById('fpNewH')?.value) || def.h));
        const seats = parseInt(document.getElementById('fpNewSeats')?.value) || 4;
        const zoneCount = fp.tables.filter(t => t.zone === fpActiveZone).length;
        const col = zoneCount % 5;
        const row = Math.floor(zoneCount / 5);
        fp.tables.push({
            id: 'TB_' + Date.now(),
            name,
            zone: fpActiveZone,
            x: 24 + col * (w + 24),
            y: 24 + row * (h + 24),
            w, h, rot: 0,
            shape,
            seats,
            color: ''
        });
        document.getElementById('fpNewName').value = '';
        window.renderFloorPlanUI();
        await persistSysSettings();
        toast(`✅ បានបន្ថែមតុ "${name}" (${w}×${h}px)!`);
    };

    window.addFloorPlanDecor = async function(kind) {
        const fp = getFloorPlanData();
        const preset = FP_DECOR_PRESETS[kind] || FP_DECOR_PRESETS.wall;
        const dCount = (fp.decor || []).filter(d => d && d.zone === fpActiveZone).length;
        fp.decor.push({
            id: 'DEC_' + Date.now(),
            kind,
            name: preset.name,
            zone: fpActiveZone,
            x: 30 + (dCount % 4) * 40,
            y: 30 + (dCount % 4) * 30,
            w: preset.w,
            h: preset.h,
            rot: 0,
            bg: preset.bg,
            border: preset.border
        });
        window.renderFloorPlanUI();
        await persistSysSettings();
        toast(`🧱 បានដាក់ "${preset.name}" លើប្លង់! អូស ឬពង្រីកជ្រុង ↘ បានតាមចិត្ត។`);
    };

    window.rotateFloorPlanItem = async function(kind, id, ev) {
        if (ev) ev.stopPropagation();
        const fp = getFloorPlanData();
        const arr = kind === 'decor' ? (fp.decor || []) : (fp.tables || []);
        const item = arr.find(x => x && x.id === id);
        if (!item) return;
        item.rot = ((Number(item.rot || 0) + 45) % 180);
        window.renderFloorPlanUI();
        await persistSysSettings();
    };

    window.editFloorPlanDecorLabel = async function(decId, ev) {
        if (ev) ev.stopPropagation();
        const fp = getFloorPlanData();
        const d = (fp.decor || []).find(x => x && x.id === decId);
        if (!d) return;
        const next = prompt('កែឈ្មោះសម្គាល់ធាតុប្លង់នេះ (ឧ. បារកាហ្វេ, ជញ្ជាំងកញ្ចក់, ទ្វារធំ)៖', d.name || '');
        if (next === null) return;
        d.name = next.trim();
        window.renderFloorPlanUI();
        await persistSysSettings();
    };

    window.deleteFloorPlanDecor = async function(decId, ev) {
        if (ev) ev.stopPropagation();
        const fp = getFloorPlanData();
        fp.decor = (fp.decor || []).filter(d => d && d.id !== decId);
        window.renderFloorPlanUI();
        await persistSysSettings();
    };

    window.autoArrangeFloorPlanZone = async function() {
        const fp = getFloorPlanData();
        const zc = getZoneCanvasCfg(fp, fpActiveZone);
        const zTables = fp.tables.filter(t => t && t.zone === fpActiveZone);
        if (zTables.length === 0) return;
        let curX = 24, curY = 24, rowMaxH = 0;
        const maxW = Math.max(600, zc.width - 24);
        zTables.forEach(t => {
            const dim = getTableDimensions(t);
            if (curX + dim.w > maxW && curX > 24) {
                curX = 24;
                curY += rowMaxH + 26;
                rowMaxH = 0;
            }
            t.x = curX;
            t.y = curY;
            curX += dim.w + 26;
            rowMaxH = Math.max(rowMaxH, dim.h);
        });
        window.renderFloorPlanUI();
        await persistSysSettings();
        toast('⊞ បានរៀបតុក្នុងជាន់នេះឱ្យស្មើជួរស្អាតរួចរាល់!');
    };

    window.openFloorPlanCanvasSettingsModal = function() {
        const fp = getFloorPlanData();
        const zc = getZoneCanvasCfg(fp, fpActiveZone);

        let modal = document.getElementById('skmFpCanvasCfgModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmFpCanvasCfgModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10037';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:440px; width:95%;">
                    <div class="modal-header">
                        <h2 id="fpCanvCfgTitle" style="font-size:17px; color:#c084fc;">📐 កំណត់ទំហំ & ផ្ទៃប្លង់ 2D</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmFpCanvasCfgModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:10px;">
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ទំហំប្លង់គំរូ (Presets):</label>
                            <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:6px;">
                                <button type="button" class="btn btn-outline" style="font-size:11.5px; justify-content:center;" onclick="document.getElementById('fpCanvW').value=860; document.getElementById('fpCanvH').value=440;">តូច (860×440)</button>
                                <button type="button" class="btn btn-outline" style="font-size:11.5px; justify-content:center;" onclick="document.getElementById('fpCanvW').value=1120; document.getElementById('fpCanvH').value=580;">មធ្យម (1120×580)</button>
                                <button type="button" class="btn btn-outline" style="font-size:11.5px; justify-content:center;" onclick="document.getElementById('fpCanvW').value=1480; document.getElementById('fpCanvH').value=780;">ធំ (1480×780)</button>
                            </div>
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                            <div><label style="font-size:12px; font-weight:800; display:block; margin-bottom:3px;">ទទឹងប្លង់ (px):</label><input id="fpCanvW" type="number" min="600" max="2400" step="20" class="form-control" style="width:100%;"></div>
                            <div><label style="font-size:12px; font-weight:800; display:block; margin-bottom:3px;">កម្ពស់ប្លង់ (px):</label><input id="fpCanvH" type="number" min="360" max="1600" step="20" class="form-control" style="width:100%;"></div>
                        </div>
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:3px;">ម៉ូដផ្ទៃខាងក្រោយ (Floor Style):</label>
                            <select id="fpCanvBgStyle" class="form-control" style="width:100%;">
                                <option value="dots">🔵 ចំណុចស្តង់ដារ (Dot Grid)</option>
                                <option value="tiles">⬜ ក្រឡាការ៉ូ (Tile Grid)</option>
                                <option value="wood">🪵 ឈើប្រណិតងងឹត (Dark Wood)</option>
                                <option value="clean">🌑 រលោងស្អាត (Clean Slate)</option>
                            </select>
                        </div>
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:3px;">🖼️ Link រូបប្លង់ហាងជា Background (ជាជម្រើស — ទុកទទេបើមិនប្រើ):</label>
                            <input id="fpCanvBgImg" class="form-control" placeholder="https://..." style="width:100%;">
                        </div>
                        <button type="button" class="btn btn-success" style="width:100%; padding:10px; margin-top:4px;" onclick="window.saveFloorPlanCanvasSettings()">💾 រក្សាទុកទំហំ & ផ្ទៃប្លង់</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        document.getElementById('fpCanvCfgTitle').innerText = `📐 ទំហំ & ផ្ទៃប្លង់ — ${fpActiveZone}`;
        document.getElementById('fpCanvW').value = zc.width;
        document.getElementById('fpCanvH').value = zc.height;
        document.getElementById('fpCanvBgStyle').value = zc.bgStyle;
        document.getElementById('fpCanvBgImg').value = zc.bgImage;
        modal.style.display = 'flex';
    };

    window.saveFloorPlanCanvasSettings = async function() {
        const fp = getFloorPlanData();
        if (!fp.zoneSettings) fp.zoneSettings = {};
        fp.zoneSettings[fpActiveZone] = {
            width: Math.max(600, Math.min(2400, parseInt(document.getElementById('fpCanvW')?.value) || 920)),
            height: Math.max(360, Math.min(1600, parseInt(document.getElementById('fpCanvH')?.value) || 460)),
            bgStyle: document.getElementById('fpCanvBgStyle')?.value || 'dots',
            bgImage: (document.getElementById('fpCanvBgImg')?.value || '').trim()
        };
        document.getElementById('skmFpCanvasCfgModal').style.display = 'none';
        window.renderFloorPlanUI();
        await persistSysSettings();
        toast(`✅ បានរក្សាទុកទំហំប្លង់ "${fpActiveZone}" រួចរាល់!`);
    };

    window.openEditFloorPlanTableModal = function(tbId, ev) {
        if (ev) ev.stopPropagation();
        const fp = getFloorPlanData();
        const tb = fp.tables.find(t => t.id === tbId);
        if (!tb) return;

        let modal = document.getElementById('skmFpEditTableModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmFpEditTableModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10035';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:450px; width:95%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px;">✏️ កែរូបរាង & ទំហំតុ (Edit Table)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmFpEditTableModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:10px;">
                        <input type="hidden" id="fpEditId">
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ឈ្មោះតុ (Table Name):</label>
                            <input id="fpEditName" class="form-control" style="width:100%;" placeholder="ឧ. តុលេខ 5 ឬ VIP 1" onkeydown="if(event.key==='Enter') window.saveEditFloorPlanTable()">
                        </div>
                        <div style="display:grid; grid-template-columns:1.3fr 0.7fr; gap:8px;">
                            <div>
                                <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">រូបរាងតុ (Shape):</label>
                                <select id="fpEditShape" class="form-control" style="width:100%;" onchange="window.onFpEditShapePreset()">
                                    <option value="square">⬜ ជ្រុងស្មើ (Square)</option>
                                    <option value="rect">▬ តុវែង (Rectangle)</option>
                                    <option value="round">⚪ មូល (Circle)</option>
                                    <option value="oval">⬭ ពងក្រពើ (Oval)</option>
                                    <option value="booth">🛋️ សាឡុង (VIP Booth)</option>
                                    <option value="room">🚪 បន្ទប់ (VIP / KTV)</option>
                                </select>
                            </div>
                            <div>
                                <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ចំនួនកៅអី:</label>
                                <input id="fpEditSeats" type="number" min="1" max="30" class="form-control" style="width:100%; text-align:center;">
                            </div>
                        </div>
                        <div>
                            <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:4px;">ទំហំតុរហ័ស (Size Presets):</label>
                            <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:5px;">
                                <button type="button" class="btn btn-outline" style="padding:4px; font-size:11px; justify-content:center;" onclick="document.getElementById('fpEditW').value=88; document.getElementById('fpEditH').value=78;">S (តូច)</button>
                                <button type="button" class="btn btn-outline" style="padding:4px; font-size:11px; justify-content:center;" onclick="document.getElementById('fpEditW').value=116; document.getElementById('fpEditH').value=96;">M (មធ្យម)</button>
                                <button type="button" class="btn btn-outline" style="padding:4px; font-size:11px; justify-content:center;" onclick="document.getElementById('fpEditW').value=164; document.getElementById('fpEditH').value=106;">L (ធំ)</button>
                                <button type="button" class="btn btn-outline" style="padding:4px; font-size:11px; justify-content:center;" onclick="document.getElementById('fpEditW').value=200; document.getElementById('fpEditH').value=128;">XL (VIP)</button>
                            </div>
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px;">
                            <div><label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">ទទឹង (W px):</label><input id="fpEditW" type="number" min="64" max="440" class="form-control" style="width:100%; text-align:center;"></div>
                            <div><label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">កម្ពស់ (H px):</label><input id="fpEditH" type="number" min="64" max="340" class="form-control" style="width:100%; text-align:center;"></div>
                            <div><label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">មុំបង្វិល (deg):</label>
                                <select id="fpEditRot" class="form-control" style="width:100%;">
                                    <option value="0">0°</option>
                                    <option value="45">45°</option>
                                    <option value="90">90°</option>
                                    <option value="135">135°</option>
                                </select>
                            </div>
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                            <div>
                                <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ជាន់ / តំបន់ (Zone):</label>
                                <select id="fpEditZone" class="form-control" style="width:100%;"></select>
                            </div>
                            <div>
                                <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ពណ៌តុពេលទំនេរ:</label>
                                <select id="fpEditColor" class="form-control" style="width:100%;">
                                    <option value="">🟢 បៃតងលំនាំដើម (Default)</option>
                                    <option value="#0ea5e9">🔵 ខៀវទឹកសមុទ្រ (Cyan)</option>
                                    <option value="#a855f7">🟣 ស្វាយ (VIP Purple)</option>
                                    <option value="#ec4899">🌸 ផ្កាឈូក (Pink)</option>
                                    <option value="#eab308">🟡 មាស (Gold)</option>
                                </select>
                            </div>
                        </div>
                        <div style="display:flex; gap:8px; margin-top:6px;">
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="document.getElementById('skmFpEditTableModal').style.display='none'">បោះបង់</button>
                            <button type="button" class="btn btn-success" style="flex:1.5;" onclick="window.saveEditFloorPlanTable()">💾 រក្សាទុក</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        const dim = getTableDimensions(tb);
        document.getElementById('fpEditId').value = tb.id;
        document.getElementById('fpEditName').value = tb.name || '';
        document.getElementById('fpEditShape').value = tb.shape || 'square';
        document.getElementById('fpEditSeats').value = tb.seats || 4;
        document.getElementById('fpEditW').value = dim.w;
        document.getElementById('fpEditH').value = dim.h;
        document.getElementById('fpEditRot').value = String(dim.rot || 0);
        document.getElementById('fpEditColor').value = tb.color || '';
        const zSel = document.getElementById('fpEditZone');
        if (zSel) {
            zSel.innerHTML = (fp.zones || ['ជាន់ទី ១']).map(z => `<option value="${esc(z)}">${esc(z)}</option>`).join('');
            zSel.value = tb.zone || fpActiveZone;
        }
        modal.style.display = 'flex';
        setTimeout(() => document.getElementById('fpEditName')?.focus(), 60);
    };

    window.onFpEditShapePreset = function() {
        const sh = document.getElementById('fpEditShape')?.value || 'square';
        const def = FP_SHAPE_DEFAULTS[sh] || FP_SHAPE_DEFAULTS.square;
        document.getElementById('fpEditW').value = def.w;
        document.getElementById('fpEditH').value = def.h;
    };

    window.saveEditFloorPlanTable = async function() {
        const fp = getFloorPlanData();
        const tbId = document.getElementById('fpEditId')?.value;
        const tb = fp.tables.find(t => t.id === tbId);
        if (!tb) return;

        const newName = (document.getElementById('fpEditName')?.value || '').trim();
        if (!newName) return toast('⚠️ សូមបញ្ចូលឈ្មោះតុ!', true);
        if (isDuplicateTableName(fp, newName, tbId)) {
            return toast(`⚠️ ឈ្មោះតុ "${newName}" មានរួចហើយ! សូមដាក់ឈ្មោះផ្សេងកុំឱ្យជាន់គ្នា។`, true);
        }
        const isRenaming = newName.toLowerCase() !== String(tb.name || '').trim().toLowerCase();
        if (isRenaming && findUnpaidInvoicesForTable(tb.name).length > 0) {
            return toast(`⛔ តុ "${tb.name}" កំពុងមានភ្ញៀវ! មិនអាចដូរឈ្មោះតុបានទេ (អាចកែរូបរាង ឬទំហំបានធម្មតា)។`, true);
        }

        tb.name = newName;
        tb.shape = document.getElementById('fpEditShape')?.value || 'square';
        tb.seats = Math.max(1, parseInt(document.getElementById('fpEditSeats')?.value) || 4);
        tb.w = Math.max(64, Math.min(440, parseInt(document.getElementById('fpEditW')?.value) || 112));
        tb.h = Math.max(64, Math.min(340, parseInt(document.getElementById('fpEditH')?.value) || 96));
        tb.rot = parseInt(document.getElementById('fpEditRot')?.value) || 0;
        tb.zone = document.getElementById('fpEditZone')?.value || tb.zone;
        tb.color = document.getElementById('fpEditColor')?.value || '';

        document.getElementById('skmFpEditTableModal').style.display = 'none';
        window.renderFloorPlanUI();
        await persistSysSettings();
        toast(`✅ បានកែសម្រួលតុ "${newName}" (${tb.w}×${tb.h}px) រួចរាល់!`);
    };

    window.deleteFloorPlanTable = async function(tbId, ev) {
        if (ev) ev.stopPropagation();
        const fp = getFloorPlanData();
        const tb = (fp.tables || []).find(t => t && t.id === tbId);
        if (tb && findUnpaidInvoicesForTable(tb.name).length > 0) {
            return toast(`⛔ តុ "${tb.name}" កំពុងមានភ្ញៀវ (វិក្កយបត្រមិនទាន់គិតលុយ)! សូមគិតលុយ ឬដូរតុសិន មុននឹងលុប។`, true);
        }
        fp.tables = fp.tables.filter(t => t.id !== tbId);
        window.renderFloorPlanUI();
        await persistSysSettings();
        toast('🗑️ បានលុបតុចេញពីប្លង់!');
    };

    function findUnpaidInvoicesForTable(tbName) {
        const target = String(tbName || '').trim().toLowerCase();
        if (!target) return [];
        return (window.invoices || []).filter(inv => {
            if (!inv) return false;
            const st = String(inv.status || 'unpaid').toLowerCase();
            if (st === 'paid' || st === 'cancelled' || st === 'void' || st === 'refunded') return false;
            const cust = String(inv.customerName || inv.customer || '').trim().toLowerCase();
            const note = String(inv.note || '').toLowerCase();
            return cust === target || note.includes(`[${target}]`);
        });
    }

    window.loadUnpaidInvoiceItemsToCart = function(invId) {
        const inv = (window.invoices || []).find(i => i && String(i.id || i.invoiceNo) === String(invId));
        if (!inv) return toast('⚠️ រកមិនឃើញវិក្កយបត្រនេះទេ!', true);
        const rawItems = Array.isArray(inv.items) ? inv.items : (Array.isArray(inv.cart) ? inv.cart : []);
        if (!rawItems.length) return toast('⚠️ វិក្កយបត្រនេះគ្មានបញ្ជីមុខទំនិញលម្អិតទេ!', true);

        const rate = window.cartRate || 4000;
        window.cart = rawItems.map((it, idx) => {
            const q = Math.max(1, parseInt(it.cartQty || it.qty || 1));
            const pr = parseFloat(it.price || 0) || 0;
            return {
                id: it.id || ('INV_ITEM_' + idx + '_' + Date.now()),
                name: it.name || it.itemName || 'Item',
                baseName: it.baseName || it.name || it.itemName || 'Item',
                price: pr,
                riel: parseFloat(it.riel) || Math.round(pr * rate),
                cartQty: q,
                qty: q,
                unit: it.unit || '',
                category: it.category || '',
                modifierLabel: it.modifierLabel || '',
                modifierExtra: parseFloat(it.modifierExtra) || 0
            };
        });
        window.__skmLoadedUnpaidInvId = inv.id || inv.invoiceNo;
        const cName = document.getElementById('posCustomerName');
        if (cName && (inv.customerName || inv.customer)) cName.value = inv.customerName || inv.customer;
        if (typeof window.renderCart === 'function') window.renderCart();
        const banner = document.getElementById('skmTableUnpaidBanner');
        if (banner) banner.style.display = 'none';
        toast(`📥 បានទាញ ${window.cart.length} មុខទំនិញពីវិក្កយបត្រ #${inv.id || inv.invoiceNo} ចូលកន្ត្រក!`);
    };

    window.selectFloorPlanTable = function(tbName) {
        if (fpEditMode) return;
        const cName = document.getElementById('posCustomerName');
        const tSel = document.getElementById('posTableSelect');
        if (tSel) {
            let opt = Array.from(tSel.options).find(o => o.value === tbName);
            if (!opt) {
                opt = document.createElement('option');
                opt.value = tbName; opt.textContent = tbName;
                tSel.appendChild(opt);
            }
            tSel.value = tbName;
        }
        if (cName) {
            cName.value = tbName;
            cName.style.borderLeft = '4px solid var(--success)';
        }
        document.getElementById('skmFloorPlanModal').style.display = 'none';
        if (typeof window.switchTab === 'function') {
            window.switchTab('pos', '🛒 ប្រព័ន្ធលក់ (Point of Sale)', document.getElementById('nav-pos'));
        }

        const sumBody = document.getElementById('cartSummaryBody');
        if (sumBody) {
            sumBody.classList.remove('collapsed');
            sumBody.style.display = '';
        }
        const checkoutArea = document.querySelector('.pos-checkout-btns') || document.getElementById('mobileCartContainer');
        if (checkoutArea) {
            checkoutArea.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            checkoutArea.style.transition = 'box-shadow 0.25s ease';
            checkoutArea.style.boxShadow = '0 0 0 3px rgba(16, 185, 129, 0.55)';
            setTimeout(() => { checkoutArea.style.boxShadow = ''; }, 1400);
        }

        const matchedInvs = findUnpaidInvoicesForTable(tbName);
        const cartItemsEl = document.getElementById('cartItems');
        let banner = document.getElementById('skmTableUnpaidBanner');
        if (!banner && cartItemsEl) {
            banner = document.createElement('div');
            banner.id = 'skmTableUnpaidBanner';
            banner.style.cssText = 'display:none; margin:8px 10px 4px; padding:9px 11px; border-radius:10px; background:rgba(245,158,11,0.14); border:1px solid #f59e0b; font-size:12px;';
            cartItemsEl.before(banner);
        }

        if (matchedInvs.length > 0) {
            const firstInv = matchedInvs[0];
            const invCode = firstInv.id || firstInv.invoiceNo || 'INV';
            const totAmt = parseFloat(firstInv.totalAmount || firstInv.total || 0).toFixed(2);
            if (banner) {
                banner.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <div><b style="color:#fbbf24;">🧾 ${esc(tbName)} មានវិក្កយបត្រមិនទាន់គិតលុយ</b><div style="font-size:11px; color:var(--text-muted);">#${esc(invCode)} • សរុប <b>$${totAmt}</b></div></div>
                    <button type="button" class="btn btn-warning" style="padding:5px 10px; font-size:11.5px;" onclick="window.loadUnpaidInvoiceItemsToCart('${escJsAttr(invCode)}')">📥 ទាញមុខទំនិញចូលកន្ត្រក</button>
                </div>`;
                banner.style.display = 'block';
            }
            if (!Array.isArray(window.cart) || window.cart.length === 0) {
                window.loadUnpaidInvoiceItemsToCart(invCode);
                if (typeof window.openCheckoutModal === 'function') {
                    setTimeout(() => window.openCheckoutModal(), 220);
                }
            }
            toast(`🧾 ជ្រើសរើស "${tbName}" — រកឃើញវិក្កយបត្រមិនទាន់គិតលុយ $${totAmt}!`);
        } else {
            if (banner) banner.style.display = 'none';
            if (Array.isArray(window.cart) && window.cart.length > 0 && typeof window.openCheckoutModal === 'function') {
                setTimeout(() => window.openCheckoutModal(), 180);
                toast(`🪑 ជ្រើសរើស "${tbName}" — កំពុងបើកផ្ទាំងគិតលុយ!`);
            } else {
                toast(`🪑 បានជ្រើសរើស "${tbName}" — ត្រៀមគិតលុយ/បន្ថែមទំនិញ!`);
            }
        }
    };

    // 🔄 Move Table / Merge Unpaid Table Bills Modal
    window.openMoveMergeTableModal = function() {
        const pf = getPF();
        if (!pf.floorPlan) return toast('⚠️ មុខងារប្លង់តុ 2D ត្រូវបានបិទដោយ Admin Settings!', true);

        const unpaidList = (window.invoices || []).filter(inv => {
            if (!inv) return false;
            const st = String(inv.status || 'unpaid').toLowerCase();
            return st !== 'paid' && st !== 'cancelled' && st !== 'void';
        });

        const fpTables = getFloorPlanData().tables || [];

        let modal = document.getElementById('skmMoveMergeModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmMoveMergeModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10036';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:460px; width:95%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px;">🔄 ដូរតុ ឬ បូកបញ្ចូលតុ (Move / Merge Table)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmMoveMergeModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:12px;">
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">1. ជ្រើសរើសវិក្កយបត្រ / តុដើម (មិនទាន់គិតលុយ):</label>
                            <select id="skmMmSourceInv" class="form-control" style="width:100%;"></select>
                        </div>
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">2. តុគោលដៅ (Target Table):</label>
                            <select id="skmMmTargetTable" class="form-control" style="width:100%;"></select>
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:6px;">
                            <button type="button" class="btn btn-primary" onclick="window.executeMoveTable()">🔄 ដូរតុ (Move)</button>
                            <button type="button" class="btn btn-warning" onclick="window.executeMergeTable()">🔀 បូកបញ្ចូលតុ (Merge)</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        const srcSel = document.getElementById('skmMmSourceInv');
        const dstSel = document.getElementById('skmMmTargetTable');
        if (srcSel) {
            srcSel.innerHTML = unpaidList.length
                ? unpaidList.map(inv => `<option value="${esc(inv.id || inv.invoiceNo)}">${esc(inv.customerName || inv.customer || 'ភ្ញៀវ')} — #${esc(inv.id || inv.invoiceNo)} ($${Number(inv.totalAmount || inv.total || 0).toFixed(2)})</option>`).join('')
                : '<option value="">-- គ្មានវិក្កយបត្រមិនទាន់គិតលុយទេ --</option>';
        }
        if (dstSel) {
            const curInputTbl = document.getElementById('posTableSelect')?.value || document.getElementById('posCustomerName')?.value || '';
            const names = [...new Set([...fpTables.map(t => t.name), curInputTbl, 'តុលេខ 1', 'តុលេខ 2', 'តុលេខ 3', 'តុលេខ 4', 'តុលេខ 5', 'VIP 1', 'VIP 2'].filter(Boolean))];
            dstSel.innerHTML = names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
        }
        modal.style.display = 'flex';
    };

    async function syncSingleOrderCloud(targetInv, deletedInvId = null) {
        if (!window.supabaseClient || !navigator.onLine) return;
        const br = getBranch();
        try {
            if (deletedInvId) {
                await window.supabaseClient.from('pos_orders').delete().eq('id', String(deletedInvId)).eq('branch_id', br);
            }
            if (targetInv) {
                const cleanItems = (Array.isArray(targetInv.items) ? targetInv.items : []).map(it => {
                    if (!it || typeof it !== 'object') return it;
                    const { image: _strip, ...rest } = it;
                    return rest;
                });
                const tot = Number(targetInv.totalAmount ?? targetInv.total ?? 0);
                const paid = targetInv.paidUsd != null ? Number(targetInv.paidUsd) : (targetInv.status === 'paid' ? tot : 0);
                await window.supabaseClient.from('pos_orders').upsert({
                    id: String(targetInv.id),
                    branch_id: br,
                    customer_name: String(targetInv.customerName || targetInv.customer || 'តុអាហារ'),
                    customer_phone: String(targetInv.customerPhone || ''),
                    total_amount: tot,
                    paid_amount: paid,
                    status: String(targetInv.status || 'unpaid'),
                    seller: String(targetInv.seller || (window.activeUser?.fullName || window.activeUser?.username || 'POS')),
                    order_data: cleanItems,
                    note: String(targetInv.note || ''),
                    timestamp: typeof targetInv.timestamp === 'number' ? targetInv.timestamp : Date.now()
                }, { onConflict: 'id' });
            }
        } catch (e) {}
    }

    async function saveInvoicesAfterTableOp(msg, updatedInv = null, deletedInvId = null) {
        if (typeof window.saveInvoices === 'function') await window.saveInvoices();
        else if (typeof window.getBranchKey === 'function') localStorage.setItem(window.getBranchKey('invoices_pro'), JSON.stringify(window.invoices || []));
        await syncSingleOrderCloud(updatedInv, deletedInvId);
        if (typeof window.renderUnpaid === 'function') window.renderUnpaid();
        window.renderFloorPlanUI();
        document.getElementById('skmMoveMergeModal').style.display = 'none';
        toast(msg);
    }

    window.executeMoveTable = async function() {
        const invId = document.getElementById('skmMmSourceInv')?.value;
        const dstTbl = document.getElementById('skmMmTargetTable')?.value;
        if (!invId || !dstTbl) return toast('⚠️ សូមជ្រើសរើសវិក្កយបត្រ និងតុគោលដៅ!', true);
        const inv = (window.invoices || []).find(i => i && String(i.id || i.invoiceNo) === String(invId));
        if (!inv) return;
        const oldName = inv.customerName || inv.customer || '';
        if (oldName.trim().toLowerCase() === dstTbl.trim().toLowerCase()) {
            return toast(`⚠️ តុដើម និងតុគោលដៅជាតុ "${dstTbl}" ដូចគ្នា! សូមជ្រើសរើសតុផ្សេង។`, true);
        }
        inv.customerName = dstTbl;
        if (inv.customer) inv.customer = dstTbl;
        inv.note = String(inv.note || '').replace(/\[[^\]]+\]/g, '').trim() + ` [${dstTbl}] (ដូរពី ${oldName})`;
        await saveInvoicesAfterTableOp(`🔄 បានដូរវិក្កយបត្រទៅ "${dstTbl}" រួចរាល់!`, inv, null);
        if (typeof window.skmLogRestaurantAction === 'function') {
            window.skmLogRestaurantAction('🔄 ដូរតុភ្ញៀវ', `${oldName} ➔ ${dstTbl}`, 1, `វិក្កយបត្រ #${inv.id}`);
        }
    };

    window.executeMergeTable = async function() {
        const invId = document.getElementById('skmMmSourceInv')?.value;
        const dstTbl = document.getElementById('skmMmTargetTable')?.value;
        if (!invId || !dstTbl) return toast('⚠️ សូមជ្រើសរើសវិក្កយបត្រ និងតុគោលដៅ!', true);
        const srcInv = (window.invoices || []).find(i => i && String(i.id || i.invoiceNo) === String(invId));
        if (!srcInv) return;

        const dstList = findUnpaidInvoicesForTable(dstTbl).filter(i => (i.id || i.invoiceNo) !== (srcInv.id || srcInv.invoiceNo));
        const srcItems = Array.isArray(srcInv.items) ? srcInv.items : [];
        const srcTot = parseFloat(srcInv.totalAmount || srcInv.total || 0) || 0;
        const oldName = srcInv.customerName || srcInv.customer || '';
        if (oldName.trim().toLowerCase() === dstTbl.trim().toLowerCase()) {
            return toast(`⚠️ តុដើម និងតុគោលដៅជាតុ "${dstTbl}" ដូចគ្នា! សូមជ្រើសរើសតុផ្សេង។`, true);
        }

        if (dstList.length > 0) {
            const targetInv = dstList[0];
            targetInv.items = [...(Array.isArray(targetInv.items) ? targetInv.items : []), ...srcItems];
            targetInv.totalAmount = Number(((parseFloat(targetInv.totalAmount || targetInv.total || 0) || 0) + srcTot).toFixed(2));
            targetInv.total = targetInv.totalAmount;
            window.invoices = (window.invoices || []).filter(i => i !== srcInv);
            await saveInvoicesAfterTableOp(`🔀 បានបូកបញ្ចូលវិក្កយបត្រចូល "${dstTbl}" ($${targetInv.totalAmount.toFixed(2)})!`, targetInv, srcInv.id);
            if (typeof window.skmLogRestaurantAction === 'function') {
                window.skmLogRestaurantAction('🔀 បូកតុបញ្ចូលគ្នា', `${oldName} + ${dstTbl}`, srcItems.length || 1, `សរុបថ្មី $${targetInv.totalAmount.toFixed(2)}`);
            }
        } else {
            srcInv.customerName = dstTbl;
            if (srcInv.customer) srcInv.customer = dstTbl;
            srcInv.note = String(srcInv.note || '').replace(/\[[^\]]+\]/g, '').trim() + ` [${dstTbl}]`;
            await saveInvoicesAfterTableOp(`🔄 បានផ្ទេរវិក្កយបត្រទៅ "${dstTbl}"!`, srcInv, null);
        }
    };

    window.renderFloorPlanUI = function() {
        window.__skmFpEditMode = fpEditMode;
        const fp = getFloorPlanData();
        const zBar = document.getElementById('skmFpZonesBar');
        const aCtrl = document.getElementById('skmFpAdminControls');
        const addForm = document.getElementById('skmFpAddForm');
        const hint = document.getElementById('skmFpEditHint');
        const canvas = document.getElementById('skmFpCanvas');
        if (!canvas) return;

        if (zBar) {
            zBar.innerHTML = fp.zones.map(z =>
                `<button type="button" class="btn ${z === fpActiveZone ? 'btn-primary' : 'btn-outline'}" style="padding:6px 12px; font-size:12.5px;" onclick="window._setFpZone('${escJsAttr(z)}')">${esc(z)}</button>`
            ).join('');
        }
        if (aCtrl) {
            if (!isManagerOrAdmin()) {
                aCtrl.innerHTML = '';
            } else if (!fpEditMode) {
                aCtrl.innerHTML = `<button type="button" class="btn btn-outline" style="padding:6px 12px; font-size:12.5px;" onclick="window.toggleFloorPlanEditMode()">✏️ រៀបចំប្លង់ (Edit)</button>
                    <button type="button" class="btn btn-outline" style="padding:6px 12px; font-size:12.5px; border-color:#f59e0b; color:#f59e0b;" onclick="window.openMoveMergeTableModal()">🔄 ដូរ / បូកតុ</button>`;
            } else {
                aCtrl.innerHTML = `
                    <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px;" onclick="window.renameActiveFloorPlanZone()">✏️ ដូរឈ្មោះជាន់</button>
                    <button type="button" class="btn btn-danger" style="padding:6px 10px; font-size:12px;" onclick="window.deleteActiveFloorPlanZone()">🗑️ លុបជាន់</button>
                    <button type="button" class="btn btn-success" style="padding:6px 12px; font-size:12.5px;" onclick="window.toggleFloorPlanEditMode()">💾 រួចរាល់ (Save Layout)</button>
                `;
            }
        }
        if (addForm) addForm.style.display = fpEditMode ? 'flex' : 'none';
        if (hint) hint.style.display = fpEditMode ? 'inline' : 'none';

        const zc = getZoneCanvasCfg(fp, fpActiveZone);
        canvas.style.width = zc.width + 'px';
        canvas.style.height = zc.height + 'px';
        canvas.style.touchAction = fpEditMode ? 'none' : 'pan-x pan-y';
        if (zc.bgImage) {
            canvas.style.backgroundColor = 'rgba(15,23,42,0.72)';
            canvas.style.backgroundImage = `linear-gradient(rgba(15,23,42,0.45), rgba(15,23,42,0.45)), url("${zc.bgImage.replace(/"/g, '')}")`;
            canvas.style.backgroundSize = 'cover';
            canvas.style.backgroundPosition = 'center';
        } else if (zc.bgStyle === 'tiles') {
            canvas.style.backgroundColor = 'rgba(15,23,42,0.62)';
            canvas.style.backgroundImage = 'linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)';
            canvas.style.backgroundSize = '40px 40px';
        } else if (zc.bgStyle === 'wood') {
            canvas.style.backgroundColor = '#271a12';
            canvas.style.backgroundImage = 'repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 2px, transparent 2px, transparent 28px)';
            canvas.style.backgroundSize = '100% 28px';
        } else if (zc.bgStyle === 'clean') {
            canvas.style.backgroundColor = 'rgba(15,23,42,0.68)';
            canvas.style.backgroundImage = 'none';
        } else {
            canvas.style.backgroundColor = 'rgba(15,23,42,0.55)';
            canvas.style.backgroundImage = 'radial-gradient(rgba(148,163,184,0.22) 1px, transparent 1px)';
            canvas.style.backgroundSize = '22px 22px';
        }

        const occMap = getTableOccupiedMap();
        const zoneTables = fp.tables.filter(t => t && t.zone === fpActiveZone);
        const zoneDecor = (fp.decor || []).filter(d => d && d.zone === fpActiveZone);

        if (zoneTables.length === 0 && zoneDecor.length === 0) {
            canvas.innerHTML = '<div style="text-align:center; padding-top:160px; color:var(--text-muted); font-size:14px;">មិនទាន់មានតុក្នុងជាន់នេះទេ។ ចុច «✏️ រៀបចំប្លង់» ដើម្បីបន្ថែមតុ ឬធាតុប្លង់!</div>';
            return;
        }

        const decorHtml = zoneDecor.map(d => {
            const dw = Math.max(20, parseInt(d.w) || 120);
            const dh = Math.max(14, parseInt(d.h) || 40);
            const drot = Number(d.rot || 0) || 0;
            const isThinWall = d.kind === 'wall' && dh <= 28;
            const dIdEsc = esc(d.id);
            const dIdJs = escJsAttr(d.id);
            const labelPart = !isThinWall
                ? `<span style="font-size:11.5px; font-weight:800; color:#e2e8f0; text-shadow:0 1px 3px rgba(0,0,0,0.7); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(d.name || '')}</span>`
                : '';
            const decControls = fpEditMode
                ? `<button type="button" title="កែឈ្មោះ" onclick="window.editFloorPlanDecorLabel('${dIdJs}', event)" style="position:absolute; top:-9px; left:-9px; width:20px; height:20px; border-radius:50%; border:none; background:#0ea5e9; color:#fff; font-size:10px; cursor:pointer;">✏️</button>` +
                  `<button type="button" title="បង្វិល 45°" onclick="window.rotateFloorPlanItem('decor','${dIdJs}', event)" style="position:absolute; top:-9px; left:15px; width:20px; height:20px; border-radius:50%; border:none; background:#8b5cf6; color:#fff; font-size:10px; cursor:pointer;">🔄</button>` +
                  `<button type="button" title="លុប" onclick="window.deleteFloorPlanDecor('${dIdJs}', event)" style="position:absolute; top:-9px; right:-9px; width:20px; height:20px; border-radius:50%; border:none; background:#ef4444; color:#fff; font-size:10px; cursor:pointer;">✕</button>` +
                  `<div class="skm-fp-resize-handle" data-kind="decor" data-ref="${dIdEsc}" title="អូសដើម្បីពង្រីក/បង្រួមទំហំ" style="position:absolute; bottom:-7px; right:-7px; width:18px; height:18px; border-radius:4px; background:#f59e0b; color:#0f172a; font-size:11px; font-weight:900; display:flex; align-items:center; justify-content:center; cursor:nwse-resize; box-shadow:0 2px 5px rgba(0,0,0,0.4);">↘</div>`
                : '';
            return `
                <div class="skm-fp-decor" data-decid="${dIdEsc}"
                     style="position:absolute; left:${d.x || 20}px; top:${d.y || 20}px; width:${dw}px; height:${dh}px; transform:rotate(${drot}deg); border-radius:8px; background:${d.bg || 'rgba(148,163,184,0.28)'}; border:1.5px solid ${d.border || '#94a3b8'}; display:flex; align-items:center; justify-content:center; text-align:center; padding:2px 6px; user-select:none; pointer-events:${fpEditMode ? 'auto' : 'none'}; cursor:${fpEditMode ? 'grab' : 'default'}; z-index:2; box-sizing:border-box;">
                    ${labelPart}${decControls}
                </div>`;
        }).join('');

        const tablesHtml = zoneTables.map(t => {
            const occ = occMap[String(t.name).toLowerCase()];
            const dim = getTableDimensions(t);
            const isRoom = t.shape === 'room';
            const customBorder = t.color || '#10b981';
            const bg = occ
                ? 'linear-gradient(135deg, rgba(245,158,11,0.34), rgba(239,68,68,0.28))'
                : (t.color
                    ? `linear-gradient(135deg, ${t.color}40, rgba(15,23,42,0.55))`
                    : 'linear-gradient(135deg, rgba(16,185,129,0.24), rgba(6,182,212,0.18))');
            const borderColor = occ ? '#f59e0b' : customBorder;
            const borderStyle = isRoom ? `2.5px dashed ${borderColor}` : `2px solid ${borderColor}`;
            const tIdEsc = esc(t.id);
            const tNameEsc = esc(t.name);
            const tIdJs = escJsAttr(t.id);
            const tNameJs = escJsAttr(t.name);
            const tbControls = fpEditMode
                ? `<button type="button" title="កែឈ្មោះ / រូបរាង / ទំហំ / ពណ៌" onclick="window.openEditFloorPlanTableModal('${tIdJs}', event)" style="position:absolute; top:-9px; left:-9px; width:24px; height:24px; border-radius:50%; border:none; background:#0ea5e9; color:#fff; font-size:11px; font-weight:900; cursor:pointer; box-shadow:0 2px 6px rgba(0,0,0,0.4);">✏️</button>` +
                  `<button type="button" title="បង្វិលតុ 45°" onclick="window.rotateFloorPlanItem('table','${tIdJs}', event)" style="position:absolute; top:-9px; left:19px; width:22px; height:22px; border-radius:50%; border:none; background:#8b5cf6; color:#fff; font-size:10px; font-weight:900; cursor:pointer; box-shadow:0 2px 6px rgba(0,0,0,0.4);">🔄</button>` +
                  `<button type="button" title="លុបតុ" onclick="window.deleteFloorPlanTable('${tIdJs}', event)" style="position:absolute; top:-9px; right:-9px; width:24px; height:24px; border-radius:50%; border:none; background:#ef4444; color:#fff; font-size:11px; font-weight:900; cursor:pointer; box-shadow:0 2px 6px rgba(0,0,0,0.4);">✕</button>` +
                  `<div class="skm-fp-resize-handle" data-kind="table" data-ref="${tIdEsc}" title="អូសដើម្បីពង្រីក/បង្រួមទំហំតុ" style="position:absolute; bottom:-7px; right:-7px; width:20px; height:20px; border-radius:5px; background:#f59e0b; color:#0f172a; font-size:12px; font-weight:900; display:flex; align-items:center; justify-content:center; cursor:nwse-resize; box-shadow:0 2px 6px rgba(0,0,0,0.45);">↘</div>`
                : '';
            let sitMetaHtml = '';
            if (occ) {
                const openObj = findUnpaidInvoicesForTable(t.name)[0];
                if (openObj) {
                    const elMin = Math.max(1, Math.floor((Date.now() - Number(openObj.timestamp || Date.now())) / 60000));
                    const hrs = Math.floor(elMin / 60);
                    const tTxt = hrs > 0 ? `${hrs}ម៉ ${elMin % 60}ន` : `${elMin}នាទី`;
                    const pTxt = openObj.guestCount ? ` • 👥${openObj.guestCount}` : '';
                    sitMetaHtml = `<div style="font-size:9.5px; font-weight:800; color:#fed7aa; margin-top:2px;">⏱️ ${tTxt}${pTxt}</div>`;
                }
            }
            const statusLine = occ
                ? `<div style="font-size:10.5px; font-weight:900; color:#fde047; background:rgba(0,0,0,0.5); padding:1px 7px; border-radius:999px; margin-top:2px;">$${occ.total.toFixed(2)}</div>${sitMetaHtml}`
                : `<div style="font-size:10px; font-weight:800; color:#34d399; margin-top:1px;">${fpEditMode ? (dim.w + '×' + dim.h) : 'ទំនេរ'}</div>`;
            return `
                <div class="skm-fp-node" data-tbid="${tIdEsc}"
                     style="position:absolute; left:${t.x || 20}px; top:${t.y || 20}px; width:${dim.w}px; height:${dim.h}px; transform:rotate(${dim.rot}deg); border-radius:${dim.radius}; background:${bg}; border:${borderStyle}; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; padding:6px; cursor:${fpEditMode ? 'grab' : 'pointer'}; user-select:none; box-shadow:0 8px 20px rgba(0,0,0,0.3); z-index:5; box-sizing:border-box;"
                     ${fpEditMode ? '' : `onclick="window.selectFloorPlanTable('${tNameJs}')"`}>
                    ${tbControls}
                    <div style="transform:rotate(${-dim.rot}deg); pointer-events:none; display:flex; flex-direction:column; align-items:center;">
                        <div style="font-weight:900; font-size:${dim.w < 92 ? '12px' : '14px'}; color:#fff; text-shadow:0 1px 4px rgba(0,0,0,0.65); line-height:1.2;">${tNameEsc}</div>
                        <div style="font-size:10.5px; color:#e2e8f0; margin-top:2px;">🪑 ${t.seats || 4}</div>
                        ${statusLine}
                    </div>
                </div>`;
        }).join('');

        canvas.innerHTML = decorHtml + tablesHtml;
        if (window._fpZoomScale && window._fpZoomScale !== 1) window.setFloorPlanZoom(window._fpZoomScale);

        if (fpEditMode) {
            const bindDragAndResize = (el, kind, id) => {
                el.addEventListener('pointerdown', (e) => {
                    if (e.target.tagName === 'BUTTON') return;
                    const isResize = e.target.classList.contains('skm-fp-resize-handle');
                    const arr = kind === 'decor' ? (fp.decor || []) : (fp.tables || []);
                    const obj = arr.find(x => x && x.id === id);
                    if (!obj) return;
                    const curW = kind === 'decor' ? (parseInt(obj.w) || 120) : getTableDimensions(obj).w;
                    const curH = kind === 'decor' ? (parseInt(obj.h) || 40) : getTableDimensions(obj).h;
                    fpDragging = {
                        kind, id,
                        mode: isResize ? 'resize' : 'move',
                        startX: e.clientX, startY: e.clientY,
                        origX: parseInt(obj.x) || 20, origY: parseInt(obj.y) || 20,
                        origW: curW, origH: curH
                    };
                    el.setPointerCapture(e.pointerId);
                    if (!isResize) el.style.cursor = 'grabbing';
                    e.stopPropagation();
                });

                el.addEventListener('pointermove', (e) => {
                    if (!fpDragging || fpDragging.id !== id || fpDragging.kind !== kind) return;
                    const arr = kind === 'decor' ? (fp.decor || []) : (fp.tables || []);
                    const obj = arr.find(x => x && x.id === id);
                    if (!obj) return;
                    const zScale = Number(window._fpZoomScale || 1) || 1;
                    const dx = (e.clientX - fpDragging.startX) / zScale;
                    const dy = (e.clientY - fpDragging.startY) / zScale;
                    if (fpDragging.mode === 'move') {
                        const nx = Math.max(6, Math.round((fpDragging.origX + dx) / 10) * 10);
                        const ny = Math.max(6, Math.round((fpDragging.origY + dy) / 10) * 10);
                        obj.x = nx; obj.y = ny;
                        el.style.left = nx + 'px';
                        el.style.top = ny + 'px';
                    } else {
                        const minW = kind === 'decor' ? 24 : 64;
                        const minH = kind === 'decor' ? 14 : 64;
                        const maxW = kind === 'decor' ? 900 : 440;
                        const maxH = kind === 'decor' ? 600 : 340;
                        let nw = Math.max(minW, Math.min(maxW, Math.round((fpDragging.origW + dx) / 10) * 10));
                        let nh = Math.max(minH, Math.min(maxH, Math.round((fpDragging.origH + dy) / 10) * 10));
                        if (kind === 'table' && obj.shape === 'round') {
                            const side = Math.max(nw, nh);
                            nw = side; nh = side;
                        }
                        obj.w = nw; obj.h = nh;
                        el.style.width = nw + 'px';
                        el.style.height = nh + 'px';
                    }
                });

                const finishDrag = () => {
                    if (fpDragging && fpDragging.id === id) {
                        const wasResize = fpDragging.mode === 'resize';
                        fpDragging = null;
                        el.style.cursor = 'grab';
                        if (wasResize) window.renderFloorPlanUI();
                    }
                };
                el.addEventListener('pointerup', finishDrag);
                el.addEventListener('pointercancel', finishDrag);
            };

            canvas.querySelectorAll('.skm-fp-node').forEach(node => bindDragAndResize(node, 'table', node.getAttribute('data-tbid')));
            canvas.querySelectorAll('.skm-fp-decor').forEach(node => bindDragAndResize(node, 'decor', node.getAttribute('data-decid')));
        }
    };

    window._fpZoomScale = 1;
    window.setFloorPlanZoom = function(mode) {
        const canvas = document.getElementById('skmFpCanvas');
        const wrap = document.getElementById('skmFpCanvasWrap');
        if (!canvas || !wrap) return;
        let z = 1;
        if (mode === 'fit') {
            const cW = parseFloat(canvas.style.width) || 920;
            const wW = Math.max(280, wrap.clientWidth - 8);
            z = Math.min(1, Math.max(0.45, Number((wW / cW).toFixed(2))));
        } else {
            z = Math.min(1.25, Math.max(0.45, parseFloat(mode) || 1));
        }
        window._fpZoomScale = z;
        canvas.style.transformOrigin = 'top left';
        canvas.style.transform = `scale(${z})`;
        const lbl = document.getElementById('skmFpZoomLbl');
        if (lbl) lbl.textContent = Math.round(z * 100) + '%';
    };
    window._setFpZone = function(z) { fpActiveZone = z; window.renderFloorPlanUI(); };
    window.refreshFloorPlanStatus = function() {
        const m = document.getElementById('skmFloorPlanModal');
        if (m && m.style.display === 'flex') window.renderFloorPlanUI();
    };

    // =========================================================
    // 5. COMBO SETS / RECIPE AUTO STOCK DEDUCTION
    // =========================================================
    let draftComboComponents = [];

    function getComboSets() {
        if (!window.sysSettings) window.sysSettings = {};
        if (!Array.isArray(window.sysSettings.comboSets)) window.sysSettings.comboSets = [];
        return window.sysSettings.comboSets;
    }

    window.openComboSetsModal = function() {
        const pf = getPF();
        if (!pf.comboSets) return toast('⚠️ មុខងារឈុត Combo ត្រូវបានបិទដោយ Admin Settings!', true);
        draftComboComponents = [];
        let modal = document.getElementById('skmComboModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmComboModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10026';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:760px; width:96%;">
                    <div class="modal-header">
                        <h2 style="font-size:18px;">🍱 ឈុតទំនិញ Combo & កាត់ស្តុកស្វ័យប្រវត្តិ (Combo Sets)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmComboModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:76vh; overflow-y:auto;">
                        <div id="skmComboCreatorBox" style="background:rgba(16,185,129,0.06); border:1px dashed var(--success); border-radius:12px; padding:14px; margin-bottom:16px;">
                            <div style="font-weight:900; font-size:13.5px; color:var(--success); margin-bottom:8px;">➕ បង្កើតឈុត Combo ថ្មី (Admin / Manager):</div>
                            <div style="display:grid; grid-template-columns:2fr 1fr; gap:8px; margin-bottom:8px;">
                                <input id="comboNameInp" class="form-control" placeholder="ឈ្មោះឈុត (ឧ. Burger Set 1, កាហ្វេ + នំបុ័ង)">
                                <input id="comboPriceInp" type="number" step="0.01" class="form-control" placeholder="តម្លៃឈុត ($)">
                            </div>
                            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                                <select id="comboCompSel" class="form-control" style="flex:2; min-width:180px;"></select>
                                <input id="comboCompQty" type="number" min="1" value="1" class="form-control" style="width:75px; text-align:center;">
                                <button type="button" class="btn btn-outline" onclick="window.addDraftComboComp()">➕ បញ្ចូលគ្រឿងផ្សំ</button>
                            </div>
                            <div id="comboDraftList" style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:10px;"></div>
                            <button type="button" class="btn btn-success" style="width:100%;" onclick="window.saveNewComboSet()">💾 រក្សាទុកឈុត Combo នេះ</button>
                        </div>

                        <h4 style="font-size:14px; margin-bottom:10px;">🛍️ បញ្ជីឈុត Combo (ចុច «➕ ដាក់កន្ត្រក» ដើម្បីលក់):</h4>
                        <div id="skmComboCardsGrid" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:10px;"></div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }
        window.renderComboSetsUI();
        modal.style.display = 'flex';
    };

    window.addDraftComboComp = function() {
        const pid = document.getElementById('comboCompSel')?.value;
        const qty = Math.max(1, parseInt(document.getElementById('comboCompQty')?.value) || 1);
        const prod = (window.inventory || []).find(p => p && String(p.id) === String(pid));
        if (!prod) return;
        const ex = draftComboComponents.find(c => String(c.id) === String(prod.id));
        if (ex) ex.qty += qty;
        else draftComboComponents.push({ id: prod.id, name: prod.name, qty });
        window.renderDraftComboComps();
    };

    window.removeDraftComboComp = function(idx) { draftComboComponents.splice(idx, 1); window.renderDraftComboComps(); };

    window.renderDraftComboComps = function() {
        const box = document.getElementById('comboDraftList');
        if (!box) return;
        box.innerHTML = draftComboComponents.map((c, idx) =>
            `<span style="display:inline-flex; align-items:center; gap:6px; background:var(--bg-card); border:1px solid var(--border); padding:4px 10px; border-radius:999px; font-size:12px; font-weight:800;">
                ${esc(c.name)} ×${c.qty}
                <button type="button" style="border:none; background:none; color:var(--danger); cursor:pointer; font-weight:900;" onclick="window.removeDraftComboComp(${idx})">✕</button>
            </span>`
        ).join('') || '<span style="font-size:12px; color:var(--text-muted);">មិនទាន់បានជ្រើសរើសទំនិញផ្សំចូលឈុតទេ...</span>';
    };

    window.saveNewComboSet = async function() {
        if (!isManagerOrAdmin()) return toast('⛔ មានតែ Admin/Manager ប៉ុណ្ណោះអាចបង្កើត Combo បាន!', true);
        const name = (document.getElementById('comboNameInp')?.value || '').trim();
        const price = parseFloat(document.getElementById('comboPriceInp')?.value) || 0;
        if (!name || price <= 0) return toast('⚠️ សូមបញ្ចូលឈ្មោះឈុត និងតម្លៃលក់ ($)!', true);
        if (draftComboComponents.length === 0) return toast('⚠️ សូមបន្ថែមទំនិញផ្សំយ៉ាងហោចណាស់ ១ មុខ!', true);

        const combos = getComboSets();
        combos.unshift({
            id: 'COMBO_' + Date.now(),
            name,
            price,
            items: JSON.parse(JSON.stringify(draftComboComponents))
        });
        document.getElementById('comboNameInp').value = '';
        document.getElementById('comboPriceInp').value = '';
        draftComboComponents = [];
        window.renderComboSetsUI();
        await persistSysSettings();
        toast(`✅ បានបង្កើតឈុត "${name}" រួចរាល់!`);
    };

    window.deleteComboSet = async function(idx) {
        if (!isManagerOrAdmin()) return;
        const combos = getComboSets();
        combos.splice(idx, 1);
        window.renderComboSetsUI();
        await persistSysSettings();
        toast('🗑️ បានលុបឈុត Combo!');
    };

    window.addComboToPosCart = function(comboId) {
        const combo = getComboSets().find(c => c.id === comboId);
        if (!combo) return;
        // Verify component stock unless preorder is enabled
        if (!(window.sysSettings && window.sysSettings.preorder)) {
            for (const comp of (combo.items || [])) {
                const p = (window.inventory || []).find(i => i && String(i.id) === String(comp.id));
                if (typeof window.isRestaurantUnlimitedItem === 'function' && window.isRestaurantUnlimitedItem(p || comp)) continue;
                const avail = p ? (parseInt(p.qty) || 0) : 0;
                if (avail < comp.qty) {
                    return toast(`⚠️ ស្តុក "${comp.name}" សល់តែ ${avail} មិនគ្រប់សម្រាប់ឈុតនេះទេ!`, true);
                }
            }
        }
        if (!window.cart) window.cart = [];
        const ex = window.cart.find(c => c && c.id === combo.id);
        if (ex) {
            ex.cartQty++; ex.qty = ex.cartQty;
        } else {
            window.cart.push({
                id: combo.id,
                name: `🍱 ${combo.name}`,
                baseName: `🍱 ${combo.name}`,
                price: combo.price,
                riel: Math.round(combo.price * (window.cartRate || 4000)),
                unit: 'ឈុត',
                category: 'Combo',
                isCombo: true,
                comboItems: combo.items,
                cartQty: 1,
                qty: 1
            });
        }
        if (typeof window.playBeep === 'function') window.playBeep();
        if (typeof window.renderCart === 'function') window.renderCart();
        document.getElementById('skmComboModal').style.display = 'none';
        toast(`✅ បានដាក់ឈុត "${combo.name}" ចូលកន្ត្រក!`);
    };

    window.renderComboSetsUI = function() {
        const creator = document.getElementById('skmComboCreatorBox');
        if (creator) creator.style.display = isManagerOrAdmin() ? 'block' : 'none';
        const sel = document.getElementById('comboCompSel');
        if (sel) {
            sel.innerHTML = (window.inventory || []).filter(Boolean).map(p =>
                `<option value="${esc(p.id)}">${esc(p.name)} (សល់: ${p.qty})</option>`
            ).join('');
        }
        window.renderDraftComboComps();
        const grid = document.getElementById('skmComboCardsGrid');
        if (!grid) return;
        const combos = getComboSets();
        if (combos.length === 0) {
            grid.innerHTML = '<div style="grid-column:1/-1; text-align:center; padding:24px; color:var(--text-muted);">មិនទាន់មានឈុត Combo ទេ។</div>';
            return;
        }
        grid.innerHTML = combos.map((c, idx) => `
            <div style="background:var(--bg-dark); border:1px solid var(--border); border-radius:14px; padding:14px; display:flex; flex-direction:column; gap:8px;">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:6px;">
                    <b style="font-size:14.5px; color:var(--text-main);">🍱 ${esc(c.name)}</b>
                    <b style="font-size:16px; color:var(--success);">$${Number(c.price).toFixed(2)}</b>
                </div>
                <div style="font-size:11.5px; color:var(--text-muted); line-height:1.5;">
                    ${(c.items || []).map(it => `• ${esc(it.name)} ×${it.qty}`).join('<br>')}
                </div>
                <div style="display:flex; gap:6px; margin-top:auto;">
                    <button type="button" class="btn btn-primary" style="flex:1; padding:7px; font-size:12px;" onclick="window.addComboToPosCart('${escJsAttr(c.id)}')">➕ ដាក់កន្ត្រក</button>
                    ${isManagerOrAdmin() ? `<button type="button" class="btn btn-danger" style="padding:7px 10px; font-size:12px;" onclick="window.deleteComboSet(${idx})">🗑️</button>` : ''}
                </div>
            </div>`).join('');
    };

    // =========================================================
    // 6. SHIFT MANAGEMENT & CASH DRAWER DISCREPANCY LOG
    // =========================================================
    function getShiftStore() {
        if (!window.sysSettings) window.sysSettings = {};
        if (!window.sysSettings.shiftData) {
            window.sysSettings.shiftData = { activeShift: null, history: [] };
        }
        return window.sysSettings.shiftData;
    }

    function computeShiftLiveStats(shift) {
        if (!shift) return { salesCash: 0, salesCount: 0, expenses: 0, expectedUsd: 0 };
        const startMs = shift.openedAt || 0;
        let salesCash = 0, salesCount = 0, expenses = 0;
        (window.invoices || []).forEach(inv => {
            if (!inv) return;
            const st = String(inv.status || 'unpaid').toLowerCase();
            if (st === 'cancelled' || st === 'void' || st === 'refunded') return;
            const ts = (st === 'paid' && inv.paidAt) ? Number(inv.paidAt) : Number(inv.timestamp || 0);
            if (ts >= startMs) {
                const amt = st === 'paid'
                    ? (parseFloat(inv.totalAmount || inv.total || 0) || 0)
                    : (parseFloat(inv.paidUsd || inv.paidAmount || 0) || 0);
                if (st === 'paid' || amt > 0) {
                    salesCount++;
                    salesCash += amt;
                }
            }
        });
        (window.expenses || []).forEach(e => {
            if (!e) return;
            if ((e.timestamp || 0) >= startMs) expenses += parseFloat(e.amount || 0);
        });
        const expectedUsd = (parseFloat(shift.openingUsd) || 0) + salesCash - expenses;
        return { salesCash, salesCount, expenses, expectedUsd };
    }

    window.openShiftManagementModal = function() {
        const pf = getPF();
        if (!pf.shiftManagement) return toast('⚠️ មុខងារគ្រប់គ្រងវេនលក់ ត្រូវបានបិទដោយ Admin Settings!', true);

        let modal = document.getElementById('skmShiftModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmShiftModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10027';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:740px; width:96%;">
                    <div class="modal-header">
                        <h2 style="font-size:18px;">⏱️ គ្រប់គ្រងវេនលក់ & ផ្ទៀងផ្ទាត់ទូរប្រាក់ (Shift & Discrepancy)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmShiftModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:76vh; overflow-y:auto;">
                        <div id="skmShiftActivePanel" style="margin-bottom:18px;"></div>
                        <h4 style="font-size:14px; margin-bottom:8px;">📜 ប្រវត្តិបិទវេនលក់ & លុយបាត់/លើស (Shift Discrepancy Log)</h4>
                        <div class="table-responsive">
                            <table style="font-size:12.5px;">
                                <thead><tr><th>ម៉ោងបើក - បិទ</th><th>បុគ្គលិក</th><th>ដើមគ្រា</th><th>លក់បាន</th><th>រំពឹងទុក</th><th>រាប់ជាក់ស្តែង</th><th>លើស / ខ្វះ</th></tr></thead>
                                <tbody id="skmShiftHistoryBody"></tbody>
                            </table>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }
        window.renderShiftModalUI();
        modal.style.display = 'flex';
    };

    window.renderShiftModalUI = function() {
        const store = getShiftStore();
        const panel = document.getElementById('skmShiftActivePanel');
        const histBody = document.getElementById('skmShiftHistoryBody');
        const rate = window.cartRate || 4000;

        if (panel) {
            if (!store.activeShift) {
                panel.innerHTML = `
                    <div style="background:rgba(16,185,129,0.08); border:1.5px dashed var(--success); border-radius:14px; padding:18px; text-align:center;">
                        <div style="font-size:16px; font-weight:900; color:var(--success); margin-bottom:8px;">🟢 មិនទាន់បានបើកវេនលក់ទេ (No Active Shift)</div>
                        <p style="font-size:12.5px; color:var(--text-muted); margin-bottom:14px;">បញ្ចូលប្រាក់ដើមគ្រាក្នុងទូរ (Starting Cash Float) មុនចាប់ផ្តើមលក់៖</p>
                        <div style="display:flex; gap:10px; max-width:420px; margin:0 auto 14px;">
                            <div style="flex:1; text-align:left;"><label style="font-size:12px;">ប្រាក់ដើម ($):</label><input id="shOpenUsd" type="number" step="0.01" value="0" class="form-control" style="width:100%; text-align:center; font-weight:900;"></div>
                            <div style="flex:1; text-align:left;"><label style="font-size:12px;">ប្រាក់ដើម (៛):</label><input id="shOpenKhr" type="number" step="100" value="0" class="form-control" style="width:100%; text-align:center; font-weight:900;"></div>
                        </div>
                        <button type="button" class="btn btn-success" style="padding:10px 28px; font-size:14.5px;" onclick="window.startNewPosShift()">🔓 បើកវេនលក់ឥឡូវនេះ (Open Shift)</button>
                    </div>`;
            } else {
                const s = store.activeShift;
                const st = computeShiftLiveStats(s);
                panel.innerHTML = `
                    <div style="background:rgba(56,189,248,0.08); border:1.5px solid var(--primary); border-radius:14px; padding:16px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
                            <div>
                                <div style="font-size:15px; font-weight:900; color:var(--primary);">🟢 វេនកំពុងដំណើរការ — 👤 ${esc(s.cashier)}</div>
                                <div style="font-size:12px; color:var(--text-muted);">បើកម៉ោង៖ ${new Date(s.openedAt).toLocaleString('km-KH')}</div>
                            </div>
                            <span style="background:rgba(16,185,129,0.18); color:var(--success); padding:4px 12px; border-radius:999px; font-weight:900; font-size:12px;">វិក្កយបត្រក្នុងវេន៖ ${st.salesCount}</span>
                        </div>
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(135px, 1fr)); gap:8px; margin-bottom:14px;">
                            <div style="background:var(--bg-card); padding:10px; border-radius:10px; border:1px solid var(--border);"><small style="color:var(--text-muted);">ប្រាក់ដើមគ្រា</small><div style="font-size:17px; font-weight:900;">$${Number(s.openingUsd).toFixed(2)}</div></div>
                            <div style="background:var(--bg-card); padding:10px; border-radius:10px; border:1px solid var(--border);"><small style="color:var(--text-muted);">ចំណូលលក់ក្នុងវេន</small><div style="font-size:17px; font-weight:900; color:var(--success);">+$${st.salesCash.toFixed(2)}</div></div>
                            <div style="background:var(--bg-card); padding:10px; border-radius:10px; border:1px solid var(--border);"><small style="color:var(--text-muted);">ចំណាយក្នុងវេន</small><div style="font-size:17px; font-weight:900; color:var(--danger);">-$${st.expenses.toFixed(2)}</div></div>
                            <div style="background:var(--bg-card); padding:10px; border-radius:10px; border:1px solid var(--primary);"><small style="color:var(--primary); font-weight:800;">ប្រាក់រំពឹងទុកក្នុងទូរ</small><div style="font-size:18px; font-weight:900; color:var(--primary);">$${st.expectedUsd.toFixed(2)}</div></div>
                        </div>
                        <div style="background:rgba(0,0,0,0.06); padding:12px; border-radius:12px;">
                            <div style="font-size:12.5px; font-weight:800; margin-bottom:8px;">💵 រាប់សាច់ប្រាក់ជាក់ស្តែងក្នុងទូរដើម្បីបិទវេន (Actual Counted Cash):</div>
                            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:end;">
                                <div style="flex:1; min-width:120px;"><label style="font-size:11.5px;">រាប់ជាក់ស្តែង ($):</label><input id="shCloseUsd" type="number" step="0.01" placeholder="${st.expectedUsd.toFixed(2)}" class="form-control" style="width:100%; font-weight:900;" oninput="window.previewShiftDiff(${st.expectedUsd})"></div>
                                <div style="flex:1; min-width:120px;"><label style="font-size:11.5px;">រាប់ជាក់ស្តែង (៛):</label><input id="shCloseKhr" type="number" step="100" value="0" class="form-control" style="width:100%; font-weight:900;" oninput="window.previewShiftDiff(${st.expectedUsd})"></div>
                                <div style="flex:1.2; min-width:150px;"><label style="font-size:11.5px;">ចំណាំ (Note):</label><input id="shCloseNote" type="text" placeholder="មូលហេតុបាត់/លើស..." class="form-control" style="width:100%;"></div>
                            </div>
                            <div id="shLiveDiffPreview" style="margin:10px 0; font-size:14px; font-weight:900; text-align:center;"></div>
                            <button type="button" class="btn btn-danger" style="width:100%; padding:10px;" onclick="window.closeActivePosShift()">🔒 បញ្ជាក់បិទវេន & កត់ត្រា (Close Shift)</button>
                        </div>
                    </div>`;
            }
        }

        if (histBody) {
            histBody.innerHTML = (store.history || []).slice(0, 30).map(h => {
                const diff = Number(h.diffUsd || 0);
                const diffHtml = Math.abs(diff) < 0.01
                    ? '<span style="color:var(--success); font-weight:900;">✓ ត្រូវគ្នា ($0.00)</span>'
                    : (diff > 0
                        ? `<span style="color:#38bdf8; font-weight:900;">+$${diff.toFixed(2)} (លើស)</span>`
                        : `<span style="color:var(--danger); font-weight:900;">-$${Math.abs(diff).toFixed(2)} (ខ្វះ)</span>`);
                return `<tr>
                    <td style="font-size:11.5px;">${esc(h.openedStr)}<br>➔ ${esc(h.closedStr)}</td>
                    <td><b>${esc(h.cashier)}</b>${h.note ? `<br><small style="color:var(--text-muted);">${esc(h.note)}</small>` : ''}</td>
                    <td>$${Number(h.openingUsd).toFixed(2)}</td>
                    <td style="color:var(--success);">$${Number(h.salesCash).toFixed(2)}</td>
                    <td><b>$${Number(h.expectedUsd).toFixed(2)}</b></td>
                    <td><b>$${Number(h.actualUsd).toFixed(2)}</b></td>
                    <td>${diffHtml}</td>
                </tr>`;
            }).join('') || '<tr><td colspan="7" style="text-align:center; padding:18px; color:var(--text-muted);">មិនទាន់មានប្រវត្តិបិទវេនទេ</td></tr>';
        }
    };

    window.previewShiftDiff = function(expectedUsd) {
        const u = parseFloat(document.getElementById('shCloseUsd')?.value) || 0;
        const k = parseFloat(document.getElementById('shCloseKhr')?.value) || 0;
        const actual = u + (k / (window.cartRate || 4000));
        const diff = actual - expectedUsd;
        const el = document.getElementById('shLiveDiffPreview');
        if (!el) return;
        if (Math.abs(diff) < 0.01) {
            el.style.color = 'var(--success)';
            el.innerText = `✅ ត្រូវគ្នា ១០០%! (រាប់បាន $${actual.toFixed(2)})`;
        } else if (diff > 0) {
            el.style.color = '#38bdf8';
            el.innerText = `➕ លើសប្រាក់ +$${diff.toFixed(2)} (រាប់បាន $${actual.toFixed(2)} ទល់នឹង $${expectedUsd.toFixed(2)})`;
        } else {
            el.style.color = 'var(--danger)';
            el.innerText = `⚠️ ខ្វះប្រាក់ -$${Math.abs(diff).toFixed(2)} (រាប់បាន $${actual.toFixed(2)} ទល់នឹង $${expectedUsd.toFixed(2)})`;
        }
    };

    window.startNewPosShift = async function() {
        const u = parseFloat(document.getElementById('shOpenUsd')?.value) || 0;
        const k = parseFloat(document.getElementById('shOpenKhr')?.value) || 0;
        const openingUsd = u + (k / (window.cartRate || 4000));
        const cashier = window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'Admin';
        const store = getShiftStore();
        store.activeShift = {
            id: 'SH_' + Date.now(),
            cashier,
            openedAt: Date.now(),
            openingUsd
        };
        window.renderShiftModalUI();
        window.syncAdvancedPosButtons();
        await persistSysSettings();
        toast(`✅ បានបើកវេនលក់ដោយ ${cashier} (ដើមគ្រា $${openingUsd.toFixed(2)})!`);
    };

    window.closeActivePosShift = async function() {
        const store = getShiftStore();
        const s = store.activeShift;
        if (!s) return;
        const st = computeShiftLiveStats(s);
        const uRaw = document.getElementById('shCloseUsd')?.value;
        const u = uRaw === '' ? st.expectedUsd : (parseFloat(uRaw) || 0);
        const k = parseFloat(document.getElementById('shCloseKhr')?.value) || 0;
        const actualUsd = u + (k / (window.cartRate || 4000));
        const diffUsd = actualUsd - st.expectedUsd;
        const note = (document.getElementById('shCloseNote')?.value || '').trim();

        const record = {
            id: s.id,
            cashier: s.cashier,
            openedAt: s.openedAt,
            closedAt: Date.now(),
            openedStr: new Date(s.openedAt).toLocaleString('km-KH'),
            closedStr: new Date().toLocaleString('km-KH'),
            openingUsd: s.openingUsd,
            salesCash: st.salesCash,
            expenses: st.expenses,
            expectedUsd: st.expectedUsd,
            actualUsd,
            diffUsd,
            note
        };
        store.history.unshift(record);
        store.history = store.history.slice(0, 60);
        store.activeShift = null;

        window.renderShiftModalUI();
        window.syncAdvancedPosButtons();
        await persistSysSettings();

        // Optional Telegram alert if telegramZReport is enabled
        const pf = getPF();
        const sys = window.sysSettings || {};
        const tok = (sys.orderTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
        const cid = (sys.orderTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
        if (pf.telegramZReport && tok && cid && navigator.onLine) {
            const diffTxt = Math.abs(diffUsd) < 0.01 ? '✅ ត្រូវគ្នា ($0.00)' : (diffUsd > 0 ? `➕ លើស +$${diffUsd.toFixed(2)}` : `⚠️ ខ្វះ -$${Math.abs(diffUsd).toFixed(2)}`);
            const msg = `⏱️ <b>របាយការណ៍បិទវេនលក់ (Shift Closed)</b>\n🏪 ហាង: <b>${esc(window.shopName || getBranch())}</b>\n👤 បុគ្គលិក: ${esc(record.cashier)}\n🕒 ${record.openedStr} ➔ ${record.closedStr}\n━━━━━━━━━━━━━━━\n💵 ដើមគ្រា: $${record.openingUsd.toFixed(2)}\n💰 ចំណូលក្នុងវេន: +$${record.salesCash.toFixed(2)}\n📉 ចំណាយក្នុងវេន: -$${record.expenses.toFixed(2)}\n📊 ប្រាក់រំពឹងទុក: <b>$${record.expectedUsd.toFixed(2)}</b>\n🧾 រាប់ជាក់ស្តែង: <b>$${record.actualUsd.toFixed(2)}</b>\n⚖️ <b>ផ្ទៀងផ្ទាត់៖ ${diffTxt}</b>` + (note ? `\n📝 ចំណាំ: ${esc(note)}` : '');
            fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: cid, text: msg, parse_mode: 'HTML' })
            }).catch(() => {});
        }
        toast('✅ បានបិទវេនលក់ និងកត់ត្រាទូរប្រាក់រួចរាល់!');
    };

    // =========================================================
    // 7. MULTI-WAREHOUSE LOCATIONS & INTERNAL STOCK TRANSFER
    // =========================================================
    function getWarehouseData() {
        if (!window.sysSettings) window.sysSettings = {};
        const defaultListRaw = window.sysSettings.warehousesList || 'ហាងគោល (Main), ឃ្លាំង BKK, ឃ្លាំង TK';
        const configuredNames = String(defaultListRaw).split(',').map(s => s.trim()).filter(Boolean);
        if (!window.sysSettings.warehouseData) {
            window.sysSettings.warehouseData = { warehouses: configuredNames, stockMap: {}, logs: [] };
        } else if (configuredNames.length > 0) {
            configuredNames.forEach(w => {
                if (!window.sysSettings.warehouseData.warehouses.includes(w)) {
                    window.sysSettings.warehouseData.warehouses.push(w);
                }
            });
        }
        return window.sysSettings.warehouseData;
    }

    window.openMultiWarehouseModal = function() {
        const pf = getPF();
        if (!pf.multiWarehouse) return toast('⚠️ មុខងារឃ្លាំងស្តុកច្រើនទីតាំង ត្រូវបានបិទដោយ Admin Settings!', true);
        if (!isManagerOrAdmin()) return toast('⛔ មុខងារគ្រប់គ្រងឃ្លាំងសម្រាប់តែ Admin ឬ Manager ប៉ុណ្ណោះ!', true);

        let modal = document.getElementById('skmWarehouseModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmWarehouseModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10028';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:860px; width:96%;">
                    <div class="modal-header">
                        <h2 style="font-size:18px;">🏭 គ្រប់គ្រងឃ្លាំងស្តុកច្រើនទីតាំង (Multi-Warehouse)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmWarehouseModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:76vh; overflow-y:auto;">
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(145px, 1fr)); gap:8px; background:rgba(56,189,248,0.08); border:1px dashed var(--primary); padding:12px; border-radius:12px; margin-bottom:16px; align-items:end;">
                            <div><label style="font-size:11.5px;">ទំនិញ:</label><select id="whProdSel" class="form-control" style="width:100%;"></select></div>
                            <div><label style="font-size:11.5px;">សកម្មភាព:</label><select id="whActionSel" class="form-control" style="width:100%;" onchange="window.toggleWhDestField()"><option value="transfer">🔁 ផ្ទេររវាងឃ្លាំង</option><option value="in">📥 នាំចូលឃ្លាំង (+)</option><option value="out">📤 ដកចេញពីឃ្លាំង (-)</option></select></div>
                            <div><label style="font-size:11.5px;">ឃ្លាំងប្រភព:</label><select id="whFromSel" class="form-control" style="width:100%;"></select></div>
                            <div id="whToWrap"><label style="font-size:11.5px;">ទៅឃ្លាំងគោលដៅ:</label><select id="whToSel" class="form-control" style="width:100%;"></select></div>
                            <div><label style="font-size:11.5px;">ចំនួន (Qty):</label><input id="whQtyInp" type="number" min="1" value="1" class="form-control" style="width:100%;"></div>
                            <button type="button" class="btn btn-success" style="width:100%;" onclick="window.executeWarehouseAction()">✅ បញ្ជាក់</button>
                        </div>

                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:8px;">
                            <h4 style="font-size:14px;">📦 បំណែងចែកស្តុកតាមឃ្លាំង (Stock by Warehouse)</h4>
                            <button type="button" class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="window.addNewWarehouseLoc()">➕ បន្ថែមឃ្លាំងថ្មី</button>
                        </div>
                        <div class="table-responsive" style="margin-bottom:16px;">
                            <table style="font-size:12.5px;">
                                <thead id="whTableHead"></thead>
                                <tbody id="whTableBody"></tbody>
                            </table>
                        </div>

                        <h4 style="font-size:13.5px; margin-bottom:6px;">📜 ប្រវត្តិចលនាឃ្លាំងចុងក្រោយ (Warehouse Logs)</h4>
                        <div id="whLogsBox" style="max-height:140px; overflow-y:auto; font-size:12px; display:flex; flex-direction:column; gap:5px;"></div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }
        window.renderMultiWarehouseUI();
        modal.style.display = 'flex';
    };

    window.toggleWhDestField = function() {
        const act = document.getElementById('whActionSel')?.value;
        const wrap = document.getElementById('whToWrap');
        if (wrap) wrap.style.display = act === 'transfer' ? 'block' : 'none';
    };

    window.addNewWarehouseLoc = async function() {
        const nm = prompt('បញ្ចូលឈ្មោះឃ្លាំងថ្មី (ឧ. ឃ្លាំងស្ទឹងមានជ័យ, ឃ្លាំងសាខា ២):');
        if (!nm || !nm.trim()) return;
        const wd = getWarehouseData();
        if (!wd.warehouses.includes(nm.trim())) wd.warehouses.push(nm.trim());
        window.sysSettings.warehousesList = wd.warehouses.join(', ');
        window.renderMultiWarehouseUI();
        await persistSysSettings();
        toast(`✅ បានបន្ថែមឃ្លាំង "${nm.trim()}"!`);
    };

    window.executeWarehouseAction = async function() {
        const wd = getWarehouseData();
        const pid = document.getElementById('whProdSel').value;
        const act = document.getElementById('whActionSel').value;
        const fromW = document.getElementById('whFromSel').value;
        const toW = document.getElementById('whToSel').value;
        const qty = parseInt(document.getElementById('whQtyInp').value) || 0;
        const prod = (window.inventory || []).find(p => p && String(p.id) === String(pid));
        if (!prod || qty <= 0) return toast('⚠️ សូមជ្រើសរើសទំនិញ និងចំនួន!', true);
        if (act === 'transfer' && fromW === toW) return toast('⚠️ សូមជ្រើសរើសឃ្លាំងប្រភព និងឃ្លាំងគោលដៅឱ្យខុសគ្នា!', true);

        if (!wd.stockMap[pid]) {
            wd.stockMap[pid] = {};
            wd.stockMap[pid][wd.warehouses[0]] = parseInt(prod.qty) || 0;
        }
        const m = wd.stockMap[pid];
        if (act === 'transfer') {
            const avail = parseInt(m[fromW]) || 0;
            if (avail < qty) return toast(`⚠️ ឃ្លាំង "${fromW}" សល់តែ ${avail} ប៉ុណ្ណោះ!`, true);
            m[fromW] = avail - qty;
            m[toW] = (parseInt(m[toW]) || 0) + qty;
            wd.logs.unshift(`${new Date().toLocaleString('km-KH')} — 🔁 ផ្ទេរ ${prod.name} ×${qty} (${fromW} ➔ ${toW})`);
        } else if (act === 'in') {
            m[fromW] = (parseInt(m[fromW]) || 0) + qty;
            prod.qty = (parseInt(prod.qty) || 0) + qty;
            wd.logs.unshift(`${new Date().toLocaleString('km-KH')} — 📥 នាំចូល ${prod.name} +${qty} ទៅ ${fromW}`);
        } else if (act === 'out') {
            const avail = parseInt(m[fromW]) || 0;
            if (avail < qty) return toast(`⚠️ ឃ្លាំង "${fromW}" សល់តែ ${avail} ប៉ុណ្ណោះ!`, true);
            m[fromW] = avail - qty;
            prod.qty = Math.max(0, (parseInt(prod.qty) || 0) - qty);
            wd.logs.unshift(`${new Date().toLocaleString('km-KH')} — 📤 ដកចេញ ${prod.name} -${qty} ពី ${fromW}`);
        }
        wd.logs = wd.logs.slice(0, 50);

        if (act !== 'transfer') {
            localStorage.setItem(window.getBranchKey('inv_pro'), JSON.stringify(window.inventory));
            if (window.supabaseClient && navigator.onLine) {
                try {
                    await window.supabaseClient.from('pos_products')
                        .update({ qty: prod.qty, updated_at: new Date().toISOString() })
                        .eq('id', String(prod.id)).eq('branch_id', getBranch());
                } catch(e) {}
            }
            if (typeof window.renderInventory === 'function') window.renderInventory();
            if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
        }
        window.renderMultiWarehouseUI();
        await persistSysSettings();
        toast('✅ បានធ្វើបច្ចុប្បន្នភាពស្តុកឃ្លាំងជោគជ័យ!');
    };

    window.renderMultiWarehouseUI = function() {
        const wd = getWarehouseData();
        const pSel = document.getElementById('whProdSel');
        const fSel = document.getElementById('whFromSel');
        const tSel = document.getElementById('whToSel');
        if (pSel) pSel.innerHTML = (window.inventory || []).filter(Boolean).map(p => `<option value="${esc(p.id)}">${esc(p.name)} (សរុប: ${p.qty})</option>`).join('');
        const wOpts = wd.warehouses.map(w => `<option value="${esc(w)}">${esc(w)}</option>`).join('');
        if (fSel) fSel.innerHTML = wOpts;
        if (tSel) {
            tSel.innerHTML = wOpts;
            if (wd.warehouses.length > 1) tSel.value = wd.warehouses[1];
        }
        window.toggleWhDestField();

        const thead = document.getElementById('whTableHead');
        const tbody = document.getElementById('whTableBody');
        if (thead) {
            thead.innerHTML = `<tr><th>ទំនិញ</th><th style="text-align:center;">ស្តុកសរុប</th>${wd.warehouses.map(w => `<th style="text-align:center;">${esc(w)}</th>`).join('')}</tr>`;
        }
        if (tbody) {
            tbody.innerHTML = (window.inventory || []).filter(Boolean).slice(0, 60).map(p => {
                const m = wd.stockMap[p.id] || { [wd.warehouses[0]]: parseInt(p.qty) || 0 };
                return `<tr><td><b>${esc(p.name)}</b></td><td style="text-align:center; font-weight:900; color:var(--primary);">${p.qty}</td>${wd.warehouses.map(w => `<td style="text-align:center;">${parseInt(m[w]) || 0}</td>`).join('')}</tr>`;
            }).join('');
        }
        const lBox = document.getElementById('whLogsBox');
        if (lBox) {
            lBox.innerHTML = (wd.logs || []).map(l => `<div style="padding:5px 8px; background:rgba(0,0,0,0.05); border-radius:6px;">${esc(l)}</div>`).join('')
                || '<span style="color:var(--text-muted);">មិនទាន់មានចលនាឃ្លាំងទេ</span>';
        }
    };

    // =========================================================
    // 8. MOUNT ALL ADMIN-CONTROLLED UI ELEMENTS DYNAMICALLY
    // =========================================================
    window.syncAdvancedPosButtons = function() {
        const pf = getPF();

        // A. Order Modes 3-Button Bar (Dine-In / Takeaway / Delivery) inside POS Cart Header
        const cartItemsEl = document.getElementById('cartItems');
        if (cartItemsEl) {
            let omBar = document.getElementById('skmOrderModeBar');
            if (!omBar) {
                omBar = document.createElement('div');
                omBar.id = 'skmOrderModeBar';
                omBar.style.cssText = 'padding:8px 10px 4px; border-bottom:1px solid var(--border); display:none;';
                omBar.innerHTML = `
                    <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:5px;">
                        <button type="button" class="btn btn-outline skm-om-btn" data-om="dinein" style="padding:5px 4px; font-size:11.5px; justify-content:center;" onclick="window.setPosOrderMode('dinein')">🍽️ ញ៉ាំនៅហាង</button>
                        <button type="button" class="btn btn-outline skm-om-btn" data-om="takeaway" style="padding:5px 4px; font-size:11.5px; justify-content:center;" onclick="window.setPosOrderMode('takeaway')">🛍️ ទិញខ្ចប់</button>
                        <button type="button" class="btn btn-outline skm-om-btn" data-om="delivery" style="padding:5px 4px; font-size:11.5px; justify-content:center;" onclick="window.setPosOrderMode('delivery')">🛵 ដឹកជញ្ជូន</button>
                    </div>
                    <div id="skmDeliveryFeeRow" style="display:none; justify-content:space-between; align-items:center; margin-top:6px; padding:4px 6px; background:rgba(245,158,11,0.1); border-radius:8px; font-size:12px;">
                        <span style="font-weight:800; color:var(--warning);">🛵 ថ្លៃដឹកជញ្ជូន ($):</span>
                        <input id="skmDeliveryFeeInp" type="number" min="0" step="0.25" class="form-control" style="width:72px; height:26px; text-align:center; padding:2px;" oninput="window.setCustomDeliveryFee(this.value)">
                    </div>`;
                cartItemsEl.before(omBar);
            }
            updateOrderModeUI();
        }

        // B. Pre-set Discount Chips Bar above Discount Row in POS Cart
        const discRow = document.getElementById('posDiscountContainer');
        if (discRow) {
            let chipBar = document.getElementById('skmPresetDiscChipsBar');
            if (!chipBar) {
                chipBar = document.createElement('div');
                chipBar.id = 'skmPresetDiscChipsBar';
                chipBar.style.cssText = 'display:none; flex-wrap:wrap; gap:5px; margin:6px 0 8px;';
                discRow.after(chipBar);
            }
            if (pf.itemDiscounts) {
                const presets = parsePresetDiscounts();
                chipBar.innerHTML = presets.map(ch =>
                    `<button type="button" class="btn btn-outline" style="padding:2px 7px; font-size:10.5px; border-radius:999px; border-color:rgba(245,158,11,0.45); color:var(--warning);" onclick="window.applyPresetCartDiscount(${ch.val}, '${ch.type}')">${esc(ch.label)} ${ch.type === '$' ? '$' + ch.val : ch.val + '%'}</button>`
                ).join('');
                chipBar.style.display = presets.length > 0 ? 'flex' : 'none';
            } else {
                chipBar.style.display = 'none';
            }
        }

        // C. POS Quick Toolbar (Floor Plan 2D, Combo Sets, Shift Management)
        const posSearchRow = document.querySelector('#tab-pos #posSearch')?.parentElement;
        if (posSearchRow) {
            let advBar = document.getElementById('skmPosAdvancedBar');
            if (!advBar) {
                advBar = document.createElement('div');
                advBar.id = 'skmPosAdvancedBar';
                advBar.style.cssText = 'display:none; gap:6px; flex-wrap:wrap; margin-bottom:8px;';
                posSearchRow.after(advBar);
            }
            const shiftActive = !!(window.sysSettings?.shiftData?.activeShift);
            let h = '';
            if (pf.floorPlan) h += `<button type="button" class="btn btn-outline" style="padding:6px 11px; font-size:12px; border-color:#10b981; color:#10b981;" onclick="window.openFloorPlanModal()">🗺️ ប្លង់តុ 2D</button>`;
            if (pf.comboSets) h += `<button type="button" class="btn btn-outline" style="padding:6px 11px; font-size:12px; border-color:#f59e0b; color:#f59e0b;" onclick="window.openComboSetsModal()">🍱 ឈុត Combo</button>`;
            if (pf.shiftManagement) h += `<button type="button" class="btn btn-outline" style="padding:6px 11px; font-size:12px; border-color:${shiftActive ? '#22c55e' : '#38bdf8'}; color:${shiftActive ? '#22c55e' : '#38bdf8'};" onclick="window.openShiftManagementModal()">${shiftActive ? '🟢 វេនកំពុងបើក' : '⏱️ បើក/បិទវេន'}</button>`;
            if (isAdminOnly() && pf.deletePinGuard === true) {
                h += `<button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#f59e0b; color:#f59e0b;" onclick="window.openDeleteCodeSettingsModal()" title="កំណត់ ឬប្តូរលេខកូដលុប/បោះបង់ (សម្រាប់តែ Admin)">🔑 កូដលុប</button>`;
            }
            advBar.innerHTML = h;
            advBar.style.display = h ? 'flex' : 'none';
        }

        // D. Inventory Action Group (Multi-Warehouse & Combo Sets)
        const invGrp = document.getElementById('inventoryActionButtonsGroup');
        if (invGrp) {
            let advInv = document.getElementById('skmAdvInvGroup');
            if (!advInv) {
                advInv = document.createElement('div');
                advInv.id = 'skmAdvInvGroup';
                advInv.style.cssText = 'display:inline-flex; gap:8px; flex-wrap:wrap; align-items:center;';
                invGrp.prepend(advInv);
            }
            const canMgr = isManagerOrAdmin();
            let h = '';
            if (pf.multiWarehouse && canMgr) h += `<button type="button" class="btn btn-outline" style="border-color:#38bdf8; color:#38bdf8;" onclick="window.openMultiWarehouseModal()">🏭 ឃ្លាំងស្តុក</button>`;
            if (pf.comboSets && canMgr) h += `<button type="button" class="btn btn-outline" style="border-color:#a855f7; color:#a855f7;" onclick="window.openComboSetsModal()">🍱 ឈុត Combo</button>`;
            advInv.innerHTML = h;
            advInv.style.display = h ? 'inline-flex' : 'none';
        }

        // E. Dashboard Toolbar (Shift Management & Floor Plan shortcuts)
        const dashBar = document.querySelector('#tab-dashboard .toolbar');
        if (dashBar) {
            let advDash = document.getElementById('skmAdvDashGroup');
            if (!advDash) {
                advDash = document.createElement('div');
                advDash.id = 'skmAdvDashGroup';
                advDash.style.cssText = 'display:none; gap:8px; flex-wrap:wrap; align-items:center;';
                dashBar.appendChild(advDash);
            }
            let h = '';
            if (pf.shiftManagement) h += `<button type="button" class="btn btn-outline" style="border-color:#22c55e; color:#22c55e; font-size:12px;" onclick="window.openShiftManagementModal()">⏱️ វេនលក់ & ទូរប្រាក់</button>`;
            if (pf.multiWarehouse && isManagerOrAdmin()) h += `<button type="button" class="btn btn-outline" style="border-color:#38bdf8; color:#38bdf8; font-size:12px;" onclick="window.openMultiWarehouseModal()">🏭 ឃ្លាំងស្តុក</button>`;
            if (isAdminOnly() && pf.deletePinGuard === true) {
                h += `<button type="button" class="btn btn-outline" style="border-color:#f59e0b; color:#f59e0b; font-size:12px;" onclick="window.openDeleteCodeSettingsModal()">🔑 កូដលុប/បោះបង់</button>`;
            }
            advDash.innerHTML = h;
            advDash.style.display = h ? 'flex' : 'none';
        }
        if (typeof window.renderDineInCartPanel === 'function') window.renderDineInCartPanel();
    };


    // =========================================================
    // 9. AUTO-DISPATCH TO KITCHEN / DEPARTMENT PRINTER ON CHECKOUT & STOCK-IN
    // Supports:
    //  - PC Desktop App (window.SKMDesktopBridge.printRawIp / printSilentHtml)
    //  - Local Print Bridge (POST /print-batch to LAN IP:9100)
    //  - Browser Print Fallback (if no IP/Desktop bridge is configured)
    // Zero extra Supabase Egress!
    // =========================================================
    function getConfiguredKitchenTargets() {
        const sys = window.sysSettings || {};
        const targets = [];
        const depts = Array.isArray(sys.deptPrinters) ? sys.deptPrinters : [];

        depts.forEach(p => {
            if (!p || !p.name) return;
            const nm = String(p.name).toLowerCase();
            const isKitchenOrBar =
                nm.includes('kitchen') || nm.includes('ផ្ទះបាយ') ||
                nm.includes('bar') || nm.includes('បារ') || nm.includes('ភេសជ្ជៈ') ||
                p.type === 'network';
            if (isKitchenOrBar) {
                targets.push({
                    id: p.id || p.name,
                    name: p.name,
                    type: p.type || (p.ip && p.ip !== 'default' ? 'network' : 'local'),
                    ip: p.ip && p.ip !== 'default' ? String(p.ip).trim() : '',
                    port: parseInt(p.port) || 9100,
                    winPrinter: String(p.winPrinter || '').trim()
                });
            }
        });

        // Also include any printer explicitly mapped in categoryRouting
        const routing = sys.categoryRouting || {};
        Object.keys(routing).forEach(catKey => {
            const pid = routing[catKey];
            if (!pid || pid === 'none' || pid === 'cashier') return;
            const found = depts.find(d => d && (d.id === pid || d.name === pid));
            if (found && !targets.some(t => t.name === found.name)) {
                targets.push({
                    id: found.id || found.name,
                    name: found.name,
                    type: found.type || (found.ip && found.ip !== 'default' ? 'network' : 'local'),
                    ip: found.ip && found.ip !== 'default' ? String(found.ip).trim() : '',
                    port: parseInt(found.port) || 9100,
                    winPrinter: String(found.winPrinter || '').trim()
                });
            }
        });

        return targets;
    }

    function buildKitchenTicketText(title, tableLabel, modeLabel, itemsList, noteText) {
        const lines = [];
        lines.push(`*** ${title} ***`);
        lines.push(`Branch: ${getBranch()}`);
        if (tableLabel) lines.push(`Table/Ref: ${tableLabel}`);
        if (modeLabel) lines.push(`Mode: ${modeLabel}`);
        lines.push(`Time: ${new Date().toLocaleTimeString('en-GB')}`);
        lines.push('--------------------------------');
        (itemsList || []).forEach(it => {
            const q = it.cartQty || it.qty || 1;
            lines.push(`${q}x  ${it.name || it.itemName || 'Item'}`);
            if (it.modifierLabel) lines.push(`    -> ${it.modifierLabel}`);
            if (it.note) lines.push(`    * ${it.note}`);
        });
        if (noteText) {
            lines.push('--------------------------------');
            lines.push(`Note: ${noteText}`);
        }
        return lines.join('\n');
    }

    function buildKitchenTicketHtml(title, tableLabel, modeLabel, itemsList, noteText) {
        const rowsHtml = (itemsList || []).map(it => {
            const q = it.cartQty || it.qty || 1;
            const sub = [it.modifierLabel ? `(${esc(it.modifierLabel)})` : '', it.note ? `[${esc(it.note)}]` : ''].filter(Boolean).join(' ');
            return `<tr>
                <td style="padding:4px 0;font-weight:900;font-size:14px;width:44px;">${q}x</td>
                <td style="padding:4px 0;font-weight:700;font-size:13px;">${esc(it.name || it.itemName || 'Item')}${sub ? `<div style="font-size:11px;font-weight:400;">${sub}</div>` : ''}</td>
            </tr>`;
        }).join('');

        return `<div style="font-family:'Battambang','Kantumruy Pro',sans-serif;color:#000;padding:4px;">
            <div style="text-align:center;font-weight:900;font-size:16px;border-bottom:1px dashed #000;padding-bottom:4px;margin-bottom:6px;">${esc(title)}</div>
            <div style="font-size:11.5px;margin-bottom:6px;">
                ${tableLabel ? `<div><b>តុ/យោង៖</b> ${esc(tableLabel)}</div>` : ''}
                ${modeLabel ? `<div><b>ប្រភេទ៖</b> ${esc(modeLabel)}</div>` : ''}
                <div><b>ម៉ោង៖</b> ${new Date().toLocaleTimeString('km-KH')}</div>
            </div>
            <table style="width:100%;border-collapse:collapse;border-top:1px dashed #000;border-bottom:1px dashed #000;margin:6px 0;">${rowsHtml}</table>
            ${noteText ? `<div style="font-size:12px;font-weight:700;margin-top:6px;">📝 ចំណាំ៖ ${esc(noteText)}</div>` : ''}
        </div>`;
    }

    const recentKitchenDispatchMap = {};
    function isDuplicateKitchenDispatch(ticketType, tableLabel, itemsList) {
        const sigItems = (itemsList || []).map(it =>
            `${String(it.id || it.name || it.itemName || '')}:${Number(it.cartQty || it.qty || 1)}:${String(it.modifierLabel || '')}`
        ).sort().join('|');
        const sig = `${ticketType}::${String(tableLabel || '').trim().toLowerCase()}::${sigItems}`;
        const now = Date.now();
        // Clean entries older than 8 seconds
        Object.keys(recentKitchenDispatchMap).forEach(k => {
            if (now - recentKitchenDispatchMap[k] > 8000) delete recentKitchenDispatchMap[k];
        });
        if (recentKitchenDispatchMap[sig] && (now - recentKitchenDispatchMap[sig]) < 5000) {
            return true;
        }
        recentKitchenDispatchMap[sig] = now;
        return false;
    }

    window.dispatchToKitchenPrinters = async function(ticketType, itemsList, opts = {}) {
        const sys = window.sysSettings || {};
        const pf = getPF();
        const shouldRoute = Boolean(pf.kitchenAutoPrint === true) || Boolean(sys.toggleMultiPrinter === true);
        if (!shouldRoute) return;
        if (!Array.isArray(itemsList) || itemsList.length === 0) return;
        const _preTable = opts.tableLabel || document.getElementById('posTableSelect')?.value || document.getElementById('posCustomerName')?.value || '';
        if (isDuplicateKitchenDispatch(ticketType, _preTable, itemsList)) return;

        const targets = getConfiguredKitchenTargets();
        const tableLabel = opts.tableLabel || document.getElementById('posTableSelect')?.value || document.getElementById('posCustomerName')?.value || '';
        const modeMap = { dinein: 'ញ៉ាំនៅហាង (Dine-In)', takeaway: 'ទិញខ្ចប់ (Takeaway)', delivery: 'ដឹកជញ្ជូន (Delivery)' };
        const modeLabel = opts.modeLabel || (pf.orderModes ? (modeMap[window.currentPosOrderMode] || '') : '');
        const noteText = opts.noteText || '';
        const title = ticketType === 'stock_in'
            ? 'បញ្ចូលស្តុកចុងភៅ (KITCHEN STOCK-IN)'
            : 'បញ្ជាចម្អិនចុងភៅ (KITCHEN ORDER)';

        const rawJobs = targets.filter(t => t.ip).map(t => ({
            targetName: t.name,
            ip: t.ip,
            port: t.port || 9100,
            text: buildKitchenTicketText(title, tableLabel, modeLabel, itemsList, noteText),
            cutPaper: true,
            openDrawer: false
        }));

        const bridgeUrl = String(sys.printBridgeUrl || 'http://127.0.0.1:9191').trim().replace(/\/+$/, '');
        const mode = String(sys.silentPrintMode || 'browser');
        const htmlDoc = buildKitchenTicketHtml(title, tableLabel, modeLabel, itemsList, noteText);
        const winTarget = targets.find(t => t.winPrinter)?.winPrinter || String(sys.cashierWinPrinter || '').trim();

        let dispatched = false;

        // 1. Electron PC Desktop App native IPC
        if (window.SKMDesktopBridge) {
            if (rawJobs.length > 0 && typeof window.SKMDesktopBridge.printRawIp === 'function') {
                try {
                    const r = await window.SKMDesktopBridge.printRawIp(rawJobs);
                    if (r && r.ok) dispatched = true;
                } catch (e) {}
            }
            if (!dispatched && (mode === 'desktop_silent' || targets.length > 0) && typeof window.SKMDesktopBridge.printSilentHtml === 'function') {
                try {
                    const r2 = await window.SKMDesktopBridge.printSilentHtml({
                        html: htmlDoc,
                        deviceName: winTarget,
                        paperMm: parseFloat(sys.customReceiptConfig?.paperMm) || 80,
                        title
                    });
                    if (r2 && r2.ok) dispatched = true;
                } catch (e) {}
            }
        }

        // 2. Local Print Bridge HTTP server (LAN IP:9100)
        if (!dispatched && rawJobs.length > 0 && navigator.onLine) {
            try {
                const resp = await fetch(`${bridgeUrl}/print-batch`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jobs: rawJobs })
                });
                if (resp.ok) dispatched = true;
            } catch (e) {}
        }

        // 3. Fallback: open clean kitchen slip in browser print window only when explicitly enabled & no silent bridge answered
        if (!dispatched && sys.autoKitchenBrowserPrint === true) {
            const w = window.open('', '_blank', 'width=380,height=560');
            if (w) {
                w.document.write(`<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title>${esc(title)}</title>
                    <link href="https://fonts.googleapis.com/css2?family=Battambang:wght@400;700&display=swap" rel="stylesheet">
                    <style>@page{size:80mm auto;margin:0;}body{width:76mm;margin:0 auto;padding:4mm;font-family:'Battambang',sans-serif;}</style></head><body>${htmlDoc}</body></html>`);
                w.document.close();
                setTimeout(() => { try { w.print(); w.close(); } catch (e) {} }, 350);
            }
        }
    };

    function hookCheckoutAndStockInKitchenPrint() {
        // Hook A: When checkout finishes (processCheckoutPaid)
        if (typeof window.processCheckoutPaid === 'function' && !window.processCheckoutPaid.__skmKitchenHooked) {
            const _origPay = window.processCheckoutPaid;
            window.processCheckoutPaid = async function() {
                const snapCart = Array.isArray(window.cart) ? window.cart.map(c => Object.assign({}, c)) : [];
                const tblVal = document.getElementById('posTableSelect')?.value || document.getElementById('posCustomerName')?.value || '';
                const res = await _origPay.apply(this, arguments);
                const alreadyPrintedByPos = window.__skmLastPosMultiPrintTs && (Date.now() - window.__skmLastPosMultiPrintTs < 3000);
                if (!alreadyPrintedByPos && snapCart.length > 0 && !(window.isDineInOpenBillEnabled && window.isDineInOpenBillEnabled() && window.diActiveTableName)) {
                    setTimeout(() => window.dispatchToKitchenPrinters('order', snapCart, { tableLabel: tblVal }), 220);
                }
                return res;
            };
            window.processCheckoutPaid.__skmKitchenHooked = true;
        }

        // Kitchen orders are dispatched cleanly via Restaurant Open Table Bill or Counter Checkout!
    }


    // =========================================================
    // 10. CANCEL / DELETE ALERT TO KITCHEN + PASSWORD GATE + PER-STAFF PERMISSION
    // Zero extra Supabase Egress!
    // =========================================================
    function getStaffPermMap() {
        if (!window.sysSettings) window.sysSettings = {};
        if (!window.sysSettings.staffPermOverrides || typeof window.sysSettings.staffPermOverrides !== 'object') {
            window.sysSettings.staffPermOverrides = {};
        }
        return window.sysSettings.staffPermOverrides;
    }

    function getActiveStaffKey() {
        const u = window.activeUser || {};
        return String(u.id || u.username || '').trim().toLowerCase();
    }

    function getActiveStaffOverride() {
        const key = getActiveStaffKey();
        if (!key) return null;
        const map = getStaffPermMap();
        return map[key] || null;
    }

    window.canPerformProtectedAction = function(actionKind) {
        if (isManagerOrAdmin()) return true;
        const ov = getActiveStaffOverride();
        if (ov) {
            if (actionKind === 'delete_invoice' && typeof ov.canDeleteInvoice === 'boolean') return ov.canDeleteInvoice;
            if (actionKind === 'cancel_order' && typeof ov.canCancelOrder === 'boolean') return ov.canCancelOrder;
        }
        const pf = getPF();
        if (pf.strictAdminAuth === true) return false;
        return true;
    };

    async function verifyDeletePassword(inputPw) {
        const clean = String(inputPw || '').trim();
        if (!clean) return false;
        const sys = window.sysSettings || {};
        const customDelPw = String(sys.deleteActionPassword || '').trim();
        if (customDelPw && clean === customDelPw) return true;
        // If Admin enabled Strict PIN Only and a custom code is set, reject all other passwords
        if (customDelPw && sys.strictDeletePinOnly === true) return false;

        const pinVal = String(sys.storePin || sys.pin || '').trim();
        if (pinVal && clean === pinVal) return true;

        // Load user accounts from memory OR localStorage fallback
        let accs = Array.isArray(window.userAccounts) && window.userAccounts.length > 0 ? window.userAccounts : [];
        if (accs.length === 0) {
            try {
                const k = typeof window.getBranchKey === 'function' ? window.getBranchKey('auth_users_pro') : `ks2_${getBranch()}_auth_users_pro`;
                const parsed = JSON.parse(localStorage.getItem(k) || '[]');
                if (Array.isArray(parsed)) accs = parsed;
            } catch (e) {}
        }

        // Strictly allow ONLY Admin or Manager passwords (regular staff can NEVER self-approve voids/deletes!)
        const privAccs = accs.filter(a => {
            if (!a) return false;
            const stored = a.password || a.pass || '';
            if (!stored) return false;
            const r = String(a.role || '').toLowerCase();
            return r === 'admin' || r === 'manager';
        });
        for (const acc of privAccs) {
            const stored = String(acc.password || acc.pass || '');
            if (stored === clean) return true;
            if (typeof window.verifyPassword === 'function') {
                try {
                    const matched = await Promise.resolve(window.verifyPassword(clean, stored));
                    if (matched === true) return true;
                } catch (e) {}
            }
        }
        return false;
    }

    // Dedicated Admin-Only Modal to Set / Change the Delete & Cancel PIN Code (100% Locked from Staff!)
    window.openDeleteCodeSettingsModal = function() {
        if (!isAdminOnly()) {
            return toast('⛔ មានតែគណនី Admin ប៉ុណ្ណោះអាចកែ ឬមើលលេខកូដសម្ងាត់លុប/បោះបង់បាន!', true);
        }
        let modal = document.getElementById('skmAdminDeleteCodeModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmAdminDeleteCodeModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10047';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:440px; width:95%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px; color:#f59e0b;">🔑 កំណត់លេខកូដលុប / បោះបង់ (Admin Only)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmAdminDeleteCodeModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:11px; font-size:12.5px;">
                        <div id="skmDelCodeStatusBox" style="padding:10px; border-radius:10px; background:rgba(56,189,248,0.08); border:1px solid rgba(56,189,248,0.3); line-height:1.5;"></div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:4px;">លេខកូដសម្ងាត់ថ្មី (សម្រាប់បោះបង់កន្ត្រក, VOID ម្ហូប, លុបវិក្កយបត្រ, ថែមហ្វ្រី $0)៖</label>
                            <div style="display:flex; gap:6px;">
                                <input type="password" id="skmAdminDelCodeInp" class="form-control" placeholder="ឧ. 8899 ឬលេខកូដសម្ងាត់..." style="flex:1; font-size:16px; font-weight:900; letter-spacing:1px;">
                                <button type="button" class="btn btn-outline" style="padding:0 12px;" onclick="const el=document.getElementById('skmAdminDelCodeInp'); el.type = el.type==='password'?'text':'password';" title="បង្ហាញ / លាក់លេខកូដ">👁️</button>
                            </div>
                        </div>
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; background:rgba(245,158,11,0.08); padding:8px 10px; border-radius:8px; border:1px dashed rgba(245,158,11,0.4);">
                            <input type="checkbox" id="skmAdminStrictPinChk">
                            <span>🔒 <b>ចាក់សោតឹងរ៉ឹង៖</b> ប្រើតែលេខកូដពិសេសនេះប៉ុណ្ណោះ (មិនឱ្យប្រើលេខកូដផ្សេងជំនួស)</span>
                        </label>
                        <div style="font-size:11.5px; color:var(--text-muted); line-height:1.5;">
                            • បុគ្គលិកធម្មតា (Staff / Cashier / Waiter) <b>មិនអាចមើលឃើញ ឬកែលេខកូដនេះបានទេ</b>។<br>
                            • ពេលបុគ្គលិកចុចបោះបង់ ឬលុប ត្រូវតែវាយលេខកូដនេះទើបអាចបន្តបាន។
                        </div>
                        <div style="display:flex; gap:8px; margin-top:4px;">
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="document.getElementById('skmAdminDeleteCodeModal').style.display='none'">បិទ</button>
                            <button type="button" class="btn btn-success" style="flex:1.6; font-weight:900;" onclick="window.saveAdminDeleteCodeSettings()">💾 រក្សាទុកលេខកូដ</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }
        const curCode = String(window.sysSettings?.deleteActionPassword || '').trim();
        const strictOn = window.sysSettings?.strictDeletePinOnly === true;
        const stBox = document.getElementById('skmDelCodeStatusBox');
        if (stBox) {
            stBox.innerHTML = curCode
                ? `🟢 <b>ស្ថានភាព៖</b> បានកំណត់លេខកូដលុបពិសេសរួចហើយ (ចុច <b>👁️</b> ដើម្បីមើល ឬវាយលេខថ្មីដើម្បីប្តូរ)។`
                : `🟡 <b>ស្ថានភាព៖</b> មិនទាន់កំណត់លេខកូដពិសេសទេ — បច្ចុប្បន្នប្រព័ន្ធទទួលយក <b>Password Login របស់ Admin / Manager</b> ឬ <b>Store PIN</b>។`;
        }
        const inp = document.getElementById('skmAdminDelCodeInp');
        if (inp) { inp.type = 'password'; inp.value = curCode; }
        const chk = document.getElementById('skmAdminStrictPinChk');
        if (chk) chk.checked = strictOn;
        modal.style.display = 'flex';
        setTimeout(() => inp?.focus(), 60);
    };

    window.saveAdminDeleteCodeSettings = async function() {
        if (!isAdminOnly()) {
            return toast('⛔ មានតែគណនី Admin ប៉ុណ្ណោះអាចកែលេខកូដសម្ងាត់បាន!', true);
        }
        const newCode = (document.getElementById('skmAdminDelCodeInp')?.value || '').trim();
        const strictOn = Boolean(document.getElementById('skmAdminStrictPinChk')?.checked);
        if (!window.sysSettings) window.sysSettings = {};
        window.sysSettings.deleteActionPassword = newCode;
        window.sysSettings.strictDeletePinOnly = strictOn;
        await persistSysSettings();
        document.getElementById('skmAdminDeleteCodeModal').style.display = 'none';
        if (typeof window.syncAdvancedPosButtons === 'function') window.syncAdvancedPosButtons();
        toast(newCode
            ? '✅ បានរក្សាទុកលេខកូដលុប/បោះបង់ថ្មី និង Sync ទៅគ្រប់ឧបករណ៍រួចរាល់!'
            : '🟡 បានសម្អាតលេខកូដពិសេស (ត្រឡប់ទៅប្រើ Password Admin / Store PIN)');
    };

    window.promptPasswordThenRun = function(titleText, descText, onVerifiedCallback) {
        let modal = document.getElementById('skmProtectedPwModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmProtectedPwModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10045';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:400px; width:94%;">
                    <div class="modal-header">
                        <h2 id="skmPwModalTitle" style="font-size:17px; color:var(--danger);">🔐 ទាមទារលេខកូដសម្ងាត់</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmProtectedPwModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:10px;">
                        <p id="skmPwModalDesc" style="font-size:12.5px; color:var(--text-muted); margin:0;"></p>
                        <input type="password" id="skmPwModalInput" class="form-control" placeholder="បញ្ចូលលេខកូដសម្ងាត់ Admin / កូដលុប..." style="width:100%; font-size:15px; font-weight:800;" onkeydown="if(event.key==='Enter') window.confirmProtectedPwAction()">
                        <div id="skmPwModalErr" style="display:none; color:var(--danger); font-size:12px; font-weight:800;"></div>
                        <div style="display:flex; gap:8px; margin-top:4px;">
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="document.getElementById('skmProtectedPwModal').style.display='none'">បោះបង់</button>
                            <button type="button" class="btn btn-danger" style="flex:1.5;" onclick="window.confirmProtectedPwAction()">✅ ផ្ទៀងផ្ទាត់ & បន្ត</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        window.__skmPendingPwCallback = onVerifiedCallback;
        document.getElementById('skmPwModalTitle').innerText = titleText || '🔐 ទាមទារលេខកូដសម្ងាត់';
        document.getElementById('skmPwModalDesc').innerText = descText || 'សូមបញ្ចូលលេខកូដសម្ងាត់ដើម្បីបញ្ជាក់ការលុប/បោះបង់៖';
        const errEl = document.getElementById('skmPwModalErr');
        if (errEl) { errEl.style.display = 'none'; errEl.innerText = ''; }
        const inp = document.getElementById('skmPwModalInput');
        if (inp) inp.value = '';
        modal.style.display = 'flex';
        setTimeout(() => inp?.focus(), 60);
    };

    window.confirmProtectedPwAction = async function() {
        const inp = document.getElementById('skmPwModalInput');
        const errEl = document.getElementById('skmPwModalErr');
        const pw = inp ? inp.value : '';
        if (!(await verifyDeletePassword(pw))) {
            if (errEl) {
                errEl.innerText = '❌ លេខកូដសម្ងាត់មិនត្រឹមត្រូវទេ!';
                errEl.style.display = 'block';
            }
            return;
        }
        const cb = window.__skmPendingPwCallback;
        window.__skmPendingPwCallback = null;
        document.getElementById('skmProtectedPwModal').style.display = 'none';
        if (typeof cb === 'function') await cb();
    };

    window.notifyKitchenCancelledOrder = async function(reasonLabel, itemsList, refLabel) {
        const list = Array.isArray(itemsList) && itemsList.length > 0
            ? itemsList
            : [{ name: reasonLabel || 'បោះបង់ការកុម្ម៉ង់', cartQty: 1 }];
        const tbl = refLabel || document.getElementById('posTableSelect')?.value || document.getElementById('posCustomerName')?.value || '';
        const textTitle = `❌ CANCEL / លុបបញ្ជា (${reasonLabel || 'VOID'})`;

        // Send via existing kitchen dispatch helper
        await window.dispatchToKitchenPrinters('cancel', list, {
            tableLabel: tbl,
            noteText: `លុប/បោះបង់ដោយ៖ ${window.activeUser?.fullName || window.activeUser?.username || 'Staff'}`
        });

        // Also send direct Telegram alert to Order/Service Telegram if configured
        const sys = window.sysSettings || {};
        const tok = (sys.orderTelegramBotToken || sys.serviceTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
        const cid = (sys.orderTelegramChatId || sys.serviceTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
        if (tok && cid && navigator.onLine) {
            const lines = list.map(it => `• ${it.cartQty || it.qty || 1}x ${esc(it.name || it.itemName || 'Item')}`).join('\n');
            const msg = `🚨 <b>${esc(textTitle)}</b>\n🏪 ហាង: <b>${esc(window.shopName || getBranch())}</b>\n🪑 តុ/យោង: <b>${esc(tbl || '-')}</b>\n👤 អ្នកលុប: ${esc(window.activeUser?.fullName || window.activeUser?.username || 'User')}\n\n${lines}`;
            fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: cid, text: msg, parse_mode: 'HTML' })
            }).catch(() => {});
        }
    };

    function hookCancelDeleteGuardsAndAlerts() {
        // 1. Guard clearCart() with password + notify kitchen/Telegram when items were in cart
        if (typeof window.clearCart === 'function' && !window.clearCart.__skmGuardHooked) {
            const _origClear = window.clearCart;
            window.clearCart = function() {
                // In Dine-In Open Bill mode, items in window.cart are UNSENT drafts — clear freely without password or kitchen cancel slip!
                if (typeof window.isDineInOpenBillEnabled === 'function' && window.isDineInOpenBillEnabled() && window.diActiveTableName) {
                    if (window._diDraftCartsByTable) delete window._diDraftCartsByTable[window.diActiveTableName];
                    window.cart = [];
                    if (typeof window.renderCart === 'function') window.renderCart();
                    if (typeof window.renderDineInCartPanel === 'function') window.renderDineInCartPanel();
                    toast('🗑️ បានសម្អាតមុខថ្មីដែលមិនទាន់បញ្ជូន!');
                    return;
                }
                const pf = getPF();
                if (pf.deletePinGuard !== true) {
                    return _origClear.apply(this, arguments);
                }
                const items = Array.isArray(window.cart) ? window.cart.map(c => Object.assign({}, c)) : [];
                if (items.length === 0) return _origClear.apply(this, arguments);
                const tbl = document.getElementById('posTableSelect')?.value || document.getElementById('posCustomerName')?.value || '';
                window.promptPasswordThenRun(
                    '🔐 បញ្ជាក់លេខកូដដើម្បីបោះបង់កន្ត្រក',
                    `កន្ត្រកមាន ${items.length} មុខ។ បញ្ចូលលេខកូដដើម្បីបោះបង់ និងជូនដំណឹងទៅផ្ទះបាយ៖`,
                    () => {
                        _origClear.apply(window, arguments);
                        window.notifyKitchenCancelledOrder('បោះបង់កន្ត្រក (Clear Cart)', items, tbl);
                    }
                );
            };
            window.clearCart.__skmGuardHooked = true;
        }

        // 2. Guard deleteInvoice() with password + permission check + notify kitchen/Telegram
        if (typeof window.deleteInvoice === 'function' && !window.deleteInvoice.__skmGuardHooked) {
            const _origDelInv = window.deleteInvoice;
            window.deleteInvoice = function(invId) {
                const pf = getPF();
                if (pf.deletePinGuard !== true) {
                    return _origDelInv.call(window, invId);
                }
                if (!window.canPerformProtectedAction('delete_invoice')) {
                    return toast('⛔ គណនីនេះមិនមានសិទ្ធិលុបវិក្កយបត្រទេ! សូមសួរ Admin។', true);
                }
                const inv = (window.invoices || []).find(i => i && String(i.id || i.invoiceNo) === String(invId));
                const items = inv && Array.isArray(inv.items) ? inv.items : [];
                const tbl = inv ? (inv.customerName || inv.customer || inv.id || '') : String(invId || '');
                window.promptPasswordThenRun(
                    '🔐 បញ្ជាក់លេខកូដដើម្បីលុបវិក្កយបត្រ',
                    `វិក្កយបត្រ #${tbl} — បញ្ចូលលេខកូដដើម្បីលុប និងផ្ញើដំណឹងទៅផ្ទះបាយ៖`,
                    async () => {
                        await _origDelInv.call(window, invId);
                        if (typeof window.skmLogRestaurantAction === 'function') {
                            window.skmLogRestaurantAction('🗑️ លុបវិក្កយបត្រ', `#${tbl}`, items.length || 1, `តម្លៃ $${Number(inv?.totalAmount || 0).toFixed(2)}`);
                        }
                        window.notifyKitchenCancelledOrder(`លុបវិក្កយបត្រ #${tbl}`, items, tbl);
                    }
                );
            };
            window.deleteInvoice.__skmGuardHooked = true;
        }

        // 3. Enhance User Management Modal so Admin can set per-staff permissions & custom delete password
        if (typeof window.openUserModal === 'function' && !window.openUserModal.__skmPermHooked) {
            const _origOpenUser = window.openUserModal;
            window.openUserModal = function(userId) {
                _origOpenUser.apply(this, arguments);
                setTimeout(() => {
                    const body = document.querySelector('#userManageModal .modal-body');
                    if (!body) return;
                    let box = document.getElementById('skmStaffCustomPermBox');
                    if (!isAdminOnly() || getPF().deletePinGuard !== true) {
                        if (box) box.style.display = 'none';
                        return;
                    }
                    if (!box) {
                        box = document.createElement('div');
                        box.id = 'skmStaffCustomPermBox';
                        box.style.cssText = 'margin-top:14px; padding:12px; border-radius:10px; border:1px dashed var(--primary); background:rgba(56,189,248,0.06); font-size:12.5px;';
                        box.innerHTML = `
                            <div style="font-weight:900; color:var(--primary); margin-bottom:8px;">🛡️ សិទ្ធិបន្ថែមតាមគណនីបុគ្គលិក (Admin កំណត់ដោយខ្លួនឯង)</div>
                            <label style="display:flex; align-items:center; gap:8px; margin-bottom:6px; cursor:pointer;">
                                <input type="checkbox" id="skmPermCanDelInv"> <span>អនុញ្ញាតឱ្យលុបវិក្កយបត្រ (ត្រូវមានលេខកូដ)</span>
                            </label>
                            <label style="display:flex; align-items:center; gap:8px; margin-bottom:10px; cursor:pointer;">
                                <input type="checkbox" id="skmPermCanCancelOrd"> <span>អនុញ្ញាតឱ្យបោះបង់កន្ត្រក/បញ្ជា (ត្រូវមានលេខកូដ)</span>
                            </label>
                            <div>
                                <label style="display:block; font-size:11.5px; font-weight:800; margin-bottom:4px;">🔑 លេខកូដពិសេសសម្រាប់លុប/បោះបង់ (ទទេ = ប្រើលេខកូដគណនី/ហាង):</label>
                                <input type="password" id="skmCustomDeletePw" class="form-control" placeholder="កំណត់លេខកូដលុប (បើចង់ដាក់ផ្សេង)..." style="width:100%;">
                            </div>`;
                        body.appendChild(box);
                    }
                    const editId = document.getElementById('editUserId')?.value || '';
                    const uName = (document.getElementById('nuUsername')?.value || '').trim().toLowerCase();
                    const k = String(editId || uName || '').toLowerCase();
                    const map = getStaffPermMap();
                    const curOv = (k && map[k]) ? map[k] : {};
                    document.getElementById('skmPermCanDelInv').checked = curOv.canDeleteInvoice !== false;
                    document.getElementById('skmPermCanCancelOrd').checked = curOv.canCancelOrder !== false;
                    box.style.display = 'block';
                    document.getElementById('skmCustomDeletePw').value = window.sysSettings?.deleteActionPassword || '';
                }, 40);
            };
            window.openUserModal.__skmPermHooked = true;
        }

        if (typeof window.saveNewUser === 'function' && !window.saveNewUser.__skmPermHooked) {
            const _origSaveUser = window.saveNewUser;
            window.saveNewUser = async function() {
                const editId = (document.getElementById('editUserId')?.value || '').trim().toLowerCase();
                const uName = (document.getElementById('nuUsername')?.value || '').trim().toLowerCase();
                const canDel = document.getElementById('skmPermCanDelInv')?.checked !== false;
                const canCan = document.getElementById('skmPermCanCancelOrd')?.checked !== false;
                const customPw = (document.getElementById('skmCustomDeletePw')?.value || '').trim();

                const res = await _origSaveUser.apply(this, arguments);
                if (getPF().deletePinGuard === true) {
                    const key = editId || uName;
                    if (key) {
                        const map = getStaffPermMap();
                        map[key] = { canDeleteInvoice: canDel, canCancelOrder: canCan };
                    }
                    if (!window.sysSettings) window.sysSettings = {};
                    if (isAdminOnly() && document.getElementById('skmCustomDeletePw')) {
                        window.sysSettings.deleteActionPassword = customPw;
                    }
                }
                await persistSysSettings();
                return res;
            };
            window.saveNewUser.__skmPermHooked = true;
        }
    }

    function bootAdvancedSuite() {
        window.syncAdvancedPosButtons();
        hookCheckoutAndStockInKitchenPrint();
        hookCancelDeleteGuardsAndAlerts();
        setTimeout(() => { hookCheckoutAndStockInKitchenPrint(); hookCancelDeleteGuardsAndAlerts(); }, 1200);
        setTimeout(() => { hookCheckoutAndStockInKitchenPrint(); hookCancelDeleteGuardsAndAlerts(); }, 3000);
        if (typeof window.syncProErpButtons === 'function' && !window.syncProErpButtons.__skmAdvHooked) {
            const origSync = window.syncProErpButtons;
            window.syncProErpButtons = function() {
                origSync.apply(this, arguments);
                window.syncAdvancedPosButtons();
            };
            window.syncProErpButtons.__skmAdvHooked = true;
        }
        if (typeof window.applyPermissions === 'function' && !window.applyPermissions.__skmAdvHooked) {
            const origP = window.applyPermissions;
            window.applyPermissions = function() {
                origP.apply(this, arguments);
                window.syncAdvancedPosButtons();
            };
            window.applyPermissions.__skmAdvHooked = true;
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(bootAdvancedSuite, 280));
    else setTimeout(bootAdvancedSuite, 280);
})();

// ============================================================================
// EMBEDDED STANDALONE MODULE: RESTAURANT & SPICY NOODLE ENGINE v11.9
// ============================================================================
/**
 * ============================================================================
 * pos_dinein_table_tabs.js v2.2 — Complete Standalone Restaurant Pro Engine
 * Independent from admin_settings.html Tab 9 (0 changes to Tab 9 needed!)
 * ============================================================================
 */
(function() {
    'use strict';

// =========================================================================
    // SKM POS — RESTAURANT PRO ENGINE v2.2 (Full Multi-Device Sync + Native History Log + Pax/Rush/Comp) (Dine-In Open Table Bill + Hybrid Stock
    //           + Sold Out 86 + Return Unopened Drinks + Weight/Market Price
    //           + Quick Kitchen Tags + Split Bill / Move Item + VIP Timer / Extras / Service Charge)
    // Independent from Admin Settings Tab 9 (0 changes to admin_settings.html)
    // Zero extra Supabase Egress (Config stored in localStorage per branch + JSON Backup/Restore)
    // =========================================================================
    if (window.__SKM_DINEIN_TABLE_TABS_LOADED__) return;
    window.__SKM_DINEIN_TABLE_TABS_LOADED__ = true;

    const diGetBranch = () => window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
    const diEsc = (s) => String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    const diEscJsAttr = (s) => diEsc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, ' '));
    const diToast = (msg, err = false) => {
        if (typeof window.showToast === 'function') window.showToast(msg, err);
        else if (typeof window.ksMsg === 'function') window.ksMsg(msg, err ? 'បរាជ័យ' : 'ជូនដំណឹង');
    };
    const diIsMgrOrAdmin = () => {
        const r = String(window.currentRole || window.activeUser?.role || '').toLowerCase();
        return r === 'admin' || r === 'manager';
    };

    const DI_ENABLED_KEY = () => `ks2_${diGetBranch()}_dinein_open_bill_mode`;
    const DI_TICKET_LOG_KEY = () => `ks2_${diGetBranch()}_dinein_kitchen_tickets`;
    const DI_CFG_KEY = () => `ks2_${diGetBranch()}_dinein_restaurant_cfg_v2`;

    const DEFAULT_RESTAURANT_CFG = {
        enabled: false,
        stockMode: 'all_except_drinks', // 'all_except_drinks' | 'by_category' | 'tracked_all'
        unlimitedCategories: 'ម្ហូប, អាហារ, មីហឹរ, បាយ, ស៊ុប, សម្ល, ក្លែម, អាំង, ឆា, កាហ្វេ, តែ, Food, Meal, Noodle, Soup, Coffee, Tea, Seafood',
        trackedDrinkCategories: 'ភេសជ្ជៈ, ស្រាបៀរ, ទឹកសុទ្ធ, ទឹកក្រូច, ស្រា, Beer, Drink, Drinks, Beverage, Water, Can, Bottle, Retail',
        unlimitedItemIds: [],
        soldOutIds: [],
        quickKitchenTags: 'អត់ប៊ីចេង, ហឹរតិច, មិនហឹរ, ហឹរខ្លាំង, ធ្វើមុន, ខ្ចប់ទៅផ្ទះ, អត់ខ្ទឹម, អត់បន្លែ',
        quickExtrasList: '🧊 ទឹកកក ១ ធុង:1.00, 🧻 កន្សែងត្រជាក់:0.25, 🍚 បាយស ១ ចាន:0.50, 🥤 ទឹកសុទ្ធ:0.50',
        vipKeywords: 'VIP, KTV, បន្ទប់',
        vipHourlyRate: 5.00,
        vipRounding: '15min', // '15min' | 'hour_up' | 'exact'
        defaultServiceChargePct: 0,
        requirePwForDrinkReturn: false,
        showBtnPax: true,
        showBtnRush: true,
        showBtnExtras: true,
        showBtnMarket: true,
        showBtnSplit: true,
        showBtnLog: true,
        showBtnComp: true,
        showQuickTags: true
    };

    function diEnsureThemeStyles() {
        if (document.getElementById('skmDiThemeStyles')) return;
        const st = document.createElement('style');
        st.id = 'skmDiThemeStyles';
        st.textContent = `
            #skmDineInTablePanel {
                margin: 5px 8px 4px; border-radius: 12px; overflow: hidden;
                border: 1.5px solid rgba(16,185,129,0.45);
                background: #111c30; color: #f8fafc; font-size: 12px;
                flex: 0 0 auto !important; flex-shrink: 0 !important;
                min-height: 36px; max-height: 46vh; display: flex; flex-direction: column;
            }
            #skmDineInTablePanel .di-head {
                display:flex; justify-content:space-between; align-items:center; gap:5px;
                padding:6px 9px; min-height: 36px; flex-shrink: 0; cursor:pointer; user-select:none;
                background: rgba(16,185,129,0.2); border-bottom:1px solid rgba(148,163,184,0.2);
            }
            #skmDineInTablePanel .di-body-scroll {
                overflow-y: auto; flex: 1 1 auto; min-height: 0; max-height: calc(46vh - 38px);
                -webkit-overflow-scrolling: touch;
            }
            #skmDineInTablePanel .di-head.has-open { background: rgba(245,158,11,0.2); }
            #skmDineInTablePanel .di-head.collapsed { border-bottom: none; }
            #skmDineInTablePanel .di-title { font-size:13px; font-weight:900; color:#ffffff; }
            #skmDineInTablePanel .di-tools-row {
                display:flex; justify-content:space-between; align-items:center; gap:4px;
                padding:5px 9px; background:rgba(15,23,42,0.55);
                border-bottom:1px solid rgba(148,163,184,0.16); flex-wrap:wrap;
            }
            #skmDineInTablePanel .di-extras-row {
                padding:6px 9px; background:rgba(2,132,199,0.14);
                border-bottom:1px solid rgba(148,163,184,0.18);
                display:flex; flex-wrap:wrap; gap:5px; align-items:center;
            }
            #skmDineInTablePanel .di-sent-box { padding:6px 9px; max-height:120px; overflow-y:auto; }
            #skmDineInTablePanel .di-sent-item {
                display:flex; justify-content:space-between; align-items:center; gap:5px;
                padding:4px 0; border-bottom:1px dashed rgba(148,163,184,0.22);
            }
            #skmDineInTablePanel .di-sent-name { font-weight:800; color:#e2e8f0; }
            #skmDineInTablePanel .di-sent-price { font-weight:900; color:#fbbf24; }
            #skmDineInTablePanel .di-note-box {
                padding:6px 9px; background:rgba(56,189,248,0.08);
                border-top:1px solid rgba(148,163,184,0.15);
            }
            #skmDineInTablePanel .di-tag-btn {
                padding:2px 7px; border-radius:999px; font-size:10.5px; font-weight:800; cursor:pointer;
                border:1px solid rgba(148,163,184,0.35); background:rgba(15,23,42,0.55); color:#cbd5e1;
            }
            #skmDineInTablePanel .di-tag-btn.active {
                border-color:#f59e0b; background:rgba(245,158,11,0.28); color:#fde047;
            }
            #skmDineInTablePanel .di-extra-btn {
                padding:3px 7px; border-radius:8px; font-size:10.5px; font-weight:800; cursor:pointer;
                border:1px solid rgba(56,189,248,0.4); background:rgba(56,189,248,0.16); color:#e0f2fe;
            }
            #skmDineInTablePanel .di-toggle-btn {
                background:rgba(15,23,42,0.6); color:#f8fafc; border:1px solid rgba(148,163,184,0.45);
                border-radius:7px; padding:2px 7px; font-size:10.5px; font-weight:800; cursor:pointer;
            }
            #skmDineInSendBar {
                display:none; gap:6px; padding:7px 10px 6px; flex-wrap:wrap; flex-shrink:0;
                border-top:1px solid var(--border); background:var(--bg-card);
            }

            /* ☀️ CRISP LIGHT THEME OVERRIDES (100% legible on white POS!) */
            :root.light-theme #skmDineInTablePanel {
                background: #ffffff; color: #0f172a;
                border-color: rgba(16,185,129,0.55);
                box-shadow: 0 3px 12px rgba(15,23,42,0.08);
            }
            :root.light-theme #skmDineInTablePanel .di-head {
                background: #ecfdf5; border-bottom-color: #d1fae5;
            }
            :root.light-theme #skmDineInTablePanel .di-head.has-open {
                background: #fffbeb; border-bottom-color: #fde68a;
            }
            :root.light-theme #skmDineInTablePanel .di-title { color: #0f172a; }
            :root.light-theme #skmDineInTablePanel .di-tools-row {
                background: #f8fafc; border-bottom-color: #e2e8f0;
            }
            :root.light-theme #skmDineInTablePanel .di-extras-row {
                background: #f0f9ff; border-bottom-color: #bae6fd;
            }
            :root.light-theme #skmDineInTablePanel .di-sent-name { color: #0f172a; }
            :root.light-theme #skmDineInTablePanel .di-sent-price { color: #d97706; }
            :root.light-theme #skmDineInTablePanel .di-sent-item { border-bottom-color: #e2e8f0; }
            :root.light-theme #skmDineInTablePanel .di-note-box {
                background: #f8fafc; border-top-color: #e2e8f0;
            }
            :root.light-theme #skmDineInTablePanel .di-tag-btn {
                background: #ffffff; color: #334155; border-color: #cbd5e1;
            }
            :root.light-theme #skmDineInTablePanel .di-tag-btn.active {
                background: #fef3c7; color: #b45309; border-color: #f59e0b;
            }
            :root.light-theme #skmDineInTablePanel .di-extra-btn {
                background: #e0f2fe; color: #0369a1; border-color: #7dd3fc;
            }
            :root.light-theme #skmDineInTablePanel .di-toggle-btn {
                background: #ffffff; color: #0f172a; border-color: #cbd5e1;
            }
        `;
        document.head.appendChild(st);
    }

    function diLoadCfg() {
        try {
            const raw = localStorage.getItem(DI_CFG_KEY());
            const localObj = raw ? JSON.parse(raw) : {};
            const cloudObj = (window.sysSettings && window.sysSettings.restaurantProCfg && typeof window.sysSettings.restaurantProCfg === 'object')
                ? window.sysSettings.restaurantProCfg
                : null;
            const pf = (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
            const isPureSpicy = pf.spicyNoodlePro === true && pf.restaurantPro !== true;
            const baseDef = isPureSpicy
                ? Object.assign({}, DEFAULT_RESTAURANT_CFG, {
                    showBtnMarket: false,
                    vipHourlyRate: 0,
                    quickKitchenTags: 'អត់ផ្សិត, អត់បន្លែ, អត់ស្ពៃ, អត់គីមឈី, ទឹកស៊ុបដាច់, ខ្ចប់ទៅផ្ទះ, ធ្វើមុន, អត់ប៊ីចេង',
                    quickExtrasList: '🥚 ពងទា:0.50:ម្ហូប, 🍜 មីថែម:0.75:ម្ហូប, 🧊 ទឹកកក ១ ធុង:1.00:ភេសជ្ជៈ, 🥤 ទឹកសុទ្ធ:0.50:ភេសជ្ជៈ'
                })
                : DEFAULT_RESTAURANT_CFG;
            const merged = (cloudObj && Number(cloudObj._updatedAt || 0) >= Number(localObj._updatedAt || 0))
                ? Object.assign({}, baseDef, localObj, cloudObj)
                : Object.assign({}, baseDef, localObj);
            if (isPureSpicy) {
                merged.showBtnMarket = false;
                merged.vipHourlyRate = 0;
            }
            return merged;
        } catch (e) {
            return Object.assign({}, DEFAULT_RESTAURANT_CFG);
        }
    }

    function diSaveCfg(nextCfg, syncCloud = true) {
        const stamped = Object.assign({}, nextCfg, { _updatedAt: Date.now() });
        try { localStorage.setItem(DI_CFG_KEY(), JSON.stringify(stamped)); } catch (e) {}
        if (syncCloud) {
            try {
                if (!window.sysSettings) window.sysSettings = {};
                window.sysSettings.restaurantProCfg = stamped;
                if (typeof window.getBranchKey === 'function') {
                    localStorage.setItem(window.getBranchKey('sys_settings'), JSON.stringify(window.sysSettings));
                }
                if (typeof window.saveData === 'function') {
                    window.saveData(window.userAccounts);
                }
            } catch (e) {}
        }
    }

    // Native POS Activity Log helper (matches main.js window.logAction + ks2_${br}_hist_pro!)
    window.skmLogRestaurantAction = function(type, itemName, qty, note) {
        try {
            const q = Number(qty || 1);
            if (typeof window.logAction === 'function') {
                window.logAction(String(type), String(itemName || '-'), q, String(note || ''), window.activeUser);
                if (typeof window.renderHistory === 'function') window.renderHistory();
                return;
            }
            const br = diGetBranch();
            const hKey = `ks2_${br}_hist_pro`;
            if (!Array.isArray(window.historyLog)) {
                try { window.historyLog = JSON.parse(localStorage.getItem(hKey) || '[]'); } catch (e) { window.historyLog = []; }
            }
            const actor = window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'POS';
            window.historyLog.unshift({
                id: Date.now(),
                date: new Date().toLocaleString('km-KH'),
                type: String(type),
                itemName: String(itemName || '-'),
                qty: q,
                note: `${note ? note + ' ' : ''}(${actor})`
            });
            if (window.historyLog.length > 500) window.historyLog.pop();
            localStorage.setItem(hKey, JSON.stringify(window.historyLog));
            if (typeof window.renderHistory === 'function') window.renderHistory();
        } catch (e) {}
    };

    // Cash Drawer Kick Helper (for Cash Settlement)
    async function diKickCashDrawer() {
        try {
            const sys = window.sysSettings || {};
            if (sys.toggleOpenCashDrawer === false) return;
            const depts = Array.isArray(sys.deptPrinters) ? sys.deptPrinters : [];
            const cashierP = depts.find(p => p && p.ip && p.ip !== 'default' && /cashier|គិតលុយ|main|receipt/i.test(String(p.name || '')));
            const ip = (cashierP && cashierP.ip) || String(sys.cashierPrinterIp || '').trim();
            const port = (cashierP && parseInt(cashierP.port)) || parseInt(sys.cashierPrinterPort) || 9100;
            if (!ip) return;
            const job = [{ targetName: 'Cashier Drawer', ip, port, text: '', cutPaper: false, openDrawer: true }];
            if (window.SKMDesktopBridge && typeof window.SKMDesktopBridge.printRawIp === 'function') {
                await window.SKMDesktopBridge.printRawIp(job);
            } else {
                const bridgeUrl = String(sys.printBridgeUrl || 'http://127.0.0.1:9191').trim().replace(/\/+$/, '');
                fetch(`${bridgeUrl}/print-batch`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jobs: job })
                }).catch(() => {});
            }
        } catch (e) {}
    }

    function diParseCsvLower(str) {
        return String(str || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    }

    function diParseExtrasList(str) {
        return String(str || '').split(',').map(part => {
            const t = part.trim();
            if (!t) return null;
            const segs = t.split(':').map(s => s.trim());
            if (segs.length >= 3) {
                const cat = segs.pop() || 'គ្រឿងបន្ថែម';
                const price = Math.max(0, parseFloat(segs.pop().replace(/[^0-9.]/g, '')) || 0);
                const name = segs.join(':').trim();
                return name ? { name, price, category: cat } : null;
            }
            if (segs.length === 2) {
                const price = Math.max(0, parseFloat(segs[1].replace(/[^0-9.]/g, '')) || 0);
                const name = segs[0].trim();
                return name ? { name, price, category: 'គ្រឿងបន្ថែម' } : null;
            }
            return { name: t, price: 0, category: 'គ្រឿងបន្ថែម' };
        }).filter(Boolean);
    }

    function diSerializeExtrasList(arr) {
        return (arr || []).filter(x => x && x.name).map(x => {
            const cleanName = String(x.name).replace(/[,:]/g, ' ').trim();
            const p = Math.max(0, Number(x.price || 0)).toFixed(2);
            const cat = String(x.category || 'គ្រឿងបន្ថែម').replace(/[,:]/g, ' ').trim() || 'គ្រឿងបន្ថែម';
            return `${cleanName}:${p}:${cat}`;
        }).join(', ');
    }

    // -------------------------------------------------------------------------
    // 1. HYBRID STOCK CHECKER (Food Unlimited vs Tracked Drinks) & SOLD OUT (86)
    // -------------------------------------------------------------------------
    window.isRestaurantUnlimitedItem = function(item) {
        if (!window.isDineInOpenBillEnabled()) return false;
        if (!item) return false;
        if (item._isMarketPrice || item._isQuickExtra || item._isVipRoomFee) return true;
        const cfg = diLoadCfg();
        if (cfg.stockMode === 'tracked_all') return false;

        const idStr = String(item.id || '');
        if (Array.isArray(cfg.unlimitedItemIds) && cfg.unlimitedItemIds.includes(idStr)) return true;

        const cat = String(item.category || '').trim().toLowerCase();
        const nm = String(item.baseName || item.name || '').trim().toLowerCase();

        if (cfg.stockMode === 'all_except_drinks') {
            const trackedList = diParseCsvLower(cfg.trackedDrinkCategories);
            const isTrackedDrink = trackedList.some(k => (cat && cat.includes(k)) || (nm && nm.includes(k)));
            return !isTrackedDrink;
        }
        // 'by_category'
        const unlList = diParseCsvLower(cfg.unlimitedCategories);
        return unlList.some(k => (cat && cat.includes(k)) || (nm && nm.includes(k)));
    };

    window.isItemSoldOutToday = function(prodId) {
        if (!prodId) return false;
        const cfg = diLoadCfg();
        return Array.isArray(cfg.soldOutIds) && cfg.soldOutIds.includes(String(prodId));
    };

    // STRICT DEFAULT OFF PER BRANCH!
    // Must have Admin Settings -> Tab 9 `floorPlan: true` AND explicitly enabled (`enabled: true`) for THIS branch!
    window.isDineInOpenBillEnabled = function() {
        try {
            const pf = (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
            // Single Source of Truth: MUST be explicitly turned ON in Admin Settings -> Tab 9 (pf.restaurantPro OR pf.spicyNoodlePro)
            if (pf.restaurantPro !== true && pf.spicyNoodlePro !== true) return false;
            const cfg = diLoadCfg();
            // Active when restaurantPro is ON unless Admin/Manager explicitly paused it via Floor Plan header toggle
            if (cfg.enabled === false) return false;
            return true;
        } catch (e) { return false; }
    };

    window.toggleDineInOpenBillMode = function() {
        if (!diIsMgrOrAdmin()) return diToast('⛔ មានតែ Admin ឬ Manager ប៉ុណ្ណោះអាចបិទ/បើកម៉ូដអាហារដ្ឋានបាន!', true);
        const pf = (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
        if (pf.restaurantPro !== true && pf.spicyNoodlePro !== true) return diToast('⛔ សូមបើកមុខងារ «អាហារដ្ឋាន Pro» ឬ «ហាងមីហឹរ Pro» ក្នុង Admin Settings (Tab 9 -> 9.3) ជាមុនសិន!', true);
        const next = !window.isDineInOpenBillEnabled();
        try { localStorage.setItem(DI_ENABLED_KEY(), String(next)); } catch (e) {}
        const curCfg = diLoadCfg();
        curCfg.enabled = next;
        diSaveCfg(curCfg, true);
        if (!next) window.diActiveTableName = '';
        window.renderDineInCartPanel();
        diDecoratePosProductCards();
        if (typeof window.renderFloorPlanUI === 'function') window.renderFloorPlanUI();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        diToast(next ? '🍽️ បានបើកម៉ូដអាហារដ្ឋាន (Open Table Bill + Hybrid Stock) សម្រាប់សាខានេះ!' : '⭕ បានបិទម៉ូដអាហារដ្ឋាន (ត្រឡប់ទៅម៉ូដលក់រាយធម្មតា)');
    };

    // Active state
    window.diActiveTableName = '';
    window.diActiveRoundTags = [];
    window.diDraftRoundNote = '';
    window.diShowExtrasStrip = false;
    window.diTablePanelCollapsed = false;
    window._diUserPinnedPanel = false;
    window._diPendingPaxByTable = {};

    window.toggleDiTablePanelCollapse = function() {
        window.diTablePanelCollapsed = !window.diTablePanelCollapsed;
        window._diUserPinnedPanel = !window.diTablePanelCollapsed;
        // Auto-accordion: when expanding full table panel on desktop, collapse bottom summary bar so both stay crisp!
        if (!window.diTablePanelCollapsed && window.innerWidth > 768) {
            const sumBody = document.getElementById('cartSummaryBody');
            if (sumBody) {
                sumBody.classList.add('collapsed');
                sumBody.style.display = 'none';
            }
        }
        window.renderDineInCartPanel();
    };

    function diGetOrderModeMeta(modeOverride) {
        const m = String(modeOverride || window.currentPosOrderMode || 'dinein').toLowerCase();
        if (m === 'takeaway') return { code: 'takeaway', shortTag: '🛍️ ខ្ចប់', fullBadge: '🛍️ ទិញខ្ចប់ (TAKEAWAY)' };
        if (m === 'delivery') return { code: 'delivery', shortTag: '🛵 ដឹកជញ្ជូន', fullBadge: '🛵 ដឹកជញ្ជូន (DELIVERY)' };
        return { code: 'dinein', shortTag: '🍽️ ញ៉ាំនៅហាង', fullBadge: '🍽️ ញ៉ាំនៅហាង (DINE-IN)' };
    }

    function diBuildTableInvoiceNote(inv, tbName) {
        const items = (inv && Array.isArray(inv.items)) ? inv.items : [];
        let hasDineIn = false, hasTakeaway = false, hasDelivery = false;
        items.forEach(it => {
            if (!it || it._isVipRoomFee) return;
            const m = String(it.orderMode || (it.isTakeaway ? 'takeaway' : 'dinein')).toLowerCase();
            if (m === 'takeaway') hasTakeaway = true;
            else if (m === 'delivery') hasDelivery = true;
            else hasDineIn = true;
        });
        let modePart = '[🍽️ ញ៉ាំនៅហាង]';
        if (hasTakeaway && !hasDineIn && !hasDelivery) modePart = '[🛍️ ទិញខ្ចប់]';
        else if (hasDelivery && !hasDineIn && !hasTakeaway) modePart = '[🛵 ដឹកជញ្ជូន]';
        else if (hasDineIn && hasTakeaway) modePart = '[🍽️ ញ៉ាំនៅហាង + 🛍️ មានខ្ចប់]';
        else if (hasDineIn && hasDelivery) modePart = '[🍽️ ញ៉ាំនៅហាង + 🛵 ដឹកជញ្ជូន]';
        else if (hasTakeaway && hasDelivery) modePart = '[🛍️ ទិញខ្ចប់ + 🛵 ដឹកជញ្ជូន]';

        const pax = (inv && inv.guestCount) || window._diPendingPaxByTable[tbName] || '';
        return `${modePart} [${tbName}]${pax ? ` (${pax}នាក់)` : ''}`;
    }

    function diPrintViaHiddenIframe(htmlBody, paperMm, titleTxt, opts = {}) {
        // 1. If Web Bluetooth ESC/POS is enabled & connected, send directly to BT printer
        if (window.SKMWebBtPrinter && window.SKMWebBtPrinter.isEnabled() && window.SKMWebBtPrinter.isConnected()) {
            window.SKMWebBtPrinter.printHtml(htmlBody, {
                title: titleTxt || 'SKM Print',
                isPaid: Boolean(opts.isPaid),
                plainText: opts.plainText || ''
            });
            return;
        }
        const mm = Math.max(50, parseFloat(paperMm) || 80);
        const oldFr = document.getElementById('skmDiHiddenPrintFrame');
        if (oldFr) oldFr.remove();

        const iframe = document.createElement('iframe');
        iframe.id = 'skmDiHiddenPrintFrame';
        iframe.style.cssText = 'position:fixed; right:0; bottom:0; width:0; height:0; border:0; visibility:hidden;';
        document.body.appendChild(iframe);

        const doc = iframe.contentWindow.document;
        doc.open();
        doc.write(`<!DOCTYPE html><html lang="km"><head><meta charset="UTF-8"><title>${diEsc(titleTxt || 'SKM Print')}</title>
            <link href="https://fonts.googleapis.com/css2?family=Battambang:wght@400;700&family=Kantumruy+Pro:wght@400;700;800&display=swap" rel="stylesheet">
            <style>
                @page { size: ${mm}mm auto; margin: 0; }
                html, body { width: 100%; margin: 0; padding: 0; background: #fff; color: #000; font-family: 'Battambang', 'Kantumruy Pro', sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .skm-di-print-wrap { width: 100%; max-width: ${mm}mm; margin: 0 auto; padding: 2.5mm 2.5mm 4mm; box-sizing: border-box; }
                .skm-page-break { page-break-after: always; break-after: page; height: 1px; margin: 8px 0; border-top: 1px dashed #000; }
                img { max-width: 100%; }
            </style></head><body><div class="skm-di-print-wrap">${htmlBody}</div></body></html>`);
        doc.close();

        let fired = false;
        const doPrint = () => {
            if (fired) return;
            fired = true;
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } catch (e) {
                try { window.print(); } catch (_) {}
            }
        };

        const imgs = Array.from(doc.querySelectorAll('img'));
        const imgPromises = imgs.map(im => new Promise(res => {
            if (im.complete) return res();
            im.onload = res;
            im.onerror = res;
        }));
        const fontsReady = (doc.fonts && doc.fonts.ready) ? doc.fonts.ready.catch(() => {}) : Promise.resolve();
        Promise.all([...imgPromises, fontsReady]).then(() => setTimeout(doPrint, 120));
        setTimeout(doPrint, 1150);
    }
    window._diDraftCartsByTable = {};
    window._diDraftMetaByTable = {};

    function diSaveDraftForTable(tbName) {
        const k = String(tbName || '').trim();
        if (!k) return;
        const noteEl = document.getElementById('diRoundCustomNoteInp');
        const noteVal = noteEl ? noteEl.value : (window.diDraftRoundNote || '');
        window._diDraftCartsByTable[k] = Array.isArray(window.cart) ? window.cart.map(c => Object.assign({}, c)) : [];
        window._diDraftMetaByTable[k] = {
            tags: Array.isArray(window.diActiveRoundTags) ? [...window.diActiveRoundTags] : [],
            note: noteVal
        };
    }

    function diRestoreDraftForTable(tbName) {
        const k = String(tbName || '').trim();
        const savedCart = k && Array.isArray(window._diDraftCartsByTable[k]) ? window._diDraftCartsByTable[k] : [];
        const savedMeta = (k && window._diDraftMetaByTable[k]) ? window._diDraftMetaByTable[k] : { tags: [], note: '' };
        window.cart = savedCart.map(c => Object.assign({}, c));
        window.diActiveRoundTags = Array.isArray(savedMeta.tags) ? [...savedMeta.tags] : [];
        window.diDraftRoundNote = String(savedMeta.note || '');
    }

    function diClearSavedDraftForTable(tbName) {
        const k = String(tbName || '').trim();
        if (!k) return;
        delete window._diDraftCartsByTable[k];
        delete window._diDraftMetaByTable[k];
    }
    const diRecentPrintSigs = {};

    // Lightweight Multi-Device Sync: pulls ONLY status != 'paid' orders (Waiter phone <-> Cashier PC)
    window.syncOpenTablesFromCloud = async function(silent = false) {
        if (!window.supabaseClient || !navigator.onLine) {
            if (!silent) diToast('⚠️ គ្មានអ៊ីនធឺណិត មិនអាចទាញស្ថានភាពតុពី Cloud បានទេ!', true);
            return;
        }
        const br = diGetBranch();
        try {
            if (!silent) diToast('🔄 កំពុងទាញស្ថានភាពតុថ្មីពី Cloud...');
            const { data, error } = await window.supabaseClient
                .from('pos_orders')
                .select('id,customer_name,customer_phone,total_amount,paid_amount,status,seller,order_data,note,timestamp')
                .eq('branch_id', br)
                .neq('status', 'paid')
                .limit(120);
            if (error) throw error;

            if (!Array.isArray(window.invoices)) window.invoices = [];
            const cloudOpenIds = new Set();

            (data || []).forEach(row => {
                if (!row || !row.id) return;
                const st = String(row.status || 'unpaid').toLowerCase();
                if (st === 'cancelled' || st === 'void' || st === 'refunded') return;
                cloudOpenIds.add(String(row.id));
                const paxMatch = String(row.note || '').match(/\((\d+)នាក់\)/);
                const mapped = {
                    id: String(row.id),
                    date: new Date(row.timestamp || Date.now()).toLocaleString('km-KH'),
                    timestamp: Number(row.timestamp || Date.now()),
                    customerName: row.customer_name || 'តុអាហារ',
                    customer: row.customer_name || 'តុអាហារ',
                    customerPhone: row.customer_phone || '',
                    totalAmount: Number(row.total_amount || 0),
                    total: Number(row.total_amount || 0),
                    paidUsd: Number(row.paid_amount || 0),
                    status: row.status || 'unpaid',
                    seller: row.seller || 'POS',
                    items: Array.isArray(row.order_data) ? row.order_data : [],
                    note: row.note || '',
                    guestCount: paxMatch ? parseInt(paxMatch[1]) : undefined,
                    isOpenTableBill: true
                };
                const idx = window.invoices.findIndex(i => i && String(i.id) === String(row.id));
                if (idx >= 0) {
                    const prev = window.invoices[idx];
                    if (!mapped.guestCount && prev.guestCount) mapped.guestCount = prev.guestCount;
                    window.invoices[idx] = Object.assign({}, prev, mapped);
                } else {
                    window.invoices.unshift(mapped);
                }
            });

            // Reconcile any local TBL- open bills settled/merged on another device
            const localMissingIds = window.invoices
                .filter(i => i && String(i.status || 'unpaid').toLowerCase() !== 'paid' && String(i.id || '').startsWith('TBL-') && !cloudOpenIds.has(String(i.id)) && (Date.now() - (i.timestamp || 0) > 6000))
                .map(i => String(i.id));

            if (localMissingIds.length > 0) {
                const { data: paidCheck } = await window.supabaseClient
                    .from('pos_orders')
                    .select('id,status,total_amount,paid_amount')
                    .eq('branch_id', br)
                    .in('id', localMissingIds);
                const statusById = {};
                (paidCheck || []).forEach(r => { statusById[String(r.id)] = r; });
                window.invoices = window.invoices.filter(i => {
                    const idStr = String(i?.id || '');
                    if (!localMissingIds.includes(idStr)) return true;
                    const cloudRow = statusById[idStr];
                    if (!cloudRow) return false;
                    if (String(cloudRow.status || '').toLowerCase() === 'paid') {
                        i.status = 'paid';
                        i.totalAmount = Number(cloudRow.total_amount || i.totalAmount || 0);
                        i.paidUsd = Number(cloudRow.paid_amount || i.totalAmount || 0);
                    }
                    return true;
                });
            }

            const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('invoices_pro') : `ks2_${br}_invoices_pro`;
            localStorage.setItem(invKey, JSON.stringify(window.invoices));
            if (typeof window.renderFloorPlanUI === 'function') window.renderFloorPlanUI();
            if (typeof window.renderDineInCartPanel === 'function') window.renderDineInCartPanel();
            if (typeof window.renderUnpaid === 'function') window.renderUnpaid();
            if (!silent) diToast(`✅ អាប់ដេតតុរួចរាល់! មានតុកំពុងបើក ${(data || []).length} វិក្កយបត្រ។`);
        } catch (err) {
            if (!silent) diToast('⚠️ មិនអាចទាញស្ថានភាពតុបានទេ!', true);
        }
    };

    // 👥 Guest Count (Pax) per table
    window.setActiveTableGuestCount = async function() {
        const tbName = window.diActiveTableName || '';
        if (!tbName) return;
        const openInv = diGetPrimaryOpenInvoice(tbName);
        const curPax = (openInv && openInv.guestCount) || window._diPendingPaxByTable[tbName] || 2;
        const val = prompt(`👥 កំណត់ចំនួនភ្ញៀវនៅ "${tbName}" (នាក់)៖`, String(curPax));
        if (val === null) return;
        const num = Math.max(1, Math.min(99, parseInt(val) || 1));
        window._diPendingPaxByTable[tbName] = num;
        if (openInv) {
            openInv.guestCount = num;
            openInv.note = String(openInv.note || '').replace(/\(\d+នាក់\)/g, '').trim() + ` (${num}នាក់)`;
            await diPersistInvoices(openInv);
        }
        window.renderDineInCartPanel();
        if (typeof window.renderFloorPlanUI === 'function') window.renderFloorPlanUI();
        diToast(`👥 បានកំណត់ភ្ញៀវ ${num} នាក់ សម្រាប់ "${tbName}"!`);
    };

    // 🔔 Rush / Follow-Up Kitchen Alert (No price charge, No stock deduction)
    window.sendRushKitchenAlert = async function() {
        const tbName = window.diActiveTableName || '';
        if (!tbName) return;
        const openInv = diGetPrimaryOpenInvoice(tbName);
        if (!openInv || !Array.isArray(openInv.items) || openInv.items.length === 0) {
            return diToast('⚠️ តុនេះមិនទាន់មានមុខម្ហូបដែលបានបញ្ជូនទេ!', true);
        }
        const reason = prompt(`🔔 រំលឹកផ្ទះបាយសម្រាប់ "${tbName}" (ឧ. ភ្ញៀវប្រញាប់, សូមលើកមុខម្ហូបមុន)៖`, 'ភ្ញៀវរង់ចាំយូរ — សូមជួយធ្វើមុន!');
        if (reason === null) return;
        const rushItems = openInv.items.filter(x => !x._isVipRoomFee).slice(-5);
        await diDispatchDepartmentTickets('rush', `🔔 RUSH • ${tbName}`, rushItems.length ? rushItems : [{ name: `រំលឹកតុ ${tbName}`, cartQty: 1 }], {
            noteText: reason.trim() || 'សូមជួយធ្វើមុន!'
        });
        window.skmLogRestaurantAction('🔔 រំលឹកផ្ទះបាយ', tbName, 1, reason.trim() || 'Rush Order');
        diToast(`🔔 បានផ្ញើសំបុត្ររំលឹកផ្ទះបាយសម្រាប់ "${tbName}" រួចរាល់!`);
    };

    // 🆓 Free / Comp Item ($0) with Password Gate & Activity Log
    window.compLastDraftCartItem = function() {
        const cart = Array.isArray(window.cart) ? window.cart : [];
        if (cart.length === 0) return diToast('⚠️ សូមចុចរើសមុខម្ហូប ឬភេសជ្ជៈចូលកន្ត្រកសិន ទើបអាចដាក់ «ថែមហ្វ្រី $0» បាន!', true);
        const item = cart[cart.length - 1];
        const cleanBase = String(item.baseName || item.name || '')
            .replace(/^(?:🆓\s*)+/, '')
            .replace(/\s*\[FREE:[^\]]*\]/g, '')
            .trim() || 'Item';

        // If already marked FREE, let user cancel free status or change reason cleanly (no duplicate tags!)
        if (item._isCompFree === true) {
            if (confirm(`មុខទំនិញ "${cleanBase}" ត្រូវបានដាក់ជា 🆓 ហ្វ្រី $0 រួចហើយ!
ចុច OK ដើម្បីដកស្លាកហ្វ្រីចេញ (គិតតម្លៃដើមវិញ)?`)) {
                item._isCompFree = false;
                delete item.phOverridePrice;
                if (item._origPrice != null) item.price = item._origPrice;
                if (item._origRiel != null) item.riel = item._origRiel;
                item.name = cleanBase;
                item.baseName = cleanBase;
                if (typeof window.renderCart === 'function') window.renderCart();
                diToast(`↩️ បានដូរ "${cleanBase}" មកគិតតម្លៃដើមវិញ!`);
            }
            return;
        }

        const applyComp = () => {
            const reason = prompt(`🆓 មូលហេតុថែមហ្វ្រី "${cleanBase}" ($0.00)៖`, 'ថែមជូនភ្ញៀវ VIP');
            if (reason === null) return;
            item.baseName = cleanBase;
            item._origPrice = item.price;
            item._origRiel = item.riel;
            item.price = 0;
            item.riel = 0;
            item.phOverridePrice = 0;
            item.modifierExtra = 0;
            item._isCompFree = true;
            item.name = `🆓 ${cleanBase} [FREE: ${reason.trim() || 'Comp'}]`;
            if (typeof window.renderCart === 'function') window.renderCart();
            window.skmLogRestaurantAction('🆓 ថែមហ្វ្រី ($0)', cleanBase, item.cartQty || 1, `${window.diActiveTableName || 'POS'} • ${reason.trim()}`);
            diToast(`🆓 បានដាក់ "${cleanBase}" ជាថែមហ្វ្រី ($0.00)!`);
        };
        if (typeof window.promptPasswordThenRun === 'function') {
            window.promptPasswordThenRun('🔐 បញ្ជាក់លេខកូដដើម្បីថែមហ្វ្រី ($0)', `ដាក់ "${item.baseName || item.name}" ជាថែមហ្វ្រី $0.00៖`, applyComp);
        } else {
            applyComp();
        }
    };


    function diGenOrderId(prefix, nowTs) {
        const brTag = String(diGetBranch() || 'BR').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'BR';
        const rnd = Math.random().toString(36).slice(2, 5).toUpperCase();
        return `${prefix}-${brTag}-${nowTs || Date.now()}-${rnd}`;
    }

    function diLoadTicketLog() {
        try { return JSON.parse(localStorage.getItem(DI_TICKET_LOG_KEY()) || '[]'); } catch (e) { return []; }
    }
    function diSaveTicketLog(entry) {
        try {
            const arr = diLoadTicketLog();
            arr.unshift(entry);
            localStorage.setItem(DI_TICKET_LOG_KEY(), JSON.stringify(arr.slice(0, 60)));
        } catch (e) {}
    }

    function diFindOpenInvoicesForTable(tbName) {
        const target = String(tbName || '').trim().toLowerCase();
        if (!target) return [];
        return (window.invoices || []).filter(inv => {
            if (!inv) return false;
            const st = String(inv.status || 'unpaid').toLowerCase();
            if (st === 'paid' || st === 'cancelled' || st === 'void' || st === 'refunded') return false;
            const cust = String(inv.customerName || inv.customer || '').trim().toLowerCase();
            const note = String(inv.note || '').toLowerCase();
            return cust === target || note.includes(`[${target}]`);
        });
    }

    function diGetPrimaryOpenInvoice(tbName) {
        const list = diFindOpenInvoicesForTable(tbName);
        return list.length > 0 ? list[0] : null;
    }

    function diCalcItemLineTotal(it) {
        if (!it) return 0;
        if (it._isCompFree === true || it.isFoc === true) return 0;
        const nmStr = String(it.name || '');
        if (nmStr.startsWith('🆓') && nmStr.includes('[FREE:')) return 0;
        const q = Math.max(0, Number(it.cartQty ?? it.qty ?? 1) || 0);
        const unitP = (Number(it.price || 0) || 0) + (Number(it.modifierExtra || 0) || 0);
        let line = q * unitP;
        const dv = Number(it.itemDiscVal || 0) || 0;
        if (dv > 0) {
            if (it.itemDiscType === '$') line = Math.max(0, line - dv);
            else line = Math.max(0, line * (1 - Math.min(100, dv) / 100));
        }
        return Number(line.toFixed(2));
    }

    function diRecalcInvoiceTotal(inv) {
        const items = Array.isArray(inv.items) ? inv.items : [];
        const subtotal = items.reduce((s, it) => s + diCalcItemLineTotal(it), 0);
        inv.subtotal = Number(subtotal.toFixed(2));
        inv.totalAmount = Number(subtotal.toFixed(2));
        inv.total = inv.totalAmount;
        return inv.totalAmount;
    }

    // -------------------------------------------------------------------------
    // VIP / KTV ROOM HOURLY TIMER CALCULATION
    // -------------------------------------------------------------------------
    function diIsVipTable(tbName) {
        const cfg = diLoadCfg();
        const kws = diParseCsvLower(cfg.vipKeywords);
        const nm = String(tbName || '').toLowerCase();
        if (kws.some(k => nm.includes(k))) return true;
        // Also check floorPlanData zone
        const tables = window.sysSettings?.floorPlanData?.tables || [];
        const found = tables.find(t => t && String(t.name || '').toLowerCase() === nm);
        if (found && kws.some(k => String(found.zone || '').toLowerCase().includes(k))) return true;
        return false;
    }

    function diCalcVipTimerInfo(openInv, tbName) {
        if (!openInv || !diIsVipTable(tbName)) return null;
        const cfg = diLoadCfg();
        const rate = Math.max(0, Number(cfg.vipHourlyRate || 0));
        if (rate <= 0) return null;
        const startMs = Number(openInv.timestamp || Date.now());
        const elapsedMin = Math.max(1, Math.floor((Date.now() - startMs) / 60000));
        const hrs = Math.floor(elapsedMin / 60);
        const mins = elapsedMin % 60;
        let billableHours = elapsedMin / 60;
        if (cfg.vipRounding === 'hour_up') billableHours = Math.max(1, Math.ceil(elapsedMin / 60));
        else if (cfg.vipRounding === '15min') billableHours = Math.max(0.25, Math.ceil(elapsedMin / 15) * 0.25);
        const feeUsd = Number((billableHours * rate).toFixed(2));
        return { elapsedMin, label: `${hrs > 0 ? hrs + 'ម៉ ' : ''}${mins}នាទី`, billableHours, rate, feeUsd };
    }

    // -------------------------------------------------------------------------
    // STOCK SYNC (HYBRID: Skips Unlimited Food Items! Updates ONLY Tracked Stock)
    // -------------------------------------------------------------------------
    async function diAdjustInventoryStock(itemsList, deltaSign) {
        const invArr = Array.isArray(window.inventory) ? window.inventory : [];
        const changedIds = new Set();

        const applyOne = (prodId, prodName, qtyDelta, itemRef) => {
            if (!qtyDelta) return;
            let p = invArr.find(x => x && String(x.id) === String(prodId));
            if (!p && prodName) {
                const nm = String(prodName).trim().toLowerCase();
                p = invArr.find(x => x && String(x.name || '').trim().toLowerCase() === nm);
            }
            // Hybrid Stock Rule: Skip stock deduction/restoration for Unlimited Food items!
            if (window.isRestaurantUnlimitedItem(p || itemRef)) return;
            if (!p) return;
            const cur = parseInt(p.qty) || 0;
            p.qty = Math.max(0, cur + qtyDelta);
            changedIds.add(String(p.id));
        };

        (itemsList || []).forEach(it => {
            if (!it) return;
            const q = Math.max(1, parseInt(it.cartQty ?? it.qty ?? 1) || 1);
            if (it.isCombo && Array.isArray(it.comboItems) && it.comboItems.length > 0) {
                it.comboItems.forEach(comp => {
                    const cq = (parseInt(comp.qty) || 1) * q;
                    applyOne(comp.id, comp.name, deltaSign * cq, comp);
                });
            } else {
                applyOne(it.id, it.baseName || it.name, deltaSign * q, it);
            }
        });

        if (changedIds.size === 0) return;
        const br = diGetBranch();
        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${br}_inv_pro`;
        try { localStorage.setItem(invKey, JSON.stringify(invArr)); } catch (e) {}
        if (typeof window.renderInventory === 'function') window.renderInventory();
        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();

        if (window.supabaseClient && navigator.onLine) {
            const nowIso = new Date().toISOString();
            for (const pid of changedIds) {
                const p = invArr.find(x => x && String(x.id) === pid);
                if (!p) continue;
                try {
                    await window.supabaseClient.from('pos_products')
                        .update({ qty: p.qty, updated_at: nowIso })
                        .eq('id', pid).eq('branch_id', br);
                } catch (e) {}
            }
        }
    }

    async function diPersistInvoices(targetInv, deletedInvId = null) {
        const br = diGetBranch();
        const invKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('invoices_pro') : `ks2_${br}_invoices_pro`;
        try { localStorage.setItem(invKey, JSON.stringify(window.invoices || [])); } catch (e) {}

        if (typeof window.renderUnpaid === 'function') window.renderUnpaid();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        if (typeof window.refreshFloorPlanStatus === 'function') window.refreshFloorPlanStatus();

        if (window.supabaseClient && navigator.onLine) {
            try {
                if (deletedInvId) {
                    await window.supabaseClient.from('pos_orders')
                        .delete().eq('id', String(deletedInvId)).eq('branch_id', br);
                } else if (targetInv) {
                    const cleanItems = (Array.isArray(targetInv.items) ? targetInv.items : []).map(it => {
                        if (!it || typeof it !== 'object') return it;
                        const { image: _strip, ...rest } = it;
                        return rest;
                    });
                    const tot = Number(targetInv.totalAmount ?? targetInv.total ?? 0);
                    const paid = targetInv.paidUsd != null ? Number(targetInv.paidUsd) : (targetInv.status === 'paid' ? tot : 0);
                    await window.supabaseClient.from('pos_orders').upsert({
                        id: String(targetInv.id),
                        branch_id: br,
                        customer_name: String(targetInv.customerName || targetInv.customer || 'តុអាហារ'),
                        customer_phone: String(targetInv.customerPhone || ''),
                        total_amount: tot,
                        paid_amount: paid,
                        status: String(targetInv.status || 'unpaid'),
                        seller: String(targetInv.seller || (window.activeUser?.fullName || window.activeUser?.username || 'POS')),
                        order_data: cleanItems,
                        note: String(targetInv.note || ''),
                        timestamp: typeof targetInv.timestamp === 'number' ? targetInv.timestamp : Date.now()
                    }, { onConflict: 'id' });
                }
            } catch (e) {
                console.warn('[SKM DineIn Cloud Sync]', e);
            }
        }
    }

    // -------------------------------------------------------------------------
    // MULTI-DEPARTMENT ROUTING & KITCHEN PRINTING (With 5-Sec Dedup Guard)
    // -------------------------------------------------------------------------
    function diGroupItemsByDepartment(itemsList) {
        const sys = window.sysSettings || {};
        const depts = Array.isArray(sys.deptPrinters) ? sys.deptPrinters.filter(p => p && p.name) : [];
        const routing = sys.categoryRouting || {};

        const groups = {};
        const fallbackPrinters = depts.filter(p => {
            const nm = String(p.name || '').toLowerCase();
            return nm.includes('kitchen') || nm.includes('ផ្ទះបាយ') || nm.includes('bar') || nm.includes('បារ') || p.type === 'network';
        });
        const defaultTarget = fallbackPrinters[0] || depts[0] || { id: 'kitchen_default', name: 'ផ្ទះបាយ (Kitchen)', type: 'local', ip: '', port: 9100, winPrinter: '' };

        (itemsList || []).forEach(it => {
            const cat = String(it.category || '').trim();
            const routedPid = routing[cat] || '';
            let target = null;
            if (routedPid && routedPid !== 'none' && routedPid !== 'cashier') {
                target = depts.find(d => d.id === routedPid || d.name === routedPid) || null;
            }
            if (!target) target = defaultTarget;
            const gKey = String(target.id || target.name);
            if (!groups[gKey]) groups[gKey] = { printer: target, items: [] };
            groups[gKey].items.push(it);
        });
        return Object.values(groups);
    }

    function diBuildSlipText(title, deptName, tableLabel, roundNo, itemsList, noteText, orderModeLabel = '') {
        const lines = [
            `*** ${title} ***`,
            orderModeLabel ? `Mode: ${orderModeLabel}` : '',
            `Dept: ${deptName}`,
            `Table: ${tableLabel || '-'}`,
            roundNo ? `Round: #${roundNo}` : '',
            `Staff: ${window.activeUser?.fullName || window.activeUser?.username || 'POS'}`,
            `Time: ${new Date().toLocaleTimeString('en-GB')}`,
            '--------------------------------'
        ].filter(Boolean);
        (itemsList || []).forEach(it => {
            const q = it.cartQty || it.qty || 1;
            lines.push(`${q}x  ${it.name || it.itemName || 'Item'}`);
            if (it.modifierLabel) lines.push(`    -> ${it.modifierLabel}`);
            if (it.kitchenNote) lines.push(`    * ${it.kitchenNote}`);
            if (it.note) lines.push(`    * ${it.note}`);
        });
        if (noteText) {
            lines.push('--------------------------------');
            lines.push(`Note: ${noteText}`);
        }
        return lines.join('\n');
    }

    function diBuildSlipHtml(title, deptName, tableLabel, roundNo, itemsList, noteText, isVoid = false, orderModeLabel = '') {
        const color = isVoid ? '#dc2626' : '#000';
        const rows = (itemsList || []).map(it => {
            const q = it.cartQty || it.qty || 1;
            const itemModeBadge = (it.isTakeaway || it.orderMode === 'takeaway')
                ? '<span style="display:inline-block;border:1.5px solid #000;padding:0 4px;font-size:11px;font-weight:900;margin-left:4px;">🛍️ ខ្ចប់</span>'
                : (it.orderMode === 'delivery' ? '<span style="display:inline-block;border:1.5px solid #000;padding:0 4px;font-size:11px;font-weight:900;margin-left:4px;">🛵 ដឹក</span>' : '');
            const spBadge = (it.spicyLevel !== undefined && it.spicyLevel !== '')
                ? `<span style="display:inline-block;border:2px solid #000;background:#000;color:#fff;padding:1px 6px;font-size:12.5px;font-weight:900;margin-left:4px;">🌶️ កម្រិត ${diEsc(it.spicyLevel)}</span>`
                : '';
            const cleanDispName = String(it.baseName || it.name || it.itemName || 'Item').replace(/\s*\[🌶️[^\]]*\]/g, '');
            const sub = [it.kitchenNote ? `${diEsc(it.kitchenNote)}` : '', it.note ? `${diEsc(it.note)}` : ''].filter(Boolean).join(' • ');
            return `<tr>
                <td style="padding:5px 0;font-weight:900;font-size:15px;width:44px;color:${color};vertical-align:top;">${isVoid ? '-' : ''}${q}x</td>
                <td style="padding:5px 0;font-weight:800;font-size:13.5px;color:${color};">${diEsc(cleanDispName)}${spBadge}${itemModeBadge}${sub ? `<div style="font-size:12px;font-weight:900;color:#000;margin-top:2px;">📝 ${sub}</div>` : ''}</td>
            </tr>`;
        }).join('');
        return `<div style="font-family:'Battambang','Kantumruy Pro',sans-serif;color:#000;padding:4px;">
            <div style="text-align:center;font-weight:900;font-size:16px;color:${color};border-bottom:2px dashed #000;padding-bottom:4px;margin-bottom:6px;">${diEsc(title)}</div>
            ${orderModeLabel ? `<div style="text-align:center;font-weight:900;font-size:13.5px;border:2px solid #000;padding:3px 6px;margin-bottom:6px;">${diEsc(orderModeLabel)}</div>` : ''}
            <div style="font-size:12px;margin-bottom:6px;line-height:1.5;">
                <div><b>ផ្នែក៖</b> ${diEsc(deptName)}</div>
                <div><b>តុ/យោង៖</b> <span style="font-size:15px;font-weight:900;">${diEsc(tableLabel || '-')}</span>${roundNo ? ` (លើកទី ${roundNo})` : ''}</div>
                <div><b>បុគ្គលិក៖</b> ${diEsc(window.activeUser?.fullName || window.activeUser?.username || 'POS')} • ${new Date().toLocaleTimeString('km-KH')}</div>
            </div>
            <table style="width:100%;border-collapse:collapse;border-top:1px dashed #000;border-bottom:1px dashed #000;margin:6px 0;">${rows}</table>
            ${noteText ? `<div style="font-size:12.5px;font-weight:900;margin-top:6px;padding:4px;border:1px solid #000;">📝 ${diEsc(noteText)}</div>` : ''}
        </div>`;
    }

    async function diDispatchDepartmentTickets(ticketType, tableLabel, itemsList, opts = {}) {
        if (!Array.isArray(itemsList) || itemsList.length === 0) return { sentCount: 0, departments: [] };
        const roundNo = opts.roundNo || '';
        const noteText = opts.noteText || '';
        const orderModeLabel = opts.orderModeLabel || '';
        const isVoid = ticketType === 'void';
        const isMove = ticketType === 'move';

        const sig = `${ticketType}|${tableLabel}|${roundNo}|${itemsList.map(i => `${i.id || i.name}:${i.cartQty || i.qty || 1}`).join(',')}`;
        const now = Date.now();
        Object.keys(diRecentPrintSigs).forEach(k => { if (now - diRecentPrintSigs[k] > 8000) delete diRecentPrintSigs[k]; });
        if (diRecentPrintSigs[sig] && (now - diRecentPrintSigs[sig]) < 5000) {
            return { sentCount: 0, departments: [], deduped: true };
        }
        diRecentPrintSigs[sig] = now;

        const isRush = ticketType === 'rush';
        const title = isVoid
            ? '❌ លុបមុខម្ហូប (VOID / CANCEL)'
            : (isRush ? '🔔 រំលឹកផ្ទះបាយ (RUSH / សូមធ្វើមុន!)' : (isMove ? '🔄 ប្តូរតុ/ផ្ទេរមុខ (TABLE TRANSFER)' : (roundNo > 1 ? `➕ បញ្ជាថែមលើកទី ${roundNo} (ADD-ON)` : '👨‍🍳 បញ្ជាចម្អិនថ្មី (NEW ORDER)')));

        const groups = diGroupItemsByDepartment(itemsList);
        const sys = window.sysSettings || {};
        const bridgeUrl = String(sys.printBridgeUrl || 'http://127.0.0.1:9191').trim().replace(/\/+$/, '');
        const paperMm = parseFloat(sys.customReceiptConfig?.paperMm) || 80;

        const rawJobs = [];
        const silentHtmlJobs = [];
        const deptNames = [];

        groups.forEach(g => {
            deptNames.push(g.printer.name);
            const txt = diBuildSlipText(title, g.printer.name, tableLabel, roundNo, g.items, noteText, orderModeLabel);
            const html = diBuildSlipHtml(title, g.printer.name, tableLabel, roundNo, g.items, noteText, isVoid, orderModeLabel);

            diSaveTicketLog({
                id: 'KT_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                type: ticketType,
                title,
                dept: g.printer.name,
                table: tableLabel,
                roundNo,
                time: new Date().toLocaleTimeString('km-KH'),
                items: g.items.map(x => ({ name: x.name, qty: x.cartQty || x.qty || 1 })),
                note: noteText,
                html
            });

            if (g.printer.ip && g.printer.ip !== 'default') {
                rawJobs.push({
                    targetName: g.printer.name,
                    ip: g.printer.ip,
                    port: parseInt(g.printer.port) || 9100,
                    text: txt,
                    cutPaper: true,
                    openDrawer: false
                });
            } else if (g.printer.winPrinter || sys.silentPrintMode === 'desktop_silent') {
                silentHtmlJobs.push({
                    html,
                    deviceName: g.printer.winPrinter || String(sys.cashierWinPrinter || '').trim(),
                    paperMm,
                    title: `${title} - ${g.printer.name}`
                });
            }
        });

        let printedHardware = false;
        if (window.SKMDesktopBridge) {
            if (rawJobs.length > 0 && typeof window.SKMDesktopBridge.printRawIp === 'function') {
                try { const r = await window.SKMDesktopBridge.printRawIp(rawJobs); if (r && r.ok) printedHardware = true; } catch (e) {}
            }
            if (silentHtmlJobs.length > 0 && typeof window.SKMDesktopBridge.printSilentHtml === 'function') {
                for (const job of silentHtmlJobs) {
                    try { const r2 = await window.SKMDesktopBridge.printSilentHtml(job); if (r2 && r2.ok) printedHardware = true; } catch (e) {}
                }
            }
        }

        if (!printedHardware && rawJobs.length > 0 && navigator.onLine) {
            try {
                const resp = await fetch(`${bridgeUrl}/print-batch`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jobs: rawJobs })
                });
                if (resp.ok) printedHardware = true;
            } catch (e) {}
        }

        const allowBrowserKitchenPrint = (sys.autoKitchenBrowserPrint === true) || (sys.proFeatures && sys.proFeatures.kitchenAutoPrint === true);
        if (!printedHardware && allowBrowserKitchenPrint && groups.length > 0) {
            const combinedHtml = groups.map(g => diBuildSlipHtml(title, g.printer.name, tableLabel, roundNo, g.items, noteText, isVoid, orderModeLabel)).join('<div class="skm-page-break"></div>');
            const combinedTxt = groups.map(g => diBuildSlipText(title, g.printer.name, tableLabel, roundNo, g.items, noteText, orderModeLabel)).join('\n================================\n');
            diPrintViaHiddenIframe(combinedHtml, paperMm, title, { isPaid: false, plainText: combinedTxt });
        }

        if (isVoid) {
            const tok = (sys.orderTelegramBotToken || sys.serviceTelegramBotToken || sys.telegramBotToken || window.telegramBotToken || '').trim();
            const cid = (sys.orderTelegramChatId || sys.serviceTelegramChatId || sys.telegramChatId || window.telegramChatId || '').trim();
            if (tok && cid && navigator.onLine) {
                const listTxt = itemsList.map(it => `• -${it.cartQty || it.qty || 1}x ${diEsc(it.name || 'Item')}`).join('\n');
                const msg = `🚨 <b>❌ VOID / លុបមុខម្ហូបពីតុ ${diEsc(tableLabel)}</b>\n🏪 ហាង: <b>${diEsc(window.shopName || diGetBranch())}</b>\n👤 អ្នកលុប: ${diEsc(window.activeUser?.fullName || window.activeUser?.username || 'Staff')}\n\n${listTxt}` + (noteText ? `\n📝 ${diEsc(noteText)}` : '');
                fetch(`https://api.telegram.org/bot${tok}/sendMessage`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ chat_id: cid, text: msg, parse_mode: 'HTML' })
                }).catch(() => {});
            }
        }

        return { sentCount: groups.length, departments: deptNames, printedHardware };
    }

    // -------------------------------------------------------------------------
    // 2. SEND NEW ORDER / ADD-ON ROUND TO KITCHEN (ATTACH TO OPEN TABLE BILL)
    // -------------------------------------------------------------------------
    window.toggleDiKitchenTag = function(tag) {
        const idx = window.diActiveRoundTags.indexOf(tag);
        if (idx >= 0) window.diActiveRoundTags.splice(idx, 1);
        else window.diActiveRoundTags.push(tag);
        window.renderDineInCartPanel();
    };

    window.sendNewItemsToKitchenForActiveTable = async function() {
        const tbName = (window.diActiveTableName || document.getElementById('posTableSelect')?.value || document.getElementById('posCustomerName')?.value || '').trim();
        if (!tbName) {
            diToast('⚠️ សូមជ្រើសរើសលេខតុជាមុនសិន!', true);
            if (typeof window.openFloorPlanModal === 'function') window.openFloorPlanModal();
            return;
        }
        const draftCart = Array.isArray(window.cart) ? window.cart.filter(Boolean) : [];
        if (draftCart.length === 0) {
            return diToast('⚠️ មិនទាន់មានមុខទំនិញថ្មីក្នុងកន្ត្រកដើម្បីបញ្ជូនទៅផ្ទះបាយទេ!', true);
        }

        const seller = window.activeUser ? (window.activeUser.fullName || window.activeUser.username) : 'POS';
        const nowTs = Date.now();
        const nowTime = new Date(nowTs).toLocaleTimeString('km-KH', { hour: '2-digit', minute: '2-digit' });
        const customRoundNote = (document.getElementById('diRoundCustomNoteInp')?.value || window.diDraftRoundNote || '').trim();
        const combinedRoundNote = [...window.diActiveRoundTags, customRoundNote].filter(Boolean).join(' • ');

        let openInv = diGetPrimaryOpenInvoice(tbName);
        let roundNo = 1;

        const orderModesOn = Boolean(window.sysSettings?.proFeatures?.orderModes);
        const activeGlobalMode = orderModesOn ? String(window.currentPosOrderMode || 'dinein').toLowerCase() : 'dinein';

        const newItemsToAppend = draftCart.map((c, idx) => {
            const q = Math.max(1, parseInt(c.cartQty ?? c.qty ?? 1) || 1);
            const isFreeItem = Boolean(c._isCompFree === true || c.isFoc === true || (String(c.name || '').startsWith('🆓') && String(c.name || '').includes('[FREE:')));
            const unitP = isFreeItem ? 0 : (Number(c.price || 0) || 0);
            const modEx = isFreeItem ? 0 : (Number(c.modifierExtra || 0) || 0);
            const isUnl = window.isRestaurantUnlimitedItem(c);
            const itemMode = (c.isTakeaway === true || activeGlobalMode === 'takeaway')
                ? 'takeaway'
                : (activeGlobalMode === 'delivery' ? 'delivery' : 'dinein');
            const baseNote = c.kitchenNote || combinedRoundNote || '';
            return {
                uid: 'SI_' + nowTs + '_' + idx + '_' + Math.random().toString(36).slice(2, 5),
                id: (c.isSpicyBowl && c.baseProdId) ? c.baseProdId : c.id,
                baseProdId: c.baseProdId || c.id,
                name: c.name,
                baseName: c.baseName || c.name,
                spicyLevel: c.spicyLevel !== undefined ? c.spicyLevel : '',
                isSpicyBowl: Boolean(c.isSpicyBowl),
                price: unitP,
                riel: isFreeItem ? 0 : (Number(c.riel) || Math.round((unitP + modEx) * (window.cartRate || 4000))),
                unit: c.unit || '',
                category: c.category || '',
                cartQty: q,
                qty: q,
                orderMode: itemMode,
                isTakeaway: itemMode === 'takeaway',
                isCombo: Boolean(c.isCombo),
                comboItems: Array.isArray(c.comboItems) ? c.comboItems : undefined,
                modifierLabel: c.modifierLabel || '',
                modifierExtra: modEx,
                itemDiscVal: Number(c.itemDiscVal || 0) || 0,
                itemDiscType: c.itemDiscType || '%',
                kitchenNote: baseNote,
                _isCompFree: isFreeItem,
                _isUnlimitedFood: isUnl,
                _isMarketPrice: Boolean(c._isMarketPrice),
                _isQuickExtra: Boolean(c._isQuickExtra),
                _isVipRoomFee: Boolean(c._isVipRoomFee),
                _sentToKitchen: true,
                _sentAt: nowTime,
                _sentBy: seller
            };
        });

        const roundHasTakeaway = newItemsToAppend.some(x => x.orderMode === 'takeaway');
        const roundHasDelivery = newItemsToAppend.some(x => x.orderMode === 'delivery');
        const roundHasDineIn   = newItemsToAppend.some(x => x.orderMode === 'dinein');
        const roundModeLabel = (roundHasTakeaway && !roundHasDineIn && !roundHasDelivery)
            ? '🛍️ ទិញខ្ចប់ (TAKEAWAY)'
            : ((roundHasDelivery && !roundHasDineIn && !roundHasTakeaway)
                ? '🛵 ដឹកជញ្ជូន (DELIVERY)'
                : ((roundHasDineIn && roundHasTakeaway)
                    ? '🍽️ ញ៉ាំនៅហាង + 🛍️ មានមុខខ្ចប់'
                    : '🍽️ ញ៉ាំនៅហាង (DINE-IN)'));

        if (openInv) {
            const prevMaxRound = (openInv.items || []).reduce((mx, x) => Math.max(mx, Number(x._sentRound || 1)), 1);
            roundNo = prevMaxRound + 1;
            newItemsToAppend.forEach(x => { x._sentRound = roundNo; });
            if (!Array.isArray(openInv.items)) openInv.items = [];
            openInv.items.push(...newItemsToAppend);
            openInv.note = diBuildTableInvoiceNote(openInv, tbName);
            diRecalcInvoiceTotal(openInv);
            openInv.updatedAt = nowTs;
        } else {
            roundNo = 1;
            newItemsToAppend.forEach(x => { x._sentRound = 1; });
            openInv = {
                id: diGenOrderId('TBL', nowTs),
                date: new Date(nowTs).toLocaleString('km-KH'),
                timestamp: nowTs,
                customerName: tbName,
                customer: tbName,
                customerPhone: document.getElementById('posCustomerPhone')?.value?.trim() || '',
                seller,
                status: 'unpaid',
                isOpenTableBill: true,
                items: newItemsToAppend,
                paidUsd: 0,
                guestCount: window._diPendingPaxByTable[tbName] || undefined,
                note: ''
            };
            openInv.note = diBuildTableInvoiceNote(openInv, tbName);
            diRecalcInvoiceTotal(openInv);
            if (!Array.isArray(window.invoices)) window.invoices = [];
            window.invoices.unshift(openInv);
        }

        // 1. Deduct stock ONLY for tracked items (drinks/retail) — Unlimited food is automatically skipped!
        await diAdjustInventoryStock(newItemsToAppend, -1);

        // 2. Dispatch ONLY non-room-fee items to Kitchen / Bar printers
        const kitchenPrintable = newItemsToAppend.filter(x => !x._isVipRoomFee);
        const dispatchRes = await diDispatchDepartmentTickets('order', tbName, kitchenPrintable, {
            roundNo,
            noteText: combinedRoundNote,
            orderModeLabel
        });

        // 3. Persist the single Open Table Invoice
        await diPersistInvoices(openInv);

        // 4. Clear draft cart & round tags
        diClearSavedDraftForTable(tbName);
        window.cart = [];
        window.diActiveRoundTags = [];
        window.diDraftRoundNote = '';
        const noteInp = document.getElementById('diRoundCustomNoteInp');
        if (noteInp) noteInp.value = '';
        window.diTablePanelCollapsed = false;
        window._diUserPinnedPanel = false;
        if (orderModesOn && activeGlobalMode !== 'dinein' && typeof window.setPosOrderMode === 'function') {
            window.setPosOrderMode('dinein');
        }
        if (typeof window.renderCart === 'function') window.renderCart();
        window.renderDineInCartPanel();

        const deptTxt = dispatchRes.departments.length ? ` (${dispatchRes.departments.join(', ')})` : '';
        diToast(`👨‍🍳 បានបញ្ជូន ${newItemsToAppend.length} មុខថ្មី (លើកទី ${roundNo}) ទៅផ្ទះបាយ${deptTxt} ជោគជ័យ!`);
    };

    // -------------------------------------------------------------------------
    // 3. RETURN UNOPENED DRINKS (🍺 សងភេសជ្ជៈមិនទាន់គាស់ — បូកស្តុកវិញ តែមិនព្រីន VOID រំខានចុងភៅ!)
    // -------------------------------------------------------------------------
    window.returnUnopenedTableItem = function(invId, itemUid, itemIndex) {
        const inv = (window.invoices || []).find(i => i && String(i.id) === String(invId));
        if (!inv || !Array.isArray(inv.items)) return;
        const idx = itemUid ? inv.items.findIndex(x => x && x.uid === itemUid) : Number(itemIndex);
        if (idx < 0 || !inv.items[idx]) return;

        const targetItem = inv.items[idx];
        const curQty = Math.max(1, parseInt(targetItem.cartQty ?? targetItem.qty ?? 1) || 1);
        const tbName = inv.customerName || inv.customer || window.diActiveTableName || '';
        const cfg = diLoadCfg();

        const runReturn = async () => {
            let retQty = 1;
            if (curQty > 1) {
                const asked = prompt(`🍺 សងភេសជ្ជៈ/ទំនិញមិនទាន់គាស់ — "${targetItem.name}" (មាន ${curQty})\nចង់សងវិញប៉ុន្មាន? (វាយ 1 ដល់ ${curQty})`, '1');
                if (asked === null) return;
                const parsedRet = parseInt(String(asked).trim(), 10);
                if (!Number.isFinite(parsedRet) || parsedRet <= 0 || parsedRet > curQty) {
                    return diToast(`⚠️ សូមវាយចំនួនត្រឹមត្រូវចាប់ពី 1 ដល់ ${curQty}!`, true);
                }
                retQty = parsedRet;
            } else {
                if (!confirm(`🍺 បញ្ជាក់សង "${targetItem.name}" (×1) មិនទាន់គាស់វិញ (បូកស្តុកត្រឡប់មកវិញ មិនរំខានចុងភៅ)?`)) return;
            }

            if (retQty >= curQty) inv.items.splice(idx, 1);
            else { targetItem.cartQty = curQty - retQty; targetItem.qty = targetItem.cartQty; }

            // Restore tracked stock cleanly WITHOUT sending a VOID ticket to the kitchen!
            await diAdjustInventoryStock([Object.assign({}, targetItem, { cartQty: retQty, qty: retQty })], +1);

            diSaveTicketLog({
                id: 'RET_' + Date.now(),
                type: 'return',
                title: '🍺 សងភេសជ្ជៈមិនទាន់គាស់ (Unopened Return)',
                dept: 'Cashier / Stock (No Kitchen Print)',
                table: tbName,
                roundNo: '',
                time: new Date().toLocaleTimeString('km-KH'),
                items: [{ name: targetItem.name, qty: retQty }],
                note: `បូកស្តុក +${retQty} វិញដោយ ${window.activeUser?.fullName || window.activeUser?.username || 'Staff'}`
            });

            if (inv.items.length === 0) {
                window.invoices = (window.invoices || []).filter(i => i !== inv);
                await diPersistInvoices(null, inv.id);
            } else {
                diRecalcInvoiceTotal(inv);
                await diPersistInvoices(inv);
            }
            window.skmLogRestaurantAction('🍺 សងភេសជ្ជៈ', targetItem.name, retQty, `តុ ${tbName} (មិនទាន់គាស់)`);
            window.renderDineInCartPanel();
            diToast(`🍺 បានសង ${retQty}× "${targetItem.name}" + បូកស្តុកវិញរួចរាល់ (មិនរំខានផ្ទះបាយ)!`);
        };

        if (cfg.requirePwForDrinkReturn && typeof window.promptPasswordThenRun === 'function') {
            window.promptPasswordThenRun('🔐 បញ្ជាក់លេខកូដដើម្បីសងភេសជ្ជៈ', `សង "${targetItem.name}" ចេញពីតុ ${tbName}`, runReturn);
        } else {
            runReturn();
        }
    };

    // -------------------------------------------------------------------------
    // 4. VOID SENT ITEM (PASSWORD GATE + RESTORE TRACKED STOCK + KITCHEN VOID SLIP + TELEGRAM)
    // -------------------------------------------------------------------------
    window.voidSentTableItem = function(invId, itemUid, itemIndex) {
        if (typeof window.canPerformProtectedAction === 'function' && !window.canPerformProtectedAction('cancel_order')) {
            return diToast('⛔ គណនីនេះមិនមានសិទ្ធិលុបមុខម្ហូបដែលបានបញ្ជូនទៅផ្ទះបាយទេ! សូមសួរ Admin។', true);
        }
        const inv = (window.invoices || []).find(i => i && String(i.id) === String(invId));
        if (!inv || !Array.isArray(inv.items)) return;
        const idx = itemUid ? inv.items.findIndex(x => x && x.uid === itemUid) : Number(itemIndex);
        if (idx < 0 || !inv.items[idx]) return;

        const targetItem = inv.items[idx];
        const curQty = Math.max(1, parseInt(targetItem.cartQty ?? targetItem.qty ?? 1) || 1);
        const tbName = inv.customerName || inv.customer || window.diActiveTableName || '';

        const doVoidAfterAuth = async () => {
            let voidQty = curQty;
            if (curQty > 1) {
                const asked = prompt(`តុ "${tbName}" — "${targetItem.name}" មានចំនួន ${curQty}។ ចង់ដក/លុបប៉ុន្មាន? (វាយ 1 ដល់ ${curQty})`, '1');
                if (asked === null) return;
                const parsedVoid = parseInt(String(asked).trim(), 10);
                if (!Number.isFinite(parsedVoid) || parsedVoid <= 0 || parsedVoid > curQty) {
                    return diToast(`⚠️ សូមវាយចំនួនត្រឹមត្រូវចាប់ពី 1 ដល់ ${curQty}!`, true);
                }
                voidQty = parsedVoid;
            }

            if (voidQty >= curQty) inv.items.splice(idx, 1);
            else { targetItem.cartQty = curQty - voidQty; targetItem.qty = targetItem.cartQty; }

            await diAdjustInventoryStock([Object.assign({}, targetItem, { cartQty: voidQty, qty: voidQty })], +1);

            if (!targetItem._isVipRoomFee) {
                await diDispatchDepartmentTickets('void', tbName, [Object.assign({}, targetItem, { cartQty: voidQty, qty: voidQty })], {
                    noteText: `ដក/លុប ${voidQty}x ចេញពីតុ ${tbName}`
                });
            }

            if (inv.items.length === 0) {
                window.invoices = (window.invoices || []).filter(i => i !== inv);
                await diPersistInvoices(null, inv.id);
            } else {
                diRecalcInvoiceTotal(inv);
                await diPersistInvoices(inv);
            }

            window.skmLogRestaurantAction('❌ VOID ម្ហូបចាស់', targetItem.name, voidQty, `តុ ${tbName}`);
            window.renderDineInCartPanel();
            diToast(`❌ បានលុប ${voidQty}x "${targetItem.name}" និងជូនដំណឹងផ្ទះបាយរួចរាល់!`);
        };

        if (typeof window.promptPasswordThenRun === 'function') {
            window.promptPasswordThenRun(
                '🔐 បញ្ជាក់លេខកូដដើម្បីលុបមុខម្ហូបចាស់',
                `មុខម្ហូប "${targetItem.name}" (×${curQty}) បានបញ្ជូនទៅផ្ទះបាយរួចហើយ។ សូមបញ្ចូលលេខកូដដើម្បីលុប៖`,
                doVoidAfterAuth
            );
        } else {
            const pw = prompt(`🔐 បញ្ចូលលេខកូដ Admin/Manager ឬ Store PIN ដើម្បីលុប "${targetItem.name}"៖`);
            const sys = window.sysSettings || {};
            const privAccs = (Array.isArray(window.userAccounts) ? window.userAccounts : []).filter(a => a && a.password && /^(admin|manager)$/i.test(String(a.role || '')));
            const ok = Boolean(pw && (
                (sys.deleteActionPassword && pw === String(sys.deleteActionPassword)) ||
                (sys.storePin && pw === String(sys.storePin)) ||
                privAccs.some(a => (typeof window.verifyPassword === 'function' && window.verifyPassword(pw, a.password)) || String(a.password) === pw)
            ));
            if (!ok) return diToast('❌ លេខកូដសម្ងាត់មិនត្រឹមត្រូវទេ!', true);
            doVoidAfterAuth();
        }
    };

    // -------------------------------------------------------------------------
    // 5. WEIGHT / OPEN MARKET PRICE MODAL (🦀 ម្ហូបគិតតាមគីឡូ / តម្លៃទីផ្សារ)
    // -------------------------------------------------------------------------
    window.openMarketWeightPriceModal = function() {
        let modal = document.getElementById('skmDiMarketModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmDiMarketModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10044';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:460px; width:95%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px; color:#f59e0b;">🦀 ម្ហូបគិតតាមទម្ងន់ / តម្លៃទីផ្សារ (Market Price)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmDiMarketModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:10px;">
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
                            <button type="button" id="diMkModeWeight" class="btn btn-primary" style="justify-content:center; font-size:12.5px;" onclick="window.setMarketPriceMode('weight')">⚖️ គិតតាមទម្ងន់ (kg / g)</button>
                            <button type="button" id="diMkModeOpen" class="btn btn-outline" style="justify-content:center; font-size:12.5px;" onclick="window.setMarketPriceMode('open')">💲 តម្លៃទីផ្សារសេរី ($)</button>
                        </div>
                        <div>
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ឈ្មោះម្ហូប / គ្រឿងសមុទ្រ *</label>
                            <input id="diMkName" class="form-control" list="diMkInvSuggestions" placeholder="ឧ. ក្តាមសេះអាំង, បង្គាដុត, ត្រីក្រហមចំហុយ..." style="width:100%;">
                            <datalist id="diMkInvSuggestions"></datalist>
                        </div>
                        <div id="diMkWeightRow" style="display:grid; grid-template-columns:1fr 90px 1fr; gap:8px;">
                            <div>
                                <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">ទម្ងន់</label>
                                <input id="diMkWeightVal" type="number" step="0.05" min="0.01" value="1" class="form-control" style="width:100%; font-weight:900; text-align:center;" oninput="window.previewMarketPriceTotal()">
                            </div>
                            <div>
                                <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">ឯកតា</label>
                                <select id="diMkWeightUnit" class="form-control" style="width:100%;" onchange="window.previewMarketPriceTotal()">
                                    <option value="kg">kg</option>
                                    <option value="g">g (ក្រាម)</option>
                                </select>
                            </div>
                            <div>
                                <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">តម្លៃ ($ / 1 kg)</label>
                                <input id="diMkPricePerKg" type="number" step="0.5" min="0" value="15" class="form-control" style="width:100%; font-weight:900; text-align:center;" oninput="window.previewMarketPriceTotal()">
                            </div>
                        </div>
                        <div id="diMkOpenRow" style="display:none; grid-template-columns:1.5fr 1fr; gap:8px;">
                            <div>
                                <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">តម្លៃម្ហូប ($)</label>
                                <input id="diMkOpenPrice" type="number" step="0.5" min="0" value="10" class="form-control" style="width:100%; font-weight:900; text-align:center;" oninput="window.previewMarketPriceTotal()">
                            </div>
                            <div>
                                <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">ចំនួន</label>
                                <input id="diMkOpenQty" type="number" min="1" value="1" class="form-control" style="width:100%; font-weight:900; text-align:center;" oninput="window.previewMarketPriceTotal()">
                            </div>
                        </div>
                        <div>
                            <label style="font-size:11.5px; font-weight:800; display:block; margin-bottom:3px;">📝 ចំណាំចម្អិន (Kitchen Note)</label>
                            <input id="diMkNote" class="form-control" placeholder="ឧ. អាំងអំបិលម្ទេស, ចំហុយក្រូចឆ្មា..." style="width:100%;">
                        </div>
                        <div id="diMkTotalPreview" style="background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.35); border-radius:10px; padding:10px; text-align:center; font-size:18px; font-weight:900; color:var(--success);">$15.00</div>
                        <button type="button" class="btn btn-success" style="width:100%; padding:11px; font-size:14.5px;" onclick="window.addMarketItemToCart()">➕ បន្ថែមចូលកន្ត្រកកម្មង</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }
        const dl = document.getElementById('diMkInvSuggestions');
        if (dl) {
            dl.innerHTML = (window.inventory || []).filter(Boolean).slice(0, 80).map(p => `<option value="${diEsc(p.name)}">`).join('');
        }
        window._diMarketMode = 'weight';
        window.setMarketPriceMode('weight');
        document.getElementById('diMkName').value = '';
        document.getElementById('diMkNote').value = '';
        modal.style.display = 'flex';
        setTimeout(() => document.getElementById('diMkName')?.focus(), 60);
    };

    window.setMarketPriceMode = function(mode) {
        window._diMarketMode = mode;
        const bw = document.getElementById('diMkModeWeight');
        const bo = document.getElementById('diMkModeOpen');
        if (bw) bw.className = mode === 'weight' ? 'btn btn-primary' : 'btn btn-outline';
        if (bo) bo.className = mode === 'open' ? 'btn btn-primary' : 'btn btn-outline';
        document.getElementById('diMkWeightRow').style.display = mode === 'weight' ? 'grid' : 'none';
        document.getElementById('diMkOpenRow').style.display = mode === 'open' ? 'grid' : 'none';
        window.previewMarketPriceTotal();
    };

    window.previewMarketPriceTotal = function() {
        const el = document.getElementById('diMkTotalPreview');
        if (!el) return;
        const rate = window.cartRate || 4000;
        let tot = 0;
        if (window._diMarketMode === 'weight') {
            const w = Math.max(0, parseFloat(document.getElementById('diMkWeightVal')?.value) || 0);
            const u = document.getElementById('diMkWeightUnit')?.value || 'kg';
            const kg = u === 'g' ? (w / 1000) : w;
            const ppk = Math.max(0, parseFloat(document.getElementById('diMkPricePerKg')?.value) || 0);
            tot = Number((kg * ppk).toFixed(2));
        } else {
            const p = Math.max(0, parseFloat(document.getElementById('diMkOpenPrice')?.value) || 0);
            const q = Math.max(1, parseInt(document.getElementById('diMkOpenQty')?.value) || 1);
            tot = Number((p * q).toFixed(2));
        }
        el.innerText = `$${tot.toFixed(2)} (${Math.round(tot * rate).toLocaleString()} ៛)`;
    };

    window.addMarketItemToCart = function() {
        const rawName = (document.getElementById('diMkName')?.value || '').trim();
        if (!rawName) return diToast('⚠️ សូមបញ្ចូលឈ្មោះម្ហូប!', true);
        const note = (document.getElementById('diMkNote')?.value || '').trim();
        const rate = window.cartRate || 4000;

        let displayName = rawName;
        let unitPrice = 0;
        let qty = 1;

        if (window._diMarketMode === 'weight') {
            const w = Math.max(0, parseFloat(document.getElementById('diMkWeightVal')?.value) || 0);
            const u = document.getElementById('diMkWeightUnit')?.value || 'kg';
            const kg = u === 'g' ? (w / 1000) : w;
            const ppk = Math.max(0, parseFloat(document.getElementById('diMkPricePerKg')?.value) || 0);
            unitPrice = Number((kg * ppk).toFixed(2));
            if (unitPrice <= 0) return diToast('⚠️ សូមបញ្ចូលទម្ងន់ និងតម្លៃក្នុង 1 kg!', true);
            displayName = `🦀 ${rawName} (${w}${u} × $${ppk}/kg)`;
        } else {
            unitPrice = Math.max(0, parseFloat(document.getElementById('diMkOpenPrice')?.value) || 0);
            qty = Math.max(1, parseInt(document.getElementById('diMkOpenQty')?.value) || 1);
            if (unitPrice <= 0) return diToast('⚠️ សូមបញ្ចូលតម្លៃម្ហូប ($)!', true);
            displayName = `🦀 ${rawName}`;
        }

        if (!Array.isArray(window.cart)) window.cart = [];
        window.cart.push({
            id: 'MKT_' + Date.now(),
            name: note ? `${displayName} [${note}]` : displayName,
            baseName: displayName,
            price: unitPrice,
            riel: Math.round(unitPrice * rate),
            unit: window._diMarketMode === 'weight' ? 'kg' : 'ចាន',
            category: 'ម្ហូប',
            cartQty: qty,
            qty,
            kitchenNote: note,
            _isMarketPrice: true
        });
        if (typeof window.playBeep === 'function') window.playBeep();
        if (typeof window.renderCart === 'function') window.renderCart();
        document.getElementById('skmDiMarketModal').style.display = 'none';
        diToast(`🦀 បានដាក់ "${displayName}" ($${(unitPrice * qty).toFixed(2)}) ចូលកន្ត្រក!`);
    };

    // -------------------------------------------------------------------------
    // 6. QUICK EXTRAS (🧊 ទឹកកក / កន្សែង / បាយស) & VIP ROOM HOURLY FEE 1-CLICK ADD
    // -------------------------------------------------------------------------
    window.addQuickExtraToActiveTable = async function(extraName, extraPrice, extraCategory) {
        const tbName = window.diActiveTableName || '';
        const rate = window.cartRate || 4000;
        const price = Math.max(0, Number(extraPrice || 0));
        const cat = String(extraCategory || 'គ្រឿងបន្ថែម').trim() || 'គ្រឿងបន្ថែម';
        if (!Array.isArray(window.cart)) window.cart = [];
        const exId = 'EXT_' + extraName.replace(/\s+/g, '_');
        const ex = window.cart.find(c => c && c.id === exId);
        if (ex) {
            ex.cartQty = (parseInt(ex.cartQty) || 1) + 1;
            ex.qty = ex.cartQty;
        } else {
            const firstTok = Array.from(String(extraName || '➕').trim())[0] || '➕';
            const extraSvg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" rx="16" fill="#0ea5e9"/><text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-size="38">${firstTok.replace(/[<>&"]/g, '')}</text></svg>`);
            window.cart.push({
                id: exId,
                name: extraName,
                baseName: extraName,
                price,
                riel: Math.round(price * rate),
                unit: 'ឯកតា',
                category: cat,
                image: extraSvg,
                cartQty: 1,
                qty: 1,
                _isQuickExtra: true
            });
        }
        if (typeof window.playBeep === 'function') window.playBeep();
        if (typeof window.renderCart === 'function') window.renderCart();
        diToast(`➕ បានបន្ថែម "${extraName}" ($${price.toFixed(2)}) ចូលកន្ត្រក${tbName ? ' ' + tbName : ''}!`);
    };

    window.addVipHourlyFeeToOpenBill = async function() {
        const tbName = window.diActiveTableName || '';
        const openInv = diGetPrimaryOpenInvoice(tbName);
        if (!openInv) return;
        const info = diCalcVipTimerInfo(openInv, tbName);
        if (!info || info.feeUsd <= 0) return diToast('⚠️ មិនទាន់បានកំណត់តម្លៃម៉ោង VIP ទេ!', true);

        if (!Array.isArray(openInv.items)) openInv.items = [];
        // Replace existing VIP room fee item so it doesn't double-charge if clicked twice!
        const existingIdx = openInv.items.findIndex(x => x && x._isVipRoomFee);
        const feeItem = {
            uid: 'VIPFEE_' + Date.now(),
            id: 'VIP_ROOM_FEE',
            name: `⏱️ ថ្លៃបន្ទប់ ${tbName} (${info.label} • $${info.rate}/ម៉)`,
            baseName: `⏱️ ថ្លៃបន្ទប់ ${tbName}`,
            price: info.feeUsd,
            riel: Math.round(info.feeUsd * (window.cartRate || 4000)),
            unit: 'ម៉ោង',
            category: 'VIP Room',
            cartQty: 1,
            qty: 1,
            _isVipRoomFee: true,
            _isUnlimitedFood: true,
            _sentToKitchen: true
        };
        if (existingIdx >= 0) openInv.items[existingIdx] = feeItem;
        else openInv.items.push(feeItem);

        diRecalcInvoiceTotal(openInv);
        await diPersistInvoices(openInv);
        window.renderDineInCartPanel();
        diToast(`⏱️ បានគណនាថ្លៃបន្ទប់ ${tbName} ($${info.feeUsd.toFixed(2)}) បញ្ចូលក្នុងវិក្កយបត្រ!`);
    };

    // -------------------------------------------------------------------------
    // 7. SPLIT OPEN BILL & MOVE INDIVIDUAL ITEMS (✂️ បំបែកវិក្កយបត្រ & ផ្ទេរតែ ១–២ មុខ)
    // -------------------------------------------------------------------------
    window.openSplitOrMoveItemModal = function(defaultTab = 'split') {
        const tbName = window.diActiveTableName || '';
        const inv = diGetPrimaryOpenInvoice(tbName);
        if (!inv || !Array.isArray(inv.items) || inv.items.length === 0) {
            return diToast('⚠️ តុនេះមិនទាន់មានមុខទំនិញក្នុងវិក្កយបត្រទេ!', true);
        }

        let modal = document.getElementById('skmDiSplitMoveModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmDiSplitMoveModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10044';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:560px; width:95%;">
                    <div class="modal-header">
                        <h2 id="diSmTitle" style="font-size:17px; color:#38bdf8;">✂️ បំបែកវិក្កយបត្រ / ផ្ទេរតែ ១–២ មុខ</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmDiSplitMoveModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:76vh; overflow-y:auto; display:flex; flex-direction:column; gap:10px;">
                        <input type="hidden" id="diSmInvId">
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
                            <button type="button" id="diSmTabSplit" class="btn btn-primary" style="justify-content:center; font-size:12.5px;" onclick="window.setDiSmTab('split')">✂️ បំបែកគិតលុយ (Split Pay)</button>
                            <button type="button" id="diSmTabMove" class="btn btn-outline" style="justify-content:center; font-size:12.5px;" onclick="window.setDiSmTab('move')">🔀 ផ្ទេរមុខទៅតុផ្សេង (Move Item)</button>
                        </div>
                        <div style="font-size:12px; color:var(--text-muted);">ធីកជ្រើសរើសមុខទំនិញ និងចំនួនដែលចង់បំបែក ឬផ្ទេរ៖</div>
                        <div id="diSmItemsList" style="display:flex; flex-direction:column; gap:6px; max-height:240px; overflow-y:auto;"></div>
                        <div id="diSmSubtotalBox" style="background:rgba(56,189,248,0.1); border:1px solid rgba(56,189,248,0.35); border-radius:10px; padding:9px; text-align:center; font-weight:900; font-size:15px; color:#38bdf8;">សរុបដែលបានជ្រើសរើស: $0.00</div>
                        <div id="diSmMoveTargetWrap" style="display:none;">
                            <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ផ្ទេរទៅតុគោលដៅ (Target Table):</label>
                            <select id="diSmTargetTable" class="form-control" style="width:100%;"></select>
                        </div>
                        <button type="button" id="diSmActionBtn" class="btn btn-success" style="width:100%; padding:11px; font-size:14.5px;" onclick="window.executeDiSplitOrMove()">💰 បំបែកគិតលុយមុខដែលរើស</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        document.getElementById('diSmInvId').value = inv.id;
        document.getElementById('diSmTitle').innerText = `✂️ បំបែកវិក្កយបត្រ / ផ្ទេរមុខ — ${tbName}`;

        const listBox = document.getElementById('diSmItemsList');
        listBox.innerHTML = inv.items.map((it, idx) => {
            const q = Math.max(1, parseInt(it.cartQty ?? it.qty ?? 1) || 1);
            const unitP = (Number(it.price || 0) || 0) + (Number(it.modifierExtra || 0) || 0);
            return `<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:7px 10px; background:var(--bg-dark); border:1px solid var(--border); border-radius:10px; font-size:12.5px;">
                <label style="display:flex; align-items:center; gap:8px; flex:1; cursor:pointer;">
                    <input type="checkbox" class="di-sm-chk" data-idx="${idx}" data-unit="${unitP.toFixed(2)}" onchange="window.recalcDiSmSubtotal()">
                    <span><b>${diEsc(it.name)}</b> <small style="color:var(--text-muted);">($${unitP.toFixed(2)} • មាន ${q})</small></span>
                </label>
                <input type="number" class="form-control di-sm-qty" data-idx="${idx}" min="1" max="${q}" value="${q}" style="width:62px; height:30px; text-align:center; padding:2px; font-weight:800;" oninput="window.recalcDiSmSubtotal()">
            </div>`;
        }).join('');

        const fpTables = window.sysSettings?.floorPlanData?.tables || [];
        const names = [...new Set([...fpTables.map(t => t.name), 'តុលេខ 1', 'តុលេខ 2', 'តុលេខ 3', 'តុលេខ 4', 'តុលេខ 5', 'VIP 1', 'VIP 2'].filter(n => n && n !== tbName))];
        document.getElementById('diSmTargetTable').innerHTML = names.map(n => `<option value="${diEsc(n)}">${diEsc(n)}</option>`).join('');

        window.setDiSmTab(defaultTab);
        window.recalcDiSmSubtotal();
        modal.style.display = 'flex';
    };

    window.setDiSmTab = function(tab) {
        window._diSmMode = tab;
        document.getElementById('diSmTabSplit').className = tab === 'split' ? 'btn btn-primary' : 'btn btn-outline';
        document.getElementById('diSmTabMove').className = tab === 'move' ? 'btn btn-primary' : 'btn btn-outline';
        document.getElementById('diSmMoveTargetWrap').style.display = tab === 'move' ? 'block' : 'none';
        const btn = document.getElementById('diSmActionBtn');
        if (btn) {
            btn.className = tab === 'split' ? 'btn btn-success' : 'btn btn-warning';
            btn.innerText = tab === 'split' ? '💰 បំបែកគិតលុយមុខដែលរើស (Split Pay)' : '🔀 ផ្ទេរមុខដែលរើសទៅតុគោលដៅ';
        }
    };

    window.recalcDiSmSubtotal = function() {
        let tot = 0;
        document.querySelectorAll('.di-sm-chk:checked').forEach(chk => {
            const idx = chk.getAttribute('data-idx');
            const unitP = parseFloat(chk.getAttribute('data-unit')) || 0;
            const qInp = document.querySelector(`.di-sm-qty[data-idx="${idx}"]`);
            const maxQ = parseInt(qInp?.max) || 1;
            const q = Math.min(maxQ, Math.max(1, parseInt(qInp?.value) || 1));
            tot += unitP * q;
        });
        const rate = window.cartRate || 4000;
        const el = document.getElementById('diSmSubtotalBox');
        if (el) el.innerText = `សរុបដែលបានជ្រើសរើស: $${tot.toFixed(2)} (${Math.round(tot * rate).toLocaleString()} ៛)`;
    };

    window.executeDiSplitOrMove = async function() {
        const invId = document.getElementById('diSmInvId')?.value;
        const srcInv = (window.invoices || []).find(i => i && String(i.id) === String(invId));
        if (!srcInv || !Array.isArray(srcInv.items)) return;

        const picks = [];
        document.querySelectorAll('.di-sm-chk:checked').forEach(chk => {
            const idx = parseInt(chk.getAttribute('data-idx'));
            const qInp = document.querySelector(`.di-sm-qty[data-idx="${idx}"]`);
            const item = srcInv.items[idx];
            if (!item) return;
            const curQ = Math.max(1, parseInt(item.cartQty ?? item.qty ?? 1) || 1);
            const moveQ = Math.min(curQ, Math.max(1, parseInt(qInp?.value) || 1));
            picks.push({ idx, item, curQ, moveQ });
        });
        if (picks.length === 0) return diToast('⚠️ សូមធីកជ្រើសរើសមុខទំនិញយ៉ាងតិច ១ មុខ!', true);

        const extracted = [];
        // Remove/reduce in reverse index order to keep indices valid
        picks.sort((a, b) => b.idx - a.idx).forEach(p => {
            const cloned = Object.assign({}, p.item, {
                uid: 'SP_' + Date.now() + '_' + p.idx,
                cartQty: p.moveQ,
                qty: p.moveQ
            });
            extracted.push(cloned);
            if (p.moveQ >= p.curQ) {
                srcInv.items.splice(p.idx, 1);
            } else {
                p.item.cartQty = p.curQ - p.moveQ;
                p.item.qty = p.item.cartQty;
            }
        });

        const srcTbName = srcInv.customerName || srcInv.customer || window.diActiveTableName || '';
        const extractedTotal = Number(extracted.reduce((s, it) => s + diCalcItemLineTotal(it), 0).toFixed(2));

        if (window._diSmMode === 'split') {
            // Create a separate PAID split invoice immediately (NO double stock deduction, NO duplicate kitchen print!)
            const nowTs = Date.now();
            const splitInv = {
                id: diGenOrderId('SPL', nowTs),
                date: new Date(nowTs).toLocaleString('km-KH'),
                timestamp: nowTs,
                paidAt: nowTs,
                customerName: `${srcTbName} (បំបែក)`,
                customer: `${srcTbName} (បំបែក)`,
                seller: window.activeUser?.fullName || window.activeUser?.username || 'POS',
                status: 'paid',
                items: extracted,
                subtotal: extractedTotal,
                totalAmount: extractedTotal,
                total: extractedTotal,
                paidUsd: extractedTotal,
                paidAmount: extractedTotal,
                note: `[${srcTbName}] Split Bill from #${srcInv.id}`
            };
            window.invoices.unshift(splitInv);
            await diPersistInvoices(splitInv);

            if (srcInv.items.length === 0) {
                window.invoices = window.invoices.filter(i => i !== srcInv);
                await diPersistInvoices(null, srcInv.id);
            } else {
                diRecalcInvoiceTotal(srcInv);
                await diPersistInvoices(srcInv);
            }

            document.getElementById('skmDiSplitMoveModal').style.display = 'none';
            window.skmLogRestaurantAction('✂️ បំបែកវិក្កយបត្រ', `${srcTbName} (#${splitInv.id})`, extracted.length || 1, `គិតលុយ $${extractedTotal.toFixed(2)}`);
            diPrintCustomerTableReceipt(splitInv, false, { finalUsd: extractedTotal, receivedUsd: extractedTotal, changeUsd: 0 });
            window.renderDineInCartPanel();
            diToast(`✂️ បានបំបែកគិតលុយ $${extractedTotal.toFixed(2)} រួចរាល់!`);
        } else {
            // Move selected items to another table's open bill
            const dstTbl = document.getElementById('diSmTargetTable')?.value;
            if (!dstTbl) return diToast('⚠️ សូមជ្រើសរើសតុគោលដៅ!', true);
            let dstInv = diGetPrimaryOpenInvoice(dstTbl);
            if (dstInv) {
                if (!Array.isArray(dstInv.items)) dstInv.items = [];
                dstInv.items.push(...extracted);
                diRecalcInvoiceTotal(dstInv);
            } else {
                const nowTs = Date.now();
                dstInv = {
                    id: diGenOrderId('TBL', nowTs),
                    date: new Date(nowTs).toLocaleString('km-KH'),
                    timestamp: nowTs,
                    customerName: dstTbl,
                    customer: dstTbl,
                    seller: window.activeUser?.fullName || window.activeUser?.username || 'POS',
                    status: 'unpaid',
                    isOpenTableBill: true,
                    items: extracted,
                    paidUsd: 0,
                    note: `[${dstTbl}] ផ្ទេរមុខពី ${srcTbName}`
                };
                diRecalcInvoiceTotal(dstInv);
                window.invoices.unshift(dstInv);
            }
            await diPersistInvoices(dstInv);

            if (srcInv.items.length === 0) {
                window.invoices = window.invoices.filter(i => i !== srcInv);
                await diPersistInvoices(null, srcInv.id);
            } else {
                diRecalcInvoiceTotal(srcInv);
                await diPersistInvoices(srcInv);
            }

            await diDispatchDepartmentTickets('move', `${srcTbName} ➔ ${dstTbl}`, extracted, { noteText: `ផ្ទេរ ${extracted.length} មុខពី ${srcTbName} ទៅ ${dstTbl}` });
            window.skmLogRestaurantAction('🔀 ផ្ទេរមុខម្ហូប', `${srcTbName} ➔ ${dstTbl}`, extracted.length || 1, extracted.map(x => `${x.cartQty || 1}x ${x.baseName || x.name}`).join(', '));
            document.getElementById('skmDiSplitMoveModal').style.display = 'none';
            window.renderDineInCartPanel();
            diToast(`🔀 បានផ្ទេរ ${extracted.length} មុខពី "${srcTbName}" ទៅ "${dstTbl}" រួចរាល់!`);
        }
    };

    // -------------------------------------------------------------------------
    // 8. SOLD OUT (86) QUICK MANAGER & RESTAURANT CONFIG MODAL (INDEPENDENT OF TAB 9!)
    // -------------------------------------------------------------------------
    window.openSoldOut86Modal = function() {
        let modal = document.getElementById('skmDiSoldOutModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmDiSoldOutModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10044';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:560px; width:95%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px; color:#ef4444;">🚫 គ្រប់គ្រងម្ហូបអស់ថ្ងៃនេះ (Sold Out / 86)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmDiSoldOutModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:74vh; overflow-y:auto;">
                        <div style="display:flex; gap:8px; margin-bottom:10px; flex-wrap:wrap;">
                            <input id="diSoSearch" class="form-control" style="flex:1; min-width:180px;" placeholder="🔍 ស្វែងរកឈ្មោះម្ហូប..." oninput="window.renderSoldOut86List()">
                            <button type="button" class="btn btn-success" style="font-size:12px;" onclick="window.resetAllSoldOut86()">🔄 បើកលក់វិញទាំងអស់</button>
                        </div>
                        <div id="diSoListBody" style="display:flex; flex-direction:column; gap:6px;"></div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }
        window.renderSoldOut86List();
        modal.style.display = 'flex';
    };

    window.renderSoldOut86List = function() {
        const box = document.getElementById('diSoListBody');
        if (!box) return;
        const q = (document.getElementById('diSoSearch')?.value || '').trim().toLowerCase();
        const cfg = diLoadCfg();
        const soldSet = new Set((cfg.soldOutIds || []).map(String));
        const items = (window.inventory || []).filter(p => p && (!q || String(p.name || '').toLowerCase().includes(q) || String(p.category || '').toLowerCase().includes(q)));

        // Show Sold Out items on top for quick visibility
        items.sort((a, b) => (soldSet.has(String(b.id)) ? 1 : 0) - (soldSet.has(String(a.id)) ? 1 : 0));

        box.innerHTML = items.slice(0, 120).map(p => {
            const isOut = soldSet.has(String(p.id));
            const isUnl = window.isRestaurantUnlimitedItem(p);
            return `<div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; border-radius:10px; background:${isOut ? 'rgba(239,68,68,0.12)' : 'var(--bg-dark)'}; border:1px solid ${isOut ? 'rgba(239,68,68,0.45)' : 'var(--border)'}; font-size:12.5px;">
                <div>
                    <b>${diEsc(p.name)}</b>
                    <div style="font-size:11px; color:var(--text-muted);">${diEsc(p.category || '-')} • ${isUnl ? '🍳 ម្ហូប (មិនកាត់ស្តុក)' : `📦 ស្តុក: ${p.qty}`}</div>
                </div>
                <button type="button" class="btn ${isOut ? 'btn-success' : 'btn-danger'}" style="padding:5px 10px; font-size:11.5px; white-space:nowrap;" onclick="window.toggleSoldOut86Item('${diEscJsAttr(p.id)}')">
                    ${isOut ? '✅ បើកលក់វិញ' : '🚫 អស់ថ្ងៃនេះ'}
                </button>
            </div>`;
        }).join('') || '<div style="text-align:center; padding:20px; color:var(--text-muted);">មិនមានទំនិញទេ។</div>';
    };

    window.toggleSoldOut86Item = function(prodId) {
        const cfg = diLoadCfg();
        if (!Array.isArray(cfg.soldOutIds)) cfg.soldOutIds = [];
        const idStr = String(prodId);
        const idx = cfg.soldOutIds.indexOf(idStr);
        if (idx >= 0) cfg.soldOutIds.splice(idx, 1);
        else cfg.soldOutIds.push(idStr);
        diSaveCfg(cfg);
        window.renderSoldOut86List();
        diDecoratePosProductCards();
        diToast(idx >= 0 ? '✅ បានបើកលក់មុខម្ហូបនេះវិញ!' : '🚫 បានដាក់ «អស់ថ្ងៃនេះ»!');
    };

    window.resetAllSoldOut86 = function() {
        const cfg = diLoadCfg();
        cfg.soldOutIds = [];
        diSaveCfg(cfg);
        window.renderSoldOut86List();
        diDecoratePosProductCards();
        diToast('🔄 បានបើកលក់មុខម្ហូបទាំងអស់វិញសម្រាប់ថ្ងៃថ្មី!');
    };

    window.openRestaurantConfigModal = function() {
        if (!diIsMgrOrAdmin()) return diToast('⛔ មានតែ Admin ឬ Manager ប៉ុណ្ណោះអាចកំណត់ម៉ូដអាហារដ្ឋានបាន!', true);
        let modal = document.getElementById('skmDiRestCfgModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmDiRestCfgModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10046';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:620px; width:96%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px; color:#10b981;">⚙️ ការកំណត់ម៉ូដអាហារដ្ឋាន (ដាច់ដោយឡែកពី Tab 9)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmDiRestCfgModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="max-height:76vh; overflow-y:auto; display:flex; flex-direction:column; gap:11px; font-size:12.5px;">
                        <div style="background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.35); border-radius:10px; padding:10px;">
                            <label style="font-weight:900; display:block; margin-bottom:4px;">🍳 របៀបគ្រប់គ្រងស្តុកអាហារដ្ឋាន (Hybrid Stock Mode):</label>
                            <select id="diCfgStockMode" class="form-control" style="width:100%;">
                                <option value="all_except_drinks">🍽️ ម្ហូបទាំងអស់មិនកាត់ស្តុក — កាត់ស្តុកតែភេសជ្ជៈ/ទំនិញកំប៉ុង (ណែនាំសម្រាប់អាហារដ្ឋាន)</option>
                                <option value="by_category">📂 មិនកាត់ស្តុកតែប្រភេទ (Category) ដែលកំណត់ខាងក្រោម</option>
                                <option value="tracked_all">📦 កាត់ស្តុកគ្រប់មុខទំនិញទាំងអស់ (ម៉ូដធម្មតា)</option>
                            </select>
                        </div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:3px;">🍺 ពាក្យគន្លឹះប្រភេទភេសជ្ជៈ/ទំនិញដែលត្រូវកាត់ស្តុក (ខណ្ឌដោយ ","):</label>
                            <input id="diCfgTrackedDrinks" class="form-control" style="width:100%;">
                        </div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:3px;">🍳 ពាក្យគន្លឹះប្រភេទម្ហូបមិនកាត់ស្តុក (សម្រាប់ម៉ូដទី ២):</label>
                            <input id="diCfgUnlCats" class="form-control" style="width:100%;">
                        </div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:3px;">📝 ប៊ូតុងចំណាំរហ័សសម្រាប់ចុងភៅ (Quick Kitchen Tags — ខណ្ឌដោយ ","):</label>
                            <input id="diCfgTags" class="form-control" style="width:100%;">
                        </div>
                        <div style="border:1px solid var(--border); border-radius:10px; padding:10px; background:rgba(56,189,248,0.06);">
                            <div style="font-weight:900; color:#38bdf8; margin-bottom:6px;">🎛️ បិទ/បើកប៊ូតុង Emoji តូចៗលើប្រអប់តុ (ដកធីកបើហាងមិនប្រើ)៖</div>
                            <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(160px,1fr)); gap:6px; font-size:12px;">
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowPax"> 👥 +ភ្ញៀវ (Pax)</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowRush"> 🔔 រំលឹកផ្ទះបាយ</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowExtras"> 🧊 +ថែម (ទឹកកក/បាយ)</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowMarket"> 🦀 គីឡូ/តម្លៃទីផ្សារ</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowSplit"> ✂️ បំបែក/ផ្ទេរមុខ</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowLog"> 📜 ប្រវត្តិសំបុត្រ</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowComp"> 🆓 ហ្វ្រី $0 (Comp)</label>
                                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" id="diCfgShowTags"> 📝 ចំណាំចុងភៅ ១ ចុច</label>
                            </div>
                        </div>

                        <div style="border:1px solid var(--border); border-radius:10px; padding:10px; background:rgba(16,185,129,0.05);">
                            <div style="font-weight:900; color:#10b981; margin-bottom:6px;">🧊 កែ ឬថែមបញ្ជី «+ថែម ១ ចុច» (ឈ្មោះ + តម្លៃ + ផ្នែក/ប្រភេទ)៖</div>
                            <div id="diCfgExtrasTable" style="display:flex; flex-direction:column; gap:5px; margin-bottom:8px;"></div>
                            <div style="display:grid; grid-template-columns:1.5fr 0.7fr 1.1fr auto; gap:5px; align-items:center;">
                                <input id="diNewExtraName" class="form-control" placeholder="ឧ. 🥡 ប្រអប់ខ្ចប់ ឬ 🥚 ពងទា" style="height:34px; font-size:12px;">
                                <input id="diNewExtraPrice" type="number" step="0.05" min="0" value="0.50" class="form-control" placeholder="$" style="height:34px; font-size:12px; text-align:center;">
                                <input id="diNewExtraCat" class="form-control" list="diExtraCatSuggest" value="ម្ហូប" placeholder="ប្រភេទ/ផ្នែក" style="height:34px; font-size:12px;">
                                <datalist id="diExtraCatSuggest"><option value="ម្ហូប"><option value="ភេសជ្ជៈ"><option value="នំ"><option value="គ្រឿងបន្ថែម"></datalist>
                                <button type="button" class="btn btn-primary" style="height:34px; padding:0 10px; font-size:12px;" onclick="window.addDiExtraDraftRow()">➕ ថែម</button>
                            </div>
                            <input type="hidden" id="diCfgExtras">
                        </div>

                        <div style="border:1px dashed rgba(139,92,246,0.5); border-radius:10px; padding:10px; background:rgba(139,92,246,0.08);">
                            <div style="font-weight:900; color:#a855f7; margin-bottom:5px;">📺 ស្ថានីយ៍ Browser តាមផ្នែក (station.html — មិនបាច់តំឡើង App!)</div>
                            <div style="font-size:11.5px; color:var(--text-muted); margin-bottom:7px;">បើកលើទូរស័ព្ទ/Tablet/PC នៅតាមផ្នែកនីមួយៗ (មានសំឡេងកណ្តឹង + ព្រីនអូតូតាម USB ឬ Bluetooth 58/80mm)៖</div>
                            <div id="diCfgStationLinks" style="display:flex; flex-wrap:wrap; gap:6px;"></div>
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px;">
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:3px;">⏱️ ថ្លៃបន្ទប់ VIP ($/ម៉ោង):</label>
                                <input id="diCfgVipRate" type="number" step="0.5" min="0" class="form-control" style="width:100%;">
                            </div>
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:3px;">ការគិតម៉ោង VIP:</label>
                                <select id="diCfgVipRound" class="form-control" style="width:100%;">
                                    <option value="15min">បង្គត់រៀងរាល់ 15 នាទី</option>
                                    <option value="hour_up">បង្គត់ឡើងពេញ ១ ម៉ោង</option>
                                    <option value="exact">គិតតាមនាទីជាក់ស្តែង</option>
                                </select>
                            </div>
                            <div>
                                <label style="font-weight:800; display:block; margin-bottom:3px;">💼 ថ្លៃសេវាកម្ម (Service %):</label>
                                <input id="diCfgServicePct" type="number" step="1" min="0" max="50" class="form-control" style="width:100%;">
                            </div>
                        </div>
                        <div>
                            <label style="font-weight:800; display:block; margin-bottom:3px;">🚪 ពាក្យគន្លឹះឈ្មោះតុ/ជាន់ VIP ដែលគិតម៉ោង:</label>
                            <input id="diCfgVipKw" class="form-control" style="width:100%;">
                        </div>
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
                            <input type="checkbox" id="diCfgDrinkRetPw">
                            <span>🔐 ទាមទារលេខកូដសម្ងាត់ពេលចុច «🍺 សងភេសជ្ជៈមិនទាន់គាស់»</span>
                        </label>
                        <div id="diCfgAdminPinRow" style="display:none; justify-content:space-between; align-items:center; gap:8px; padding:9px 10px; border-radius:10px; background:rgba(245,158,11,0.1); border:1px dashed rgba(245,158,11,0.45);">
                            <div><b>🔑 លេខកូដសម្ងាត់លុប / បោះបង់ (Admin Only)</b><div style="font-size:11px; color:var(--text-muted);">បុគ្គលិកមិនអាចកែបានទេ — ត្រូវវាយកូដនេះទើបលុប ឬបោះបង់ចេញ</div></div>
                            <button type="button" class="btn btn-warning" style="padding:6px 11px; font-size:12px; white-space:nowrap;" onclick="if(typeof window.openDeleteCodeSettingsModal==='function') window.openDeleteCodeSettingsModal()">🔑 កែលេខកូដ</button>
                        </div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
                            <button type="button" class="btn btn-success" style="flex:2; padding:10px;" onclick="window.saveRestaurantConfigForm()">💾 រក្សាទុកការកំណត់</button>
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="window.exportRestaurantConfigJson()">📥 Backup JSON</button>
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="window.importRestaurantConfigJson()">📤 Restore</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        const cfg = diLoadCfg();
        document.getElementById('diCfgStockMode').value = cfg.stockMode || 'all_except_drinks';
        document.getElementById('diCfgTrackedDrinks').value = cfg.trackedDrinkCategories || '';
        document.getElementById('diCfgUnlCats').value = cfg.unlimitedCategories || '';
        document.getElementById('diCfgTags').value = cfg.quickKitchenTags || '';
        document.getElementById('diCfgExtras').value = cfg.quickExtrasList || '';
        document.getElementById('diCfgShowPax').checked = cfg.showBtnPax !== false;
        document.getElementById('diCfgShowRush').checked = cfg.showBtnRush !== false;
        document.getElementById('diCfgShowExtras').checked = cfg.showBtnExtras !== false;
        document.getElementById('diCfgShowMarket').checked = cfg.showBtnMarket !== false;
        document.getElementById('diCfgShowSplit').checked = cfg.showBtnSplit !== false;
        document.getElementById('diCfgShowLog').checked = cfg.showBtnLog !== false;
        document.getElementById('diCfgShowComp').checked = cfg.showBtnComp !== false;
        document.getElementById('diCfgShowTags').checked = cfg.showQuickTags !== false;
        window._diDraftExtrasArr = diParseExtrasList(cfg.quickExtrasList);
        window.renderDiExtrasConfigTable();
        window.renderDiStationLaunchLinks();
        document.getElementById('diCfgVipRate').value = cfg.vipHourlyRate ?? 5;
        document.getElementById('diCfgVipRound').value = cfg.vipRounding || '15min';
        document.getElementById('diCfgServicePct').value = cfg.defaultServiceChargePct ?? 0;
        document.getElementById('diCfgVipKw').value = cfg.vipKeywords || 'VIP, KTV, បន្ទប់';
        document.getElementById('diCfgDrinkRetPw').checked = Boolean(cfg.requirePwForDrinkReturn);
        const pinRow = document.getElementById('diCfgAdminPinRow');
        if (pinRow) pinRow.style.display = (String(window.currentRole || window.activeUser?.role || '').toLowerCase() === 'admin' && typeof window.openDeleteCodeSettingsModal === 'function') ? 'flex' : 'none';
        modal.style.display = 'flex';
    };

    window.renderDiExtrasConfigTable = function() {
        const box = document.getElementById('diCfgExtrasTable');
        if (!box) return;
        const arr = Array.isArray(window._diDraftExtrasArr) ? window._diDraftExtrasArr : [];
        const hiddenInp = document.getElementById('diCfgExtras');
        if (hiddenInp) hiddenInp.value = diSerializeExtrasList(arr);
        if (!arr.length) {
            box.innerHTML = '<div style="font-size:11.5px; color:var(--text-muted); padding:4px;">មិនទាន់មានមុខបន្ថែមទេ — វាយខាងក្រោមរួចចុច ➕ ថែម</div>';
            return;
        }
        box.innerHTML = arr.map((ex, i) => `
            <div style="display:grid; grid-template-columns:1.5fr 0.7fr 1.1fr auto; gap:5px; align-items:center;">
                <input class="form-control" value="${diEsc(ex.name)}" style="height:30px; font-size:12px;" onchange="window._diDraftExtrasArr[${i}].name=this.value.trim(); document.getElementById('diCfgExtras').value=window._diSerializeExtras();">
                <input type="number" step="0.05" min="0" class="form-control" value="${Number(ex.price || 0).toFixed(2)}" style="height:30px; font-size:12px; text-align:center;" onchange="window._diDraftExtrasArr[${i}].price=Math.max(0,parseFloat(this.value)||0); document.getElementById('diCfgExtras').value=window._diSerializeExtras();">
                <input class="form-control" list="diExtraCatSuggest" value="${diEsc(ex.category || 'គ្រឿងបន្ថែម')}" style="height:30px; font-size:12px;" onchange="window._diDraftExtrasArr[${i}].category=this.value.trim()||'គ្រឿងបន្ថែម'; document.getElementById('diCfgExtras').value=window._diSerializeExtras();">
                <button type="button" class="btn btn-danger" style="height:30px; padding:0 8px; font-size:11px;" onclick="window.removeDiExtraDraftRow(${i})">🗑️</button>
            </div>`).join('');
    };
    window._diSerializeExtras = () => diSerializeExtrasList(window._diDraftExtrasArr || []);

    window.addDiExtraDraftRow = function() {
        const nm = (document.getElementById('diNewExtraName')?.value || '').trim();
        const pr = Math.max(0, parseFloat(document.getElementById('diNewExtraPrice')?.value) || 0);
        const ct = (document.getElementById('diNewExtraCat')?.value || 'គ្រឿងបន្ថែម').trim() || 'គ្រឿងបន្ថែម';
        if (!nm) return diToast('⚠️ សូមវាយឈ្មោះរបស់បន្ថែម!', true);
        if (!Array.isArray(window._diDraftExtrasArr)) window._diDraftExtrasArr = [];
        window._diDraftExtrasArr.push({ name: nm, price: pr, category: ct });
        document.getElementById('diNewExtraName').value = '';
        window.renderDiExtrasConfigTable();
    };

    window.removeDiExtraDraftRow = function(idx) {
        if (!Array.isArray(window._diDraftExtrasArr)) return;
        window._diDraftExtrasArr.splice(idx, 1);
        window.renderDiExtrasConfigTable();
    };

    window.renderDiStationLaunchLinks = function() {
        const box = document.getElementById('diCfgStationLinks');
        if (!box) return;
        const br = diGetBranch();
        const depts = Array.isArray(window.sysSettings?.deptPrinters) ? window.sysSettings.deptPrinters.filter(p => p && p.name) : [];
        const links = [
            { id: 'all', label: '📺 គ្រប់ផ្នែក (All)' },
            ...depts.map(d => ({ id: d.id, label: '🖨️ ' + d.name }))
        ];
        if (depts.length === 0) {
            links.push(
                { id: 'kitchen', label: '👨‍🍳 ចុងភៅ (Kitchen)' },
                { id: 'drinks', label: '🧋 ផ្នែកទឹក (Bar/Drinks)' },
                { id: 'bakery', label: '🥐 ផ្នែកនំ (Bakery)' }
            );
        }
        box.innerHTML = links.map(l => {
            const url = `station.html?branch=${encodeURIComponent(br)}&dept=${encodeURIComponent(l.id)}`;
            return `<button type="button" class="btn btn-outline" style="padding:5px 9px; font-size:11.5px; border-color:#8b5cf6; color:#a855f7;" onclick="window.open('${diEscJsAttr(url)}','_blank')">${diEsc(l.label)}</button>`;
        }).join('');
    };

    window.saveRestaurantConfigForm = function() {
        const cur = diLoadCfg();
        const extrasStr = Array.isArray(window._diDraftExtrasArr) ? diSerializeExtrasList(window._diDraftExtrasArr) : (document.getElementById('diCfgExtras')?.value || '').trim();
        const next = Object.assign({}, cur, {
            stockMode: document.getElementById('diCfgStockMode').value,
            trackedDrinkCategories: document.getElementById('diCfgTrackedDrinks').value.trim(),
            unlimitedCategories: document.getElementById('diCfgUnlCats').value.trim(),
            quickKitchenTags: document.getElementById('diCfgTags').value.trim(),
            quickExtrasList: extrasStr,
            vipHourlyRate: Math.max(0, parseFloat(document.getElementById('diCfgVipRate').value) || 0),
            vipRounding: document.getElementById('diCfgVipRound').value,
            defaultServiceChargePct: Math.max(0, Math.min(50, parseFloat(document.getElementById('diCfgServicePct').value) || 0)),
            vipKeywords: document.getElementById('diCfgVipKw').value.trim(),
            requirePwForDrinkReturn: Boolean(document.getElementById('diCfgDrinkRetPw').checked),
            showBtnPax: Boolean(document.getElementById('diCfgShowPax')?.checked),
            showBtnRush: Boolean(document.getElementById('diCfgShowRush')?.checked),
            showBtnExtras: Boolean(document.getElementById('diCfgShowExtras')?.checked),
            showBtnMarket: Boolean(document.getElementById('diCfgShowMarket')?.checked),
            showBtnSplit: Boolean(document.getElementById('diCfgShowSplit')?.checked),
            showBtnLog: Boolean(document.getElementById('diCfgShowLog')?.checked),
            showBtnComp: Boolean(document.getElementById('diCfgShowComp')?.checked),
            showQuickTags: Boolean(document.getElementById('diCfgShowTags')?.checked)
        });
        diSaveCfg(next);
        document.getElementById('skmDiRestCfgModal').style.display = 'none';
        window.renderDineInCartPanel();
        diDecoratePosProductCards();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        diToast('✅ រក្សាទុកការកំណត់អាហារដ្ឋានជោគជ័យ (0 Bytes Supabase Egress)!');
    };

    window.exportRestaurantConfigJson = function() {
        const blob = new Blob([JSON.stringify(diLoadCfg(), null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `SKM_Restaurant_Config_${diGetBranch()}.json`;
        a.click();
    };

    window.importRestaurantConfigJson = function() {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.json';
        inp.onchange = (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const rd = new FileReader();
            rd.onload = () => {
                try {
                    const parsed = JSON.parse(rd.result);
                    diSaveCfg(Object.assign({}, DEFAULT_RESTAURANT_CFG, parsed));
                    window.openRestaurantConfigModal();
                    diToast('✅ បាន Restore ការកំណត់អាហារដ្ឋានជោគជ័យ!');
                } catch (err) { diToast('❌ ឯកសារ JSON មិនត្រឹមត្រូវ!', true); }
            };
            rd.readAsText(f);
        };
        inp.click();
    };

    // -------------------------------------------------------------------------
    // 9. PRE-BILL & FINAL TABLE SETTLEMENT (WITH SERVICE CHARGE % + VIP FEE + KHQR)
    // -------------------------------------------------------------------------
    window.printOpenTablePreBill = function(tbNameOverride) {
        const tbName = tbNameOverride || window.diActiveTableName || '';
        const inv = diGetPrimaryOpenInvoice(tbName);
        if (!inv || !Array.isArray(inv.items) || inv.items.length === 0) {
            return diToast('⚠️ តុនេះមិនទាន់មានមុខទំនិញក្នុងវិក្កយបត្រទេ!', true);
        }
        const cfg = diLoadCfg();
        const svcPct = Math.max(0, Number(cfg.defaultServiceChargePct || 0));
        const sub = (inv.items || []).reduce((s, it) => s + diCalcItemLineTotal(it), 0);
        const svcUsd = Number((sub * svcPct / 100).toFixed(2));
        diPrintCustomerTableReceipt(inv, true, { svcPct, svcUsd, finalUsd: Number((sub + svcUsd).toFixed(2)) });
    };

    function diPrintCustomerTableReceipt(inv, isPreBill = false, payMeta = {}) {
        const br = diGetBranch();
        const sys = window.sysSettings || {};
        const shop = localStorage.getItem(`ks2_${br}_shop_name`) || window.shopName || 'SKM STORE';
        const phone = localStorage.getItem(`ks2_${br}_shop_phone`) || window.shopPhone || '';
        const addr = localStorage.getItem(`ks2_${br}_shop_address`) || window.shopAddress || '';
        const logo = localStorage.getItem(`ks2_${br}_shop_logo`) || sys.shopLogo || '';
        const rate = window.cartRate || parseFloat(document.getElementById('globalExchangeRate')?.value) || 4000;
        const paperMm = parseFloat(sys.customReceiptConfig?.paperMm) || 80;

        const subtotal = (inv.items || []).reduce((s, it) => s + diCalcItemLineTotal(it), 0);
        const discUsd = Number(payMeta.discUsd ?? inv.discountUsd ?? 0) || 0;
        const svcPct = Number(payMeta.svcPct ?? inv.serviceChargePct ?? 0) || 0;
        const svcUsd = Number(payMeta.svcUsd ?? inv.serviceChargeUsd ?? 0) || 0;
        const finalUsd = Math.max(0, Number(payMeta.finalUsd ?? inv.totalAmount ?? (subtotal - discUsd + svcUsd)) || 0);
        const finalKhr = Math.round(finalUsd * rate);

        let qrSrc = '';
        if (sys.bakongId && typeof window.getBakongQrImageUrl === 'function') {
            qrSrc = window.getBakongQrImageUrl(sys.bakongId, sys.bakongName || shop, finalUsd, 'USD');
        } else {
            qrSrc = sys.menuQR || localStorage.getItem(`ks2_${br}_shop_qr`) || window.shopQR || '';
        }

        const rowsHtml = (inv.items || []).map(it => {
            const q = it.cartQty || it.qty || 1;
            const lt = diCalcItemLineTotal(it);
            const mTag = (it.isTakeaway || it.orderMode === 'takeaway') ? ' <b>[🛍️ ខ្ចប់]</b>' : (it.orderMode === 'delivery' ? ' <b>[🛵 ដឹក]</b>' : '');
            return `<tr>
                <td style="padding:4px 0;">${diEsc(it.name)}${mTag}</td>
                <td style="text-align:center;padding:4px 4px;">${q}</td>
                <td style="text-align:right;padding:4px 0;font-weight:700;">$${lt.toFixed(2)}</td>
            </tr>`;
        }).join('');

        const titleTxt = isPreBill ? '🧾 វិក្កយបត្របណ្តោះអាសន្ន (PRE-BILL)' : '🧾 វិក្កយបត្រទូទាត់រួច (RECEIPT)';
        const footerTxt = sys.receiptFooter || 'សូមអរគុណ! សូមអញ្ជើញមកម្តងទៀត។';

        const htmlBody = `<div style="font-family:'Battambang','Kantumruy Pro',sans-serif;color:#000;font-size:12px;">
            <div style="text-align:center;margin-bottom:8px;">
                ${logo ? `<img src="${logo}" style="width:72px;height:72px;object-fit:${(sys.logoShape === 'circle') ? 'cover' : 'contain'};border-radius:${(sys.logoShape === 'circle') ? '50%' : '8px'};margin-bottom:4px;">` : ''}
                <div style="font-size:16px;font-weight:900;">${diEsc(shop)}</div>
                ${phone ? `<div style="font-size:11px;">📞 ${diEsc(phone)}</div>` : ''}
                ${addr ? `<div style="font-size:10.5px;">${diEsc(addr)}</div>` : ''}
                <div style="font-weight:900;margin-top:6px;padding:3px 0;border-top:1px dashed #000;border-bottom:1px dashed #000;">${titleTxt}</div>
            </div>
            <div style="font-size:11.5px;margin-bottom:6px;">
                <div><b>តុ៖</b> ${diEsc(inv.customerName || '-')} | <b>លេខ៖</b> #${diEsc(inv.id)}</div>
                ${inv.note ? `<div><b>ប្រភេទ៖</b> ${diEsc(inv.note)}</div>` : ''}
                <div><b>ថ្ងៃម៉ោង៖</b> ${new Date().toLocaleString('km-KH')}</div>
            </div>
            <table style="width:100%;border-collapse:collapse;border-top:1px dashed #000;border-bottom:1px dashed #000;font-size:12px;">
                <thead><tr><th style="text-align:left;padding:4px 0;">ទំនិញ</th><th style="text-align:center;padding:4px;">ចំនួន</th><th style="text-align:right;padding:4px 0;">សរុប</th></tr></thead>
                <tbody>${rowsHtml}</tbody>
            </table>
            <div style="margin-top:8px;font-size:12.5px;">
                ${(discUsd > 0 || svcUsd > 0) ? `<div style="display:flex;justify-content:space-between;"><span>សរុបដើម:</span><span>$${subtotal.toFixed(2)}</span></div>` : ''}
                ${discUsd > 0 ? `<div style="display:flex;justify-content:space-between;"><span>បញ្ចុះតម្លៃ:</span><span>-$${discUsd.toFixed(2)}</span></div>` : ''}
                ${svcUsd > 0 ? `<div style="display:flex;justify-content:space-between;"><span>ថ្លៃសេវាកម្ម (${svcPct}%):</span><span>+$${svcUsd.toFixed(2)}</span></div>` : ''}
                <div style="display:flex;justify-content:space-between;font-size:15px;font-weight:900;margin-top:4px;">
                    <span>សរុបត្រូវបង់:</span><span>$${finalUsd.toFixed(2)}</span>
                </div>
                <div style="display:flex;justify-content:space-between;font-size:12px;color:#333;">
                    <span>គិតជារៀល (${rate} ៛/$):</span><b>${finalKhr.toLocaleString()} ៛</b>
                </div>
                ${!isPreBill && payMeta.receivedUsd != null ? `
                <div style="display:flex;justify-content:space-between;margin-top:4px;border-top:1px dashed #000;padding-top:4px;"><span>ប្រាក់ទទួល:</span><span>$${Number(payMeta.receivedUsd).toFixed(2)}</span></div>
                <div style="display:flex;justify-content:space-between;"><span>ប្រាក់អាប់:</span><b>$${Number(payMeta.changeUsd || 0).toFixed(2)} (${Math.round(Number(payMeta.changeUsd || 0) * rate).toLocaleString()} ៛)</b></div>` : ''}
            </div>
            ${qrSrc && isPreBill ? `<div style="text-align:center;margin-top:10px;"><div style="font-size:11px;font-weight:700;margin-bottom:3px;">📱 ស្កេន KHQR ដើម្បីទូទាត់</div><img src="${qrSrc}" style="width:140px;height:140px;object-fit:contain;"></div>` : ''}
            <div style="text-align:center;margin-top:10px;font-size:11px;border-top:1px dashed #000;padding-top:6px;">${diEsc(footerTxt)}</div>
        </div>`;

        if (window.SKMDesktopBridge && typeof window.SKMDesktopBridge.printSilentHtml === 'function' && sys.silentPrintMode === 'desktop_silent') {
            window.SKMDesktopBridge.printSilentHtml({
                html: htmlBody,
                deviceName: String(sys.cashierWinPrinter || '').trim(),
                paperMm,
                title: titleTxt
            }).catch(() => {});
            return;
        }

        // Popup-Free Hidden Iframe Print Engine (waits for QR/Fonts & works silently with Chrome --kiosk-printing)
        diPrintViaHiddenIframe(htmlBody, paperMm, titleTxt, { isPaid: !isPreBill });
    }

    window.openDineInTableSettlementModal = async function(tbNameOverride) {
        const tbName = tbNameOverride || window.diActiveTableName || '';
        if (!tbName) return diToast('⚠️ សូមជ្រើសរើសតុជាមុនសិន!', true);

        if (Array.isArray(window.cart) && window.cart.length > 0) {
            if (confirm(`កន្ត្រកនៅមានមុខទំនិញថ្មី ${window.cart.length} មុខដែលមិនទាន់បញ្ជូនទៅផ្ទះបាយ។\nចុច OK ដើម្បីបូកបញ្ចូល & បញ្ជូនទៅផ្ទះបាយសិន រួចបន្តគិតលុយ?`)) {
                await window.sendNewItemsToKitchenForActiveTable();
            }
        }

        const inv = diGetPrimaryOpenInvoice(tbName);
        if (!inv || !Array.isArray(inv.items) || inv.items.length === 0) {
            return diToast('⚠️ តុនេះមិនទាន់មានមុខទំនិញសម្រាប់គិតលុយទេ!', true);
        }

        // Offer to auto-include VIP room fee if VIP table hasn't added it yet
        const vipInfo = diCalcVipTimerInfo(inv, tbName);
        if (vipInfo && !inv.items.some(x => x && x._isVipRoomFee)) {
            if (confirm(`⏱️ បន្ទប់ ${tbName} បានប្រើអស់ ${vipInfo.label} (ថ្លៃបន្ទប់ $${vipInfo.feeUsd.toFixed(2)})។\nចុច OK ដើម្បីបូកថ្លៃបន្ទប់ចូលវិក្កយបត្រឥឡូវនេះ?`)) {
                await window.addVipHourlyFeeToOpenBill();
            }
        }

        let modal = document.getElementById('skmDineInSettleModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmDineInSettleModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10042';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:480px; width:95%;">
                    <div class="modal-header">
                        <h2 id="diSettleTitle" style="font-size:18px; color:var(--success);">💰 គិតលុយបិទតុ (Table Checkout)</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmDineInSettleModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" style="display:flex; flex-direction:column; gap:10px;">
                        <input type="hidden" id="diSettleInvId">
                        <div id="diSettleSummary" style="background:rgba(16,185,129,0.08); border:1px solid rgba(16,185,129,0.35); border-radius:12px; padding:12px; text-align:center;"></div>
                        <div style="display:grid; grid-template-columns:1.2fr 0.8fr; gap:8px;">
                            <div style="display:flex; gap:5px; align-items:center;">
                                <label style="font-size:11.5px; font-weight:800; white-space:nowrap;">🏷️ បញ្ចុះ:</label>
                                <input type="number" id="diSettleDiscVal" class="form-control" min="0" step="0.01" value="0" style="flex:1; text-align:center; font-weight:800;" oninput="window.recalcDineInSettle()">
                                <select id="diSettleDiscType" class="form-control" style="width:58px; font-weight:800;" onchange="window.recalcDineInSettle()">
                                    <option value="%">%</option>
                                    <option value="$">$</option>
                                </select>
                            </div>
                            <div style="display:flex; gap:5px; align-items:center;">
                                <label style="font-size:11.5px; font-weight:800; white-space:nowrap;">💼 សេវា%:</label>
                                <input type="number" id="diSettleSvcPct" class="form-control" min="0" max="50" step="1" value="0" style="flex:1; text-align:center; font-weight:800;" oninput="window.recalcDineInSettle()">
                            </div>
                        </div>
                        <div id="diSettleQrWrap" style="text-align:center; display:none;">
                            <img id="diSettleQrImg" src="" style="width:136px; height:136px; object-fit:contain; background:#fff; padding:4px; border-radius:10px; border:2px solid var(--success);">
                        </div>
                        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                            <div>
                                <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ប្រាក់ទទួល ($):</label>
                                <input type="number" id="diSettleRecUsd" class="form-control" step="0.01" placeholder="0.00" style="width:100%; font-size:18px; font-weight:900; text-align:center;" oninput="window.recalcDineInSettle()" onkeydown="if(event.key==='Enter') window.confirmDineInTablePayment()">
                            </div>
                            <div>
                                <label style="font-size:12px; font-weight:800; display:block; margin-bottom:4px;">ប្រាក់ទទួល (៛):</label>
                                <input type="number" id="diSettleRecKhr" class="form-control" step="100" placeholder="0" style="width:100%; font-size:18px; font-weight:900; text-align:center;" oninput="window.recalcDineInSettle()" onkeydown="if(event.key==='Enter') window.confirmDineInTablePayment()">
                            </div>
                        </div>
                        <div id="diSettleChangeBox" style="background:rgba(245,158,11,0.12); border:1px solid rgba(245,158,11,0.35); border-radius:10px; padding:9px; text-align:center; font-weight:900; font-size:15px; color:#f59e0b;">ប្រាក់អាប់: $0.00 | 0 ៛</div>
                        <div style="display:flex; gap:8px;">
                            <button type="button" class="btn btn-outline" style="flex:1;" onclick="window.printOpenTablePreBill()">🧾 Pre-Bill</button>
                            <button type="button" class="btn btn-success" style="flex:2; padding:11px; font-size:15px;" onclick="window.confirmDineInTablePayment()">✅ បញ្ជាក់គិតលុយ & បិទតុ</button>
                        </div>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }

        const cfg = diLoadCfg();
        document.getElementById('diSettleInvId').value = inv.id;
        document.getElementById('diSettleTitle').innerText = `💰 គិតលុយបិទតុ — ${tbName}`;
        document.getElementById('diSettleDiscVal').value = '0';
        document.getElementById('diSettleSvcPct').value = String(cfg.defaultServiceChargePct || 0);
        document.getElementById('diSettleRecUsd').value = '';
        document.getElementById('diSettleRecKhr').value = '';
        window.recalcDineInSettle();
        modal.style.display = 'flex';
        setTimeout(() => document.getElementById('diSettleRecUsd')?.focus(), 70);
    };

    window.recalcDineInSettle = function() {
        const invId = document.getElementById('diSettleInvId')?.value;
        const inv = (window.invoices || []).find(i => i && String(i.id) === String(invId));
        if (!inv) return;
        const rate = window.cartRate || parseFloat(document.getElementById('globalExchangeRate')?.value) || 4000;
        const subtotal = (inv.items || []).reduce((s, it) => s + diCalcItemLineTotal(it), 0);
        const dv = Math.max(0, parseFloat(document.getElementById('diSettleDiscVal')?.value) || 0);
        const dt = document.getElementById('diSettleDiscType')?.value || '%';
        const discUsd = dt === '$' ? Math.min(subtotal, dv) : Number((subtotal * Math.min(100, dv) / 100).toFixed(2));
        const afterDisc = Math.max(0, subtotal - discUsd);
        const svcPct = Math.max(0, Math.min(50, parseFloat(document.getElementById('diSettleSvcPct')?.value) || 0));
        const svcUsd = Number((afterDisc * svcPct / 100).toFixed(2));
        const finalUsd = Math.max(0, Number((afterDisc + svcUsd).toFixed(2)));
        const finalKhr = Math.round(finalUsd * rate);

        const sumEl = document.getElementById('diSettleSummary');
        if (sumEl) {
            sumEl.innerHTML = `<div style="font-size:12px; color:var(--text-muted);">សរុបមុខទំនិញ ${(inv.items || []).length} មុខ (#${diEsc(inv.id)})${svcUsd > 0 ? ` • សេវា +$${svcUsd.toFixed(2)}` : ''}</div>
                <div style="font-size:28px; font-weight:900; color:var(--success); margin:2px 0;">$${finalUsd.toFixed(2)}</div>
                <div style="font-size:13px; color:var(--text-muted); font-weight:700;">${finalKhr.toLocaleString()} ៛</div>`;
        }

        const br = diGetBranch();
        const sys = window.sysSettings || {};
        const qrWrap = document.getElementById('diSettleQrWrap');
        const qrImg = document.getElementById('diSettleQrImg');
        let qrSrc = '';
        if (sys.bakongId && typeof window.getBakongQrImageUrl === 'function') {
            qrSrc = window.getBakongQrImageUrl(sys.bakongId, sys.bakongName || window.shopName || 'SKM', finalUsd, 'USD');
        } else {
            qrSrc = sys.menuQR || localStorage.getItem(`ks2_${br}_shop_qr`) || window.shopQR || '';
        }
        if (qrWrap && qrImg) {
            if (qrSrc) { qrImg.src = qrSrc; qrWrap.style.display = 'block'; }
            else qrWrap.style.display = 'none';
        }

        const recU = parseFloat(document.getElementById('diSettleRecUsd')?.value) || 0;
        const recK = parseFloat(document.getElementById('diSettleRecKhr')?.value) || 0;
        const totalRecUsd = recU + (recK / rate);
        const changeEl = document.getElementById('diSettleChangeBox');
        if (changeEl) {
            if (recU === 0 && recK === 0) {
                changeEl.style.color = '#f59e0b';
                changeEl.innerText = 'ប្រាក់អាប់: $0.00 | 0 ៛ (ទុកទទេ = បង់គ្រប់/KHQR)';
            } else if (totalRecUsd + 0.005 < finalUsd) {
                const shortUsd = finalUsd - totalRecUsd;
                changeEl.style.color = '#ef4444';
                changeEl.innerText = `⚠️ នៅខ្វះប្រាក់: $${shortUsd.toFixed(2)} (${Math.round(shortUsd * rate).toLocaleString()} ៛)`;
            } else {
                const chgUsd = Math.max(0, totalRecUsd - finalUsd);
                changeEl.style.color = '#10b981';
                changeEl.innerText = `✅ ប្រាក់អាប់: $${chgUsd.toFixed(2)} | ${Math.round(chgUsd * rate).toLocaleString()} ៛`;
            }
        }
    };

    window.confirmDineInTablePayment = async function() {
        const invId = document.getElementById('diSettleInvId')?.value;
        const inv = (window.invoices || []).find(i => i && String(i.id) === String(invId));
        if (!inv) return;

        const rate = window.cartRate || parseFloat(document.getElementById('globalExchangeRate')?.value) || 4000;
        const subtotal = (inv.items || []).reduce((s, it) => s + diCalcItemLineTotal(it), 0);
        const dv = Math.max(0, parseFloat(document.getElementById('diSettleDiscVal')?.value) || 0);
        const dt = document.getElementById('diSettleDiscType')?.value || '%';
        const discUsd = dt === '$' ? Math.min(subtotal, dv) : Number((subtotal * Math.min(100, dv) / 100).toFixed(2));
        const afterDisc = Math.max(0, subtotal - discUsd);
        const svcPct = Math.max(0, Math.min(50, parseFloat(document.getElementById('diSettleSvcPct')?.value) || 0));
        const svcUsd = Number((afterDisc * svcPct / 100).toFixed(2));
        const finalUsd = Math.max(0, Number((afterDisc + svcUsd).toFixed(2)));

        const recUVal = document.getElementById('diSettleRecUsd')?.value;
        const recKVal = document.getElementById('diSettleRecKhr')?.value;
        const hasCashInput = (recUVal !== '' && recUVal != null) || (recKVal !== '' && recKVal != null);
        const totalRecUsd = hasCashInput ? ((parseFloat(recUVal) || 0) + ((parseFloat(recKVal) || 0) / rate)) : finalUsd;

        if (hasCashInput && totalRecUsd + 0.005 < finalUsd) {
            return diToast(`⚠️ ប្រាក់ទទួលមិនទាន់គ្រប់ទេ! ត្រូវបង់ $${finalUsd.toFixed(2)}`, true);
        }

        const changeUsd = Math.max(0, Number((totalRecUsd - finalUsd).toFixed(2)));
        const tbName = inv.customerName || inv.customer || window.diActiveTableName || '';

        inv.status = 'paid';
        inv.note = diBuildTableInvoiceNote(inv, tbName);
        inv.discountUsd = discUsd;
        inv.serviceChargePct = svcPct;
        inv.serviceChargeUsd = svcUsd;
        inv.totalAmount = finalUsd;
        inv.total = finalUsd;
        inv.paidUsd = finalUsd;
        inv.paidAmount = finalUsd;
        inv.paidAt = Date.now();
        inv.date = new Date().toLocaleString('km-KH');

        await diPersistInvoices(inv);
        document.getElementById('skmDineInSettleModal').style.display = 'none';

        window.skmLogRestaurantAction('💰 គិតលុយបិទតុ', tbName || inv.id, (inv.items || []).length || 1, `សរុប $${finalUsd.toFixed(2)}`);
        if (hasCashInput) diKickCashDrawer();
        diPrintCustomerTableReceipt(inv, false, { discUsd, svcPct, svcUsd, finalUsd, receivedUsd: totalRecUsd, changeUsd });

        diClearSavedDraftForTable(tbName);
        delete window._diPendingPaxByTable[tbName];
        window.diActiveTableName = '';
        const cName = document.getElementById('posCustomerName');
        if (cName) { cName.value = ''; cName.style.borderLeft = ''; }
        const tSel = document.getElementById('posTableSelect');
        if (tSel) tSel.value = '';
        window.renderDineInCartPanel();
        diToast(`✅ គិតលុយបិទតុ "${tbName}" ($${finalUsd.toFixed(2)}) រួចរាល់! តុទំនេរវិញហើយ។`);
    };

    // -------------------------------------------------------------------------
    // KITCHEN TICKET LOG MODAL
    // -------------------------------------------------------------------------
    window.openKitchenTicketLogModal = function() {
        let modal = document.getElementById('skmKitchenLogModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmKitchenLogModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '10043';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            modal.innerHTML = `
                <div class="modal" style="max-width:560px; width:95%;">
                    <div class="modal-header">
                        <h2 style="font-size:17px;">📜 ប្រវត្តិសំបុត្រផ្ទះបាយ/ផ្នែក & សងភេសជ្ជៈ</h2>
                        <button class="btn-outline" style="border:none; font-size:20px; padding:0;" onclick="document.getElementById('skmKitchenLogModal').style.display='none'">✕</button>
                    </div>
                    <div class="modal-body" id="skmKitchenLogBody" style="max-height:72vh; overflow-y:auto; display:flex; flex-direction:column; gap:8px;"></div>
                </div>`;
            document.body.appendChild(modal);
        }
        const logs = diLoadTicketLog();
        const body = document.getElementById('skmKitchenLogBody');
        body.innerHTML = logs.length ? logs.map(l => {
            const borderCol = l.type === 'void' ? '#ef4444' : (l.type === 'move' ? '#f59e0b' : (l.type === 'return' ? '#38bdf8' : '#10b981'));
            return `<div style="background:var(--bg-dark); border:1px solid var(--border); border-left:4px solid ${borderCol}; border-radius:10px; padding:10px; font-size:12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                    <b>${diEsc(l.title)} — ${diEsc(l.table)}</b>
                    <span style="font-size:11px; color:var(--text-muted);">${diEsc(l.dept)} • ${diEsc(l.time)}</span>
                </div>
                <div style="color:var(--text-muted); line-height:1.5;">
                    ${(l.items || []).map(x => `• <b>${(l.type === 'void' || l.type === 'return') ? '-' : ''}${x.qty}x</b> ${diEsc(x.name)}`).join('<br>')}
                </div>
                ${l.note ? `<div style="font-size:11px; color:#fbbf24; margin-top:3px;">📝 ${diEsc(l.note)}</div>` : ''}
            </div>`;
        }).join('') : '<div style="text-align:center; padding:24px; color:var(--text-muted);">មិនទាន់មានសំបុត្រផ្ញើទៅផ្ទះបាយនៅឡើយទេ។</div>';
        modal.style.display = 'flex';
    };

    // -------------------------------------------------------------------------
    // UI RENDERER: ACTIVE TABLE PANEL INSIDE POS CART + POS RESTAURANT QUICK STRIP
    // -------------------------------------------------------------------------
    window.clearActiveDineInTable = function() {
        if (window.diActiveTableName) {
            diSaveDraftForTable(window.diActiveTableName);
        }
        window.diActiveTableName = '';
        window.diActiveRoundTags = [];
        window.diTablePanelCollapsed = false;
        window._diUserPinnedPanel = false;
        window.diDraftRoundNote = '';
        window.cart = [];
        const cName = document.getElementById('posCustomerName');
        if (cName) { cName.value = ''; cName.style.borderLeft = ''; }
        const tSel = document.getElementById('posTableSelect');
        if (tSel) tSel.value = '';
        if (typeof window.renderCart === 'function') window.renderCart();
        window.renderDineInCartPanel();
    };

    window.toggleDiExtrasStrip = function() {
        window.diShowExtrasStrip = !window.diShowExtrasStrip;
        window.renderDineInCartPanel();
    };

    window.renderDineInCartPanel = function() {
        diEnsureThemeStyles();
        const existingNoteInp = document.getElementById('diRoundCustomNoteInp');
        if (existingNoteInp) window.diDraftRoundNote = existingNoteInp.value;
        const cartItemsEl = document.getElementById('cartItems');
        const checkoutBtns = document.querySelector('.pos-checkout-btns');
        const toggleCartBtn = document.getElementById('toggleCartBtn');
        if (!cartItemsEl) return;

        const cfg = diLoadCfg();

        // Also mount compact Restaurant Quick Tools on POS toolbar when Open Bill mode is ON
        const advBar = document.getElementById('skmPosAdvancedBar');
        if (advBar && window.isDineInOpenBillEnabled()) {
            let restBtns = document.getElementById('skmDiPosToolbarExtras');
            if (!restBtns) {
                restBtns = document.createElement('span');
                restBtns.id = 'skmDiPosToolbarExtras';
                restBtns.style.cssText = 'display:inline-flex; gap:6px; flex-wrap:wrap;';
                advBar.appendChild(restBtns);
            }
            const soCnt = (cfg.soldOutIds || []).length;
            restBtns.innerHTML = `
                ${cfg.showBtnMarket !== false ? `<button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#f59e0b; color:#f59e0b;" onclick="window.openMarketWeightPriceModal()">🦀 គីឡូ/តម្លៃទីផ្សារ</button>` : ''}
                <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#ef4444; color:#ef4444;" onclick="window.openSoldOut86Modal()">🚫 អស់ថ្ងៃនេះ${soCnt > 0 ? ` (${soCnt})` : ''}</button>
                <button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#8b5cf6; color:#8b5cf6;" onclick="window.open('station.html?branch='+encodeURIComponent('${diEscJsAttr(diGetBranch())}')+'&dept=all','_blank')" title="បើកអេក្រង់តាមផ្នែក (ចុងភៅ/ទឹក/នំ)">📺 ស្ថានីយ៍ផ្នែក</button>
                ${diIsMgrOrAdmin() ? `<button type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:#64748b; color:var(--text-main);" onclick="window.openRestaurantConfigModal()">⚙️ អាហារដ្ឋាន</button>` : ''}`;
        } else {
            const restBtns = document.getElementById('skmDiPosToolbarExtras');
            if (restBtns) restBtns.remove();
        }

        let panel = document.getElementById('skmDineInTablePanel');
        if (!panel) {
            panel = document.createElement('div');
            panel.id = 'skmDineInTablePanel';
            panel.style.display = 'none';
            cartItemsEl.before(panel);
        }

        // Mount actionBar RIGHT ABOVE #toggleCartBtn so បញ្ជូន / Pre-Bill / បិទតុ are ALWAYS visible!
        let actionBar = document.getElementById('skmDineInSendBar');
        const anchorForBar = toggleCartBtn || checkoutBtns;
        if (!actionBar && anchorForBar) {
            actionBar = document.createElement('div');
            actionBar.id = 'skmDineInSendBar';
            anchorForBar.before(actionBar);
        } else if (actionBar && toggleCartBtn && actionBar.nextElementSibling !== toggleCartBtn) {
            toggleCartBtn.before(actionBar);
        }

        const cartSummaryBody = document.getElementById('cartSummaryBody');
        if (!window.isDineInOpenBillEnabled() || !window.diActiveTableName) {
            panel.style.display = 'none';
            if (actionBar) actionBar.style.display = 'none';
            if (checkoutBtns) checkoutBtns.style.display = '';
            if (toggleCartBtn) toggleCartBtn.style.display = '';
            if (cartSummaryBody) cartSummaryBody.style.display = cartSummaryBody.classList.contains('collapsed') ? 'none' : '';
            return;
        }
        // Keep red toggle bar & #cartSummaryBody 100% intact (only hide retail checkout buttons while on open table)
        if (checkoutBtns) checkoutBtns.style.display = 'none';
        if (toggleCartBtn) toggleCartBtn.style.display = '';
        if (cartSummaryBody) cartSummaryBody.style.display = cartSummaryBody.classList.contains('collapsed') ? 'none' : '';

        const tbName = window.diActiveTableName;
        const openInv = diGetPrimaryOpenInvoice(tbName);
        const sentItems = (openInv && Array.isArray(openInv.items)) ? openInv.items : [];
        const sentTotal = openInv ? diRecalcInvoiceTotal(openInv) : 0;
        const draftCount = Array.isArray(window.cart) ? window.cart.length : 0;
        const draftUsd = Number(window.cartFinalUsd || 0);
        const vipInfo = diCalcVipTimerInfo(openInv, tbName);

        // Update red bottom summary pill with accurate arrow & table total
        const mobileInfo = document.getElementById('mobileCartTotalInfo');
        if (mobileInfo) {
            const combined = sentTotal + draftUsd;
            const sumCollapsed = cartSummaryBody ? cartSummaryBody.classList.contains('collapsed') : true;
            const arrow = sumCollapsed ? '▲' : '▼';
            mobileInfo.innerText = `${arrow} ${tbName} • សរុប $${combined.toFixed(2)} (ថ្មី ${draftCount} មុខ) ${arrow}`;
        }

        const sentRowsHtml = sentItems.length > 0 ? sentItems.map((it, idx) => {
            const q = it.cartQty || it.qty || 1;
            const lt = diCalcItemLineTotal(it);
            const rTag = it._sentRound ? `<span style="font-size:10px; opacity:0.65;">(លើក ${it._sentRound})</span>` : '';
            const isDrinkTracked = !window.isRestaurantUnlimitedItem(it) && !it._isVipRoomFee;
            return `<div class="di-sent-item">
                <div style="flex:1; min-width:0;">
                    <span class="di-sent-name">${q}× ${diEsc(it.name)}</span> ${(it.isTakeaway || it.orderMode === 'takeaway') ? '<span style="font-size:9.5px; background:rgba(249,115,22,0.22); color:#ea580c; padding:1px 5px; border-radius:999px; font-weight:900;">🛍️ ខ្ចប់</span>' : (it.orderMode === 'delivery' ? '<span style="font-size:9.5px; background:rgba(168,85,247,0.22); color:#9333ea; padding:1px 5px; border-radius:999px; font-weight:900;">🛵 ដឹក</span>' : '')} ${rTag}
                    ${it.kitchenNote ? `<div style="font-size:10px; color:#0284c7; font-weight:700;">📝 ${diEsc(it.kitchenNote)}</div>` : ''}
                </div>
                <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;">
                    <b class="di-sent-price">$${lt.toFixed(2)}</b>
                    ${isDrinkTracked ? `<button type="button" title="សងភេសជ្ជៈមិនទាន់គាស់ (បូកស្តុកវិញ មិនព្រីន VOID)" onclick="window.returnUnopenedTableItem('${diEscJsAttr(openInv.id)}','${diEscJsAttr(it.uid || '')}',${idx})" style="background:rgba(56,189,248,0.18); color:#0284c7; border:1px solid rgba(56,189,248,0.45); border-radius:6px; padding:1px 5px; font-size:10px; font-weight:800; cursor:pointer;">🍺 សង</button>` : ''}
                    <button type="button" title="លុបមុខចាស់ (ត្រូវមានលេខកូដ + ផ្ញើ VOID ទៅផ្ទះបាយ)" onclick="window.voidSentTableItem('${diEscJsAttr(openInv.id)}','${diEscJsAttr(it.uid || '')}',${idx})" style="background:rgba(239,68,68,0.16); color:#dc2626; border:1px solid rgba(239,68,68,0.45); border-radius:6px; padding:1px 5px; font-size:10px; font-weight:800; cursor:pointer;">✕</button>
                </div>
            </div>`;
        }).join('') : `<div style="font-size:11.5px; color:var(--text-muted); padding:4px 0;">🟢 តុទំនេរ — រើសមុខម្ហូបខាងឆ្វេង រួចចុច «👨‍🍳 បញ្ជូនផ្ទះបាយ»</div>`;

        const quickTags = String(cfg.quickKitchenTags || '').split(',').map(s => s.trim()).filter(Boolean);
        const tagsHtml = quickTags.map(tg => {
            const active = window.diActiveRoundTags.includes(tg);
            return `<button type="button" class="di-tag-btn${active ? ' active' : ''}" onclick="window.toggleDiKitchenTag('${diEscJsAttr(tg)}')">${diEsc(tg)}</button>`;
        }).join('');

        const extrasList = diParseExtrasList(cfg.quickExtrasList);
        const extrasHtml = extrasList.map(ex =>
            `<button type="button" class="di-extra-btn" onclick="window.addQuickExtraToActiveTable('${diEscJsAttr(ex.name)}', ${ex.price}, '${diEscJsAttr(ex.category || 'គ្រឿងបន្ថែម')}')">${diEsc(ex.name)} $${ex.price.toFixed(2)}</button>`
        ).join('') + (diIsMgrOrAdmin() ? `<button type="button" title="កែ ឬថែមបញ្ជីនេះ" onclick="window.openRestaurantConfigModal()" style="padding:3px 7px; border-radius:8px; font-size:10.5px; font-weight:800; cursor:pointer; border:1px dashed var(--primary); background:transparent; color:var(--primary);">✏️ កែ</button>` : '');

        const leftTools = [
            cfg.showBtnPax !== false ? `<button type="button" onclick="window.setActiveTableGuestCount()" title="កំណត់ចំនួនភ្ញៀវតាមតុ" style="font-size:10px; padding:2px 6px; border-radius:999px; font-weight:800; background:rgba(56,189,248,0.18); color:#0284c7; border:1px solid rgba(56,189,248,0.45); cursor:pointer;">${((openInv && openInv.guestCount) || window._diPendingPaxByTable[tbName]) ? `👥 ${(openInv && openInv.guestCount) || window._diPendingPaxByTable[tbName]}នាក់` : '👥 +ភ្ញៀវ'}</button>` : '',
            (openInv && cfg.showBtnRush !== false) ? `<button type="button" onclick="window.sendRushKitchenAlert()" title="ចុចរំលឹកផ្ទះបាយឱ្យជួយធ្វើមុន (Rush Order)" style="font-size:10px; padding:2px 6px; border-radius:999px; font-weight:800; background:rgba(239,68,68,0.16); color:#dc2626; border:1px solid rgba(239,68,68,0.45); cursor:pointer;">🔔 រំលឹក</button>` : '',
            vipInfo ? `<button type="button" onclick="window.addVipHourlyFeeToOpenBill()" title="ចុចដើម្បីគិតថ្លៃបន្ទប់ VIP ចូលវិក្កយបត្រ" style="font-size:10px; padding:2px 7px; border-radius:999px; font-weight:800; background:rgba(168,85,247,0.2); color:#7e22ce; border:1px solid rgba(168,85,247,0.45); cursor:pointer;">⏱️ ${vipInfo.label} (+$${vipInfo.feeUsd.toFixed(2)})</button>` : ''
        ].filter(Boolean).join('');

        const rightTools = [
            cfg.showBtnExtras !== false ? `<button type="button" title="ទឹកកក / កន្សែង / គ្រឿងបន្ថែម ១ ចុច" onclick="window.toggleDiExtrasStrip()" style="background:rgba(56,189,248,0.18); color:#0284c7; border:1px solid rgba(56,189,248,0.45); border-radius:6px; padding:2px 6px; font-size:10.5px; font-weight:800; cursor:pointer;">🧊 +ថែម</button>` : '',
            cfg.showBtnMarket !== false ? `<button type="button" title="គិតតាមទម្ងន់ / តម្លៃទីផ្សារ" onclick="window.openMarketWeightPriceModal()" style="background:rgba(245,158,11,0.18); color:#d97706; border:1px solid rgba(245,158,11,0.45); border-radius:6px; padding:2px 6px; font-size:10.5px; cursor:pointer;">🦀</button>` : '',
            (openInv && cfg.showBtnSplit !== false) ? `<button type="button" title="បំបែកវិក្កយបត្រ / ផ្ទេរ ១-២ មុខ" onclick="window.openSplitOrMoveItemModal('split')" style="background:rgba(168,85,247,0.18); color:#7e22ce; border:1px solid rgba(168,85,247,0.45); border-radius:6px; padding:2px 6px; font-size:10.5px; cursor:pointer;">✂️</button>` : '',
            cfg.showBtnLog !== false ? `<button type="button" title="ប្រវត្តិសំបុត្រផ្ទះបាយ" onclick="window.openKitchenTicketLogModal()" style="background:rgba(56,189,248,0.15); color:#0284c7; border:1px solid rgba(56,189,248,0.3); border-radius:6px; padding:2px 5px; font-size:10.5px; cursor:pointer;">📜</button>` : ''
        ].filter(Boolean).join('');

        const hasToolsRow = Boolean(leftTools || rightTools);
        const isCollapsed = Boolean(window.diTablePanelCollapsed);
        const toggleLabel = isCollapsed ? '▼ មើលពេញ' : '▲ លាក់';

        panel.innerHTML = `
            <div class="di-head${openInv ? ' has-open' : ''}${isCollapsed ? ' collapsed' : ''}" onclick="window.toggleDiTablePanelCollapse()">
                <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; min-width:0;">
                    <b class="di-title">🪑 ${diEsc(tbName)}</b>
                    <span style="font-size:10.5px; padding:1px 7px; border-radius:999px; font-weight:800; background:${openInv ? 'rgba(245,158,11,0.28);color:#d97706;' : 'rgba(16,185,129,0.24);color:#059669;'}">${openInv ? `🔒 $${sentTotal.toFixed(2)} (${sentItems.length}មុខ)` : '🟢 ទំនេរ'}</span>
                    ${draftCount > 0 ? `<span style="font-size:10px; padding:1px 6px; border-radius:999px; font-weight:900; background:rgba(2,132,199,0.2); color:#0284c7;">🆕 +${draftCount}</span>` : ''}
                </div>
                <div style="display:flex; align-items:center; gap:4px; flex-shrink:0;" onclick="event.stopPropagation()">
                    <button type="button" class="di-toggle-btn" onclick="window.toggleDiTablePanelCollapse()">${toggleLabel}</button>
                    <button type="button" title="ប្តូរតុ" onclick="if(typeof window.openFloorPlanModal==='function') window.openFloorPlanModal()" style="background:rgba(16,185,129,0.2); color:#059669; border:none; border-radius:6px; padding:2px 6px; font-size:10.5px; cursor:pointer;">🗺️</button>
                    <button type="button" title="ចាកចេញពីតុនេះ" onclick="window.clearActiveDineInTable()" style="background:rgba(148,163,184,0.22); color:var(--text-main); border:none; border-radius:6px; padding:2px 6px; font-size:10.5px; cursor:pointer;">✕</button>
                </div>
            </div>
            ${isCollapsed ? '' : `
            <div class="di-body-scroll">
                ${hasToolsRow ? `<div class="di-tools-row"><div style="display:flex; gap:4px; flex-wrap:wrap;">${leftTools}</div><div style="display:flex; gap:3px;">${rightTools}</div></div>` : ''}
                ${(cfg.showBtnExtras !== false && window.diShowExtrasStrip && extrasHtml) ? `<div class="di-extras-row">${extrasHtml}</div>` : ''}
                <div class="di-sent-box">
                    ${openInv ? `<div style="font-size:10.5px; font-weight:800; color:#d97706; margin-bottom:3px;">🔒 មុខចាស់បានបញ្ជូនទៅផ្ទះបាយរួច (${sentItems.length} មុខ)៖</div>` : ''}
                    ${sentRowsHtml}
                </div>
                <div class="di-note-box">
                    ${cfg.showQuickTags !== false ? `<div style="font-size:11px; font-weight:800; color:#0284c7; margin-bottom:4px;">🆕 ចំណាំចុងភៅ ១ ចុច (មុខថ្មី៖ ${draftCount} មុខ)៖</div><div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:5px;">${tagsHtml}</div>` : ''}
                    <div style="display:flex; gap:5px; align-items:center;">
                        <input id="diRoundCustomNoteInp" class="form-control" value="${diEsc(window.diDraftRoundNote || '')}" oninput="window.diDraftRoundNote=this.value" placeholder="📝 ចំណាំបន្ថែមជូនចុងភៅ (បើមាន)..." style="flex:1; height:28px; font-size:11.5px; padding:2px 8px;">
                        ${cfg.showBtnComp !== false ? `<button type="button" onclick="window.compLastDraftCartItem()" title="ដាក់មុខចុងក្រោយក្នុងកន្ត្រកជាថែមហ្វ្រី ($0)" style="height:28px; padding:0 8px; border-radius:7px; font-size:10.5px; font-weight:800; background:rgba(16,185,129,0.16); color:#059669; border:1px solid rgba(16,185,129,0.45); cursor:pointer; white-space:nowrap;">🆓 ហ្វ្រី $0</button>` : ''}
                    </div>
                </div>
            </div>
            `}`;
        panel.style.display = 'flex';

        if (actionBar) {
            actionBar.innerHTML = `
                <button type="button" class="btn btn-primary" style="flex:1.35; padding:8px 6px; font-size:12px; font-weight:900; justify-content:center;" onclick="window.sendNewItemsToKitchenForActiveTable()">
                    👨‍🍳 ${openInv ? 'បញ្ជូនមុខថ្មី' : 'បញ្ជូនផ្ទះបាយ'}${draftCount > 0 ? ` (${draftCount})` : ''}
                </button>
                ${openInv ? `<button type="button" class="btn btn-outline" style="padding:8px 7px; font-size:11.5px; border-color:#0284c7; color:#0284c7;" onclick="window.printOpenTablePreBill()" title="ព្រីនវិក្កយបត្រឱ្យភ្ញៀវពិនិត្យ">🧾 Pre-Bill</button>
                <button type="button" class="btn btn-success" style="flex:1.15; padding:8px 6px; font-size:12px; font-weight:900; justify-content:center;" onclick="window.openDineInTableSettlementModal()">💰 បិទតុ ($${sentTotal.toFixed(2)})</button>` : ''}`;
            actionBar.style.display = 'flex';
        }
    };

    // -------------------------------------------------------------------------
    // DECORATE POS CARDS (Sold Out 86 Overlay + Unlimited Food Indicator)
    // AND HIDE UNLIMITED FOOD FROM LOW STOCK TABLE
    // -------------------------------------------------------------------------
    function diDecoratePosProductCards() {
        const grid = document.getElementById('posProductGridContainer');
        if (!grid) return;
        const enabled = window.isDineInOpenBillEnabled();
        const cfg = diLoadCfg();
        const soldSet = new Set((cfg.soldOutIds || []).map(String));
        const invArr = Array.isArray(window.inventory) ? window.inventory : [];

        grid.querySelectorAll('.skm-di-so-badge').forEach(b => b.remove());
        if (!enabled) {
            grid.querySelectorAll('[onclick*="addToCart"], .product-card, .pos-card, tr').forEach(c => { if (c.style.opacity === '0.52') c.style.opacity = ''; });
            return;
        }

        // Match cards by data-id or product name text
        const cards = grid.querySelectorAll('[onclick*="addToCart"], .product-card, .pos-card, tr');
        cards.forEach(card => {
            const oc = card.getAttribute('onclick') || card.querySelector('[onclick*="addToCart"]')?.getAttribute('onclick') || '';
            const m = oc.match(/addToCart\(\s*['"]?([^'",)\s]+)['"]?\s*\)/);
            const pid = card.getAttribute('data-id') || (m ? m[1] : '');
            let prod = pid ? invArr.find(p => p && String(p.id) === String(pid)) : null;
            if (!prod) {
                const titleEl = card.querySelector('.product-name, .item-name, .card-title, .title, h3, h4, b, strong');
                const titleTxt = titleEl ? titleEl.textContent.trim().toLowerCase() : '';
                if (titleTxt) {
                    prod = invArr.find(p => p && p.name && String(p.name).trim().toLowerCase() === titleTxt);
                } else {
                    const lines = String(card.innerText || card.textContent || '').split(/\r?\n/).map(s => s.trim().toLowerCase()).filter(Boolean);
                    prod = invArr.find(p => p && p.name && lines.includes(String(p.name).trim().toLowerCase()));
                }
            }
            if (!prod) return;

            if (soldSet.has(String(prod.id))) {
                card.style.opacity = '0.52';
                card.style.position = card.style.position || 'relative';
                const b = document.createElement('span');
                b.className = 'skm-di-so-badge';
                b.style.cssText = 'position:absolute;top:6px;right:6px;z-index:5;background:#dc2626;color:#fff;font-size:10.5px;font-weight:900;padding:2px 7px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,0.4);pointer-events:none;';
                b.textContent = '🚫 អស់ថ្ងៃនេះ';
                card.appendChild(b);
            } else {
                card.style.opacity = '';
                if (window.isRestaurantUnlimitedItem(prod)) {
                    card.style.position = card.style.position || 'relative';
                    const b = document.createElement('span');
                    b.className = 'skm-di-so-badge';
                    b.style.cssText = 'position:absolute;top:6px;right:6px;z-index:4;background:rgba(16,185,129,0.88);color:#fff;font-size:10px;font-weight:800;padding:1px 6px;border-radius:999px;pointer-events:none;';
                    b.textContent = '🍳 ∞';
                    card.appendChild(b);
                }
            }
        });
    }

    function diFilterUnlimitedFromLowStockTable() {
        const tb = document.getElementById('lowStockTable');
        if (!tb) return;
        if (!window.isDineInOpenBillEnabled()) {
            tb.querySelectorAll('tr').forEach(tr => { if (tr.style.display === 'none') tr.style.display = ''; });
            return;
        }
        const invArr = Array.isArray(window.inventory) ? window.inventory : [];
        tb.querySelectorAll('tr').forEach(tr => {
            const firstCell = tr.querySelector('td');
            if (!firstCell) return;
            const nm = (firstCell.textContent || '').trim().toLowerCase();
            const prod = invArr.find(p => p && String(p.name || '').trim().toLowerCase() === nm);
            if (prod && window.isRestaurantUnlimitedItem(prod)) {
                tr.style.display = 'none';
            }
        });
    }

    // -------------------------------------------------------------------------
    // HOOK INTO FLOOR PLAN, ADD TO CART (SOLD OUT + UNLIMITED 0-QTY BYPASS), MOVE TABLE, RENDERERS
    // -------------------------------------------------------------------------
    function attachDineInHooks() {
        // 1. Hook addToCart: Block Sold-Out items + Allow Unlimited Food even when qty == 0!
        if (typeof window.addToCart === 'function' && !window.addToCart.__skmDiHooked) {
            const _origAdd = window.addToCart;
            window.addToCart = function(prodId) {
                if (window.isDineInOpenBillEnabled()) {
                    if (window.isItemSoldOutToday(prodId)) {
                        const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
                        return diToast(`🚫 មុខម្ហូប "${p?.name || prodId}" អស់ហើយសម្រាប់ថ្ងៃនេះ!`, true);
                    }
                    const p = (window.inventory || []).find(x => x && String(x.id) === String(prodId));
                    if (p && window.isRestaurantUnlimitedItem(p) && (parseInt(p.qty) || 0) <= 0) {
                        // Bypass retail out-of-stock block cleanly for unlimited restaurant food
                        if (!Array.isArray(window.cart)) window.cart = [];
                        const ex = window.cart.find(c => c && String(c.id) === String(p.id));
                        if (ex) { ex.cartQty = (parseInt(ex.cartQty) || 1) + 1; ex.qty = ex.cartQty; }
                        else {
                            window.cart.push(Object.assign({}, p, { cartQty: 1, qty: 1, baseName: p.name, _isUnlimitedFood: true }));
                        }
                        if (window.diActiveTableName && !window._diUserPinnedPanel) window.diTablePanelCollapsed = true;
                        if (typeof window.playBeep === 'function') window.playBeep();
                        if (typeof window.renderCart === 'function') window.renderCart();
                        return;
                    }
                }
                if (window.isDineInOpenBillEnabled() && window.diActiveTableName && !window._diUserPinnedPanel) {
                    window.diTablePanelCollapsed = true;
                }
                return _origAdd.apply(this, arguments);
            };
            window.addToCart.__skmDiHooked = true;
        }

        // 2. Override selectFloorPlanTable
        if (typeof window.selectFloorPlanTable === 'function' && !window.selectFloorPlanTable.__skmDiHooked) {
            const _origSelect = window.selectFloorPlanTable;
            window.selectFloorPlanTable = function(tbName) {
                // Never select/close modal while Floor Plan is in Edit Mode!
                if (window.__skmFpEditMode === true || document.getElementById('skmFpAddForm')?.style.display === 'flex') return;
                if (!window.isDineInOpenBillEnabled()) return _origSelect.apply(this, arguments);
                const prevTbl = String(window.diActiveTableName || '').trim();
                const nextTbl = String(tbName || '').trim();
                if (prevTbl && prevTbl !== nextTbl) {
                    diSaveDraftForTable(prevTbl);
                }
                window.diActiveTableName = nextTbl;
                if (prevTbl !== nextTbl) {
                    diRestoreDraftForTable(nextTbl);
                }
                window._diUserPinnedPanel = false;
                window.diTablePanelCollapsed = Array.isArray(window.cart) && window.cart.length > 0;
                if (window.innerWidth > 768) {
                    const sbEl = document.getElementById('cartSummaryBody');
                    if (sbEl) { sbEl.classList.add('collapsed'); sbEl.style.display = 'none'; }
                }
                if (window.sysSettings?.proFeatures?.orderModes && typeof window.setPosOrderMode === 'function') {
                    window.setPosOrderMode('dinein');
                }
                const cName = document.getElementById('posCustomerName');
                const tSel = document.getElementById('posTableSelect');
                if (tSel) {
                    let opt = Array.from(tSel.options).find(o => o.value === tbName);
                    if (!opt) { opt = document.createElement('option'); opt.value = tbName; opt.textContent = tbName; tSel.appendChild(opt); }
                    tSel.value = tbName;
                }
                if (cName) { cName.value = tbName; cName.style.borderLeft = '4px solid var(--success)'; }
                const fpModal = document.getElementById('skmFloorPlanModal');
                if (fpModal) fpModal.style.display = 'none';
                if (typeof window.switchTab === 'function') window.switchTab('pos', '🛒 ប្រព័ន្ធលក់ (Point of Sale)', document.getElementById('nav-pos'));
                const oldBanner = document.getElementById('skmTableUnpaidBanner');
                if (oldBanner) oldBanner.style.display = 'none';

                if (typeof window.renderCart === 'function') window.renderCart();
                window.renderDineInCartPanel();
                const openInv = diGetPrimaryOpenInvoice(tbName);
                if (openInv) diToast(`🪑 បើកតុ "${tbName}" (កំពុងហូប $${Number(openInv.totalAmount || 0).toFixed(2)}) — រើសមុខថែម ឬចុចបិទតុ!`);
                else diToast(`🪑 បើកតុទំនេរ "${tbName}" — រើសមុខម្ហូបរួចចុច «👨‍🍳 បញ្ជូនផ្ទះបាយ»!`);
            };
            window.selectFloorPlanTable.__skmDiHooked = true;
        }

        // 3. Add Open Bill ON/OFF + Restaurant Config + Sold Out 86 buttons inside Floor Plan Header
        if (typeof window.renderFloorPlanUI === 'function' && !window.renderFloorPlanUI.__skmDiHooked) {
            const _origFpRender = window.renderFloorPlanUI;
            window.renderFloorPlanUI = function() {
                const r = _origFpRender.apply(this, arguments);
                const pf = (window.sysSettings && window.sysSettings.proFeatures) ? window.sysSettings.proFeatures : {};
                const aCtrl = document.getElementById('skmFpAdminControls');
                if ((pf.restaurantPro === true || pf.spicyNoodlePro === true) && aCtrl && !document.getElementById('skmDiModeToggleBtn')) {
                    const isOn = window.isDineInOpenBillEnabled();
                    const wrap = document.createElement('span');
                    wrap.style.cssText = 'display:inline-flex; gap:5px; flex-wrap:wrap;';
                    wrap.innerHTML = `
                        <button id="skmDiSyncTablesBtn" type="button" class="btn btn-outline" style="padding:6px 9px; font-size:12px; border-color:#38bdf8; color:#38bdf8;" onclick="window.syncOpenTablesFromCloud(false)" title="ទាញស្ថានភាពតុថ្មីពីឧបករណ៍ផ្សេង">🔄 អាប់ដេតតុ</button>
                        <button id="skmDiModeToggleBtn" type="button" class="btn btn-outline" style="padding:6px 10px; font-size:12px; border-color:${isOn ? '#10b981' : '#64748b'}; color:${isOn ? '#10b981' : '#94a3b8'};" onclick="window.toggleDineInOpenBillMode()">${isOn ? '🍽️ Open Bill: ON' : '🍽️ Open Bill: OFF'}</button>
                        ${isOn && diIsMgrOrAdmin() ? `<button type="button" class="btn btn-outline" style="padding:6px 9px; font-size:12px; border-color:#38bdf8; color:#38bdf8;" onclick="window.openRestaurantConfigModal()">⚙️ កំណត់អាហារដ្ឋាន</button>` : ''}`;
                    aCtrl.prepend(wrap);
                }
                return r;
            };
            window.renderFloorPlanUI.__skmDiHooked = true;
        }

        // 4. Print 🔄 TABLE MOVED notice when executeMoveTable runs
        if (typeof window.executeMoveTable === 'function' && !window.executeMoveTable.__skmDiHooked) {
            const _origMove = window.executeMoveTable;
            window.executeMoveTable = async function() {
                const invId = document.getElementById('skmMmSourceInv')?.value;
                const dstTbl = document.getElementById('skmMmTargetTable')?.value;
                const inv = (window.invoices || []).find(i => i && String(i.id || i.invoiceNo) === String(invId));
                const oldTbl = inv ? (inv.customerName || inv.customer || '') : '';
                const r = await _origMove.apply(this, arguments);
                if (window.isDineInOpenBillEnabled() && oldTbl && dstTbl && oldTbl !== dstTbl) {
                    if (window.diActiveTableName === oldTbl) window.diActiveTableName = dstTbl;
                    await diDispatchDepartmentTickets('move', `${oldTbl} ➔ ${dstTbl}`, [{ name: `ភ្ញៀវប្តូរតុពី ${oldTbl} ទៅ ${dstTbl}`, cartQty: 1 }], { noteText: 'សូមលើកមុខម្ហូបទៅតុថ្មី' });
                    window.renderDineInCartPanel();
                }
                return r;
            };
            window.executeMoveTable.__skmDiHooked = true;
        }

        // 5. Hook renderCart, renderPOSProducts, renderDashboard
        if (typeof window.renderCart === 'function' && !window.renderCart.__skmDiHooked) {
            const _origRC = window.renderCart;
            window.renderCart = function() {
                const r = _origRC.apply(this, arguments);
                setTimeout(window.renderDineInCartPanel, 15);
                return r;
            };
            window.renderCart.__skmDiHooked = true;
        }

        if (typeof window.renderPOSProducts === 'function' && !window.renderPOSProducts.__skmDiHooked) {
            const _origRPP = window.renderPOSProducts;
            window.renderPOSProducts = function() {
                const r = _origRPP.apply(this, arguments);
                setTimeout(diDecoratePosProductCards, 30);
                return r;
            };
            window.renderPOSProducts.__skmDiHooked = true;
        }

        if (typeof window.renderDashboard === 'function' && !window.renderDashboard.__skmDiHooked) {
            const _origRD = window.renderDashboard;
            window.renderDashboard = function() {
                const r = _origRD.apply(this, arguments);
                setTimeout(diFilterUnlimitedFromLowStockTable, 30);
                return r;
            };
            window.renderDashboard.__skmDiHooked = true;
        }

        // 6. Clear draft cart freely without password when in Open Table Bill mode
        if (typeof window.clearCart === 'function' && !window.clearCart.__skmDiDraftHooked) {
            const _origClr = window.clearCart;
            window.clearCart = function() {
                if (window.isDineInOpenBillEnabled() && window.diActiveTableName) {
                    diClearSavedDraftForTable(window.diActiveTableName);
                    window.cart = [];
                    if (typeof window.renderCart === 'function') window.renderCart();
                    window.renderDineInCartPanel();
                    diToast('🗑️ បានសម្អាតមុខថ្មីដែលមិនទាន់បញ្ជូន!');
                    return;
                }
                return _origClr.apply(this, arguments);
            };
            window.clearCart.__skmDiDraftHooked = true;
        }

        // 7. Auto-accordion with red bottom bar (#toggleCartBtn / #cartSummaryBody)
        if (typeof window.toggleCartSummary === 'function' && !window.toggleCartSummary.__skmDiAccordionHooked) {
            const _origToggleSum = window.toggleCartSummary;
            window.toggleCartSummary = function() {
                const r = _origToggleSum.apply(this, arguments);
                if (window.isDineInOpenBillEnabled() && window.diActiveTableName) {
                    const sumBody = document.getElementById('cartSummaryBody');
                    if (window.innerWidth > 768 && sumBody && !sumBody.classList.contains('collapsed')) {
                        // User opened red bottom summary -> auto-collapse grey table panel to 1 crisp line!
                        window.diTablePanelCollapsed = true;
                        window._diUserPinnedPanel = false;
                    }
                    setTimeout(window.renderDineInCartPanel, 15);
                }
                return r;
            };
            window.toggleCartSummary.__skmDiAccordionHooked = true;
        }

        // 8. Re-mount Restaurant/Spicy toolbar buttons after syncAdvancedPosButtons()
        if (typeof window.syncAdvancedPosButtons === 'function' && !window.syncAdvancedPosButtons.__skmDiToolbarHooked) {
            const _origSyncAdv = window.syncAdvancedPosButtons;
            window.syncAdvancedPosButtons = function() {
                const r = _origSyncAdv.apply(this, arguments);
                setTimeout(window.renderDineInCartPanel, 20);
                return r;
            };
            window.syncAdvancedPosButtons.__skmDiToolbarHooked = true;
        }
    }

    function bootDineInTabs() {
        attachDineInHooks();
        setTimeout(() => { attachDineInHooks(); window.renderDineInCartPanel(); diDecoratePosProductCards(); diFilterUnlimitedFromLowStockTable(); }, 900);
        setTimeout(() => { attachDineInHooks(); window.renderDineInCartPanel(); diDecoratePosProductCards(); diFilterUnlimitedFromLowStockTable(); }, 2300);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootDineInTabs);
    else bootDineInTabs();
})();
