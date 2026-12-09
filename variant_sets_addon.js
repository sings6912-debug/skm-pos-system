/**
 * SKM POS - Complete Variants & Bundle Addon (v3 - Self-Healing & Order-Independent)
 * - Strictly Default OFF per branch until enabled in Admin Settings (Tab 9: pfVariantSets).
 * - Automatically injects & syncs `#pfVariantSets` in Admin Settings Tab 9.
 * - Automatically injects `#pVariantsBundleSection` into `#productModal` and toggles visibility live.
 * - Opens Variant + Bundle picker on POS when clicking a product with variants/bundle.
 * - Deducts stock on checkout and preserves standard single-price products untouched.
 */
(function () {
    'use strict';
    if (window.__SKM_VARIANT_SETS_COMPLETE_V3__) return;
    window.__SKM_VARIANT_SETS_COMPLETE_V3__ = true;

    function getBranchId() {
        try {
            return (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || localStorage.getItem('skm_last_branch') || 'branch_1').trim();
        } catch (e) {
            return 'branch_1';
        }
    }

    function getSysSettings() {
        if (window.sysSettings && typeof window.sysSettings === 'object') return window.sysSettings;
        try {
            const raw = localStorage.getItem(`ks2_${getBranchId()}_sys_settings`);
            if (raw) {
                window.sysSettings = JSON.parse(raw);
                return window.sysSettings;
            }
        } catch (e) {}
        return {};
    }

    function setVariantSetsEnabledFlag(val) {
        const sys = getSysSettings();
        if (!sys.proFeatures || typeof sys.proFeatures !== 'object') sys.proFeatures = {};
        sys.proFeatures.variantSets = Boolean(val);
        window.sysSettings = sys;
        try {
            localStorage.setItem(`ks2_${getBranchId()}_sys_settings`, JSON.stringify(sys));
        } catch (_) {}
    }

    function isEnabled() {
        const sys = getSysSettings();
        return Boolean(sys && sys.proFeatures && sys.proFeatures.variantSets === true);
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function getRate() {
        const el = document.getElementById('globalExchangeRate');
        return parseFloat(el ? el.value : (window.cartRate || window.EXCHANGE_RATE || 4000)) || 4000;
    }

    // ========================================================================
    // A. ADMIN SETTINGS TAB 9 TOGGLE INTEGRATION (Default OFF)
    // ========================================================================
    function ensureAdminToggleUi() {
        const tab9 = document.getElementById('tab-pro');
        if (!tab9) return;

        let chk = document.getElementById('pfVariantSets');
        if (!chk) {
            const firstGroupBody = tab9.querySelector('.t9-group[data-t9-cat="retail"] .t9-group-body') || tab9.querySelector('.t9-group-body');
            if (!firstGroupBody) return;

            const row = document.createElement('div');
            row.className = 'toggle-row';
            row.setAttribute('data-t9-item', '');
            row.innerHTML = `
                <div>
                    <div>🎭 តម្លៃតាមជម្រើសរាយ (Variants) &amp; សំណុំ Bundle (ឧ. ១៤ រូប = $28) <span class="t9-badge-new">ថ្មី</span><span class="t9-badge-off">Default OFF</span></div>
                    <div style="font-size:11.5px; color:var(--text-muted); font-weight:600; margin-top:2px;">កំណត់តម្លៃ និងស្តុកតាមរូប/Variant នីមួយៗ + តម្លៃយកទាំងសំណុំ លើទំនិញតែមួយ (បើកតែសាខាដែលត្រូវការ)</div>
                </div>
                <input type="checkbox" id="pfVariantSets" style="width:20px; height:20px; accent-color:#ec4899; cursor:pointer;">
            `;
            firstGroupBody.insertBefore(row, firstGroupBody.firstChild);
            chk = document.getElementById('pfVariantSets');
        }

        if (chk && !chk.__skmVarV3Bound) {
            chk.__skmVarV3Bound = true;
            chk.checked = isEnabled();
            chk.addEventListener('change', () => {
                setVariantSetsEnabledFlag(chk.checked);
                if (typeof window.refreshTab9UIState === 'function') {
                    try { window.refreshTab9UIState(); } catch (_) {}
                }
            });
        }
    }

    // ========================================================================
    // B. PRODUCT MODAL UI (+ បន្ថែមតម្លៃ & Bundle)
    // ========================================================================
    function ensureProductModalUi() {
        const pModal = document.getElementById('productModal');
        if (!pModal || document.getElementById('pVariantsBundleSection')) return;
        const descInput = document.getElementById('pDesc');
        const anchor = descInput ? descInput.closest('div') : pModal.querySelector('.modal-body');
        if (!anchor) return;

        const sec = document.createElement('div');
        sec.id = 'pVariantsBundleSection';
        sec.style.cssText = 'display:none; margin-top:15px; padding:14px; border-radius:12px; border:1px dashed #ec4899; background:rgba(236,72,153,0.06);';
        sec.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
                <strong style="color:#ec4899; font-size:14px;">🎭 ជម្រើសតម្លៃតាមរូប / Variant (នីមួយៗមានតម្លៃផ្សេងគ្នា)</strong>
                <button type="button" class="btn btn-outline" style="padding:4px 10px; font-size:12px; border-color:#ec4899; color:#ec4899;" onclick="window.skmAddVariantRow()">+ បន្ថែមតម្លៃ</button>
            </div>
            <div id="pVariantRowsContainer" style="display:flex; flex-direction:column; gap:8px; margin-bottom:14px;"></div>
            <div style="border-top:1px dashed rgba(236,72,153,0.35); padding-top:12px;">
                <label style="display:flex; align-items:center; gap:8px; font-weight:bold; font-size:13px; cursor:pointer; margin-bottom:10px;">
                    <input type="checkbox" id="pBundleEnabled" onchange="window.skmToggleBundleBox(this.checked)" style="width:18px; height:18px; accent-color:#ec4899;">
                    <span>📦 បើកតម្លៃយកទាំងសំណុំ / Bundle (ឧ. យកទាំងអស់ ១៤ រូប = $28)</span>
                </label>
                <div id="pBundleFieldsBox" style="display:none; gap:8px; flex-wrap:wrap; align-items:end;">
                    <div style="flex:2; min-width:140px;">
                        <label style="font-size:11.5px;">ឈ្មោះសំណុំ (Label)</label>
                        <input type="text" id="pBundleLabel" class="form-control" placeholder="ឧ. យកទាំងអស់ ១៤ រូប" style="width:100%;">
                    </div>
                    <div style="flex:1; min-width:85px;">
                        <label style="font-size:11.5px;">តម្លៃ ($)</label>
                        <input type="number" step="0.01" id="pBundlePrice" class="form-control" placeholder="28.00" style="width:100%;">
                    </div>
                    <div style="flex:1; min-width:90px;">
                        <label style="font-size:11.5px;">តម្លៃ (៛)</label>
                        <input type="number" id="pBundleRiel" class="form-control" placeholder="112000" style="width:100%;">
                    </div>
                    <div style="width:90px;">
                        <label style="font-size:11.5px;">ចំនួនក្នុងសំណុំ</label>
                        <input type="number" min="1" id="pBundleSetQty" class="form-control" value="14" style="width:100%;">
                    </div>
                </div>
            </div>
        `;
        anchor.parentNode.insertBefore(sec, anchor);
    }

    window.skmToggleBundleBox = function (checked) {
        const box = document.getElementById('pBundleFieldsBox');
        if (box) box.style.display = checked ? 'flex' : 'none';
    };

    window.skmAddVariantRow = function (v = {}) {
        const container = document.getElementById('pVariantRowsContainer');
        if (!container) return;
        const row = document.createElement('div');
        row.className = 'skm-var-row';
        row.style.cssText = 'display:flex; gap:6px; flex-wrap:wrap; align-items:center; background:rgba(0,0,0,0.06); padding:8px; border-radius:8px;';
        row.innerHTML = `
            <input type="text" class="form-control var-name" placeholder="ឈ្មោះ (ឧ. Gojo)" value="${esc(v.name || '')}" style="flex:2; min-width:110px;">
            <input type="number" step="0.01" class="form-control var-price" placeholder="តម្លៃ $" value="${v.price !== undefined ? esc(v.price) : ''}" style="width:90px;">
            <input type="number" class="form-control var-riel" placeholder="តម្លៃ ៛" value="${v.riel !== undefined ? esc(v.riel) : ''}" style="width:95px;">
            <input type="number" min="0" class="form-control var-qty" placeholder="ចំនួន" value="${v.qty !== undefined ? esc(v.qty) : 1}" style="width:75px;">
            <button type="button" class="btn btn-danger" style="padding:6px 10px;" onclick="this.parentElement.remove()">✕</button>
        `;
        container.appendChild(row);
    };

    function syncProductModalForFeature(prod) {
        ensureProductModalUi();
        const sec = document.getElementById('pVariantsBundleSection');
        if (!sec) return;
        if (!isEnabled()) {
            sec.style.display = 'none';
            return;
        }
        sec.style.display = 'block';
        const container = document.getElementById('pVariantRowsContainer');
        if (container) container.innerHTML = '';
        const vars = (prod && Array.isArray(prod.variants)) ? prod.variants : [];
        vars.forEach(v => window.skmAddVariantRow(v));

        const b = (prod && prod.bundle && typeof prod.bundle === 'object') ? prod.bundle : null;
        const chk = document.getElementById('pBundleEnabled');
        if (chk) {
            chk.checked = Boolean(b);
            window.skmToggleBundleBox(Boolean(b));
        }
        if (document.getElementById('pBundleLabel')) document.getElementById('pBundleLabel').value = b?.label || '';
        if (document.getElementById('pBundlePrice')) document.getElementById('pBundlePrice').value = b?.price !== undefined ? b.price : '';
        if (document.getElementById('pBundleRiel')) document.getElementById('pBundleRiel').value = b?.riel !== undefined ? b.riel : '';
        if (document.getElementById('pBundleSetQty')) document.getElementById('pBundleSetQty').value = b?.setQty || 14;
    }

    function readVariantsAndBundle() {
        if (!isEnabled()) return { variants: [], bundle: null };
        const variants = [];
        document.querySelectorAll('#pVariantRowsContainer .skm-var-row').forEach(row => {
            const name = (row.querySelector('.var-name')?.value || '').trim();
            const price = parseFloat(row.querySelector('.var-price')?.value) || 0;
            const riel = parseFloat(row.querySelector('.var-riel')?.value) || 0;
            const qty = parseInt(row.querySelector('.var-qty')?.value) || 0;
            if (name || price > 0 || riel > 0) {
                variants.push({ name: name || 'Variant', price, riel, qty });
            }
        });
        let bundle = null;
        if (document.getElementById('pBundleEnabled')?.checked) {
            const label = (document.getElementById('pBundleLabel')?.value || '').trim() || 'យកទាំងអស់';
            const price = parseFloat(document.getElementById('pBundlePrice')?.value) || 0;
            const riel = parseFloat(document.getElementById('pBundleRiel')?.value) || 0;
            const setQty = Math.max(1, parseInt(document.getElementById('pBundleSetQty')?.value) || 14);
            if (price > 0 || riel > 0) bundle = { label, price, riel, setQty };
        }
        return { variants, bundle };
    }

    // ========================================================================
    // C. POS PICKER MODAL & CART / STOCK INTEGRATION
    // ========================================================================
    window.skmOpenVariantPicker = function (prodId) {
        const prod = (window.inventory || []).find(p => p && String(p.id) === String(prodId));
        if (!prod) return;
        let modal = document.getElementById('skmVariantPickerModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'skmVariantPickerModal';
            modal.className = 'modal-overlay';
            modal.style.zIndex = '100050';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            document.body.appendChild(modal);
        }
        const rate = getRate();
        const vars = Array.isArray(prod.variants) ? prod.variants : [];
        const b = (prod.bundle && typeof prod.bundle === 'object') ? prod.bundle : null;

        const varBtns = vars.map((v, idx) => {
            const u = parseFloat(v.price) > 0 ? parseFloat(v.price) : ((parseFloat(v.riel) || 0) / rate);
            const r = parseFloat(v.riel) > 0 ? parseFloat(v.riel) : Math.round(u * rate);
            const qTxt = v.qty !== undefined ? ` <small style="color:var(--text-muted);">(សល់ ${v.qty})</small>` : '';
            return `<button type="button" class="btn btn-outline" style="justify-content:space-between; padding:10px 12px; font-weight:800;" onclick="window.skmPickVariantItem('${esc(prod.id)}', ${idx})">
                <span>🎭 ${esc(v.name || ('ជម្រើស ' + (idx + 1)))}${qTxt}</span>
                <span style="color:var(--success);">$${u.toFixed(2)} <small style="color:var(--text-muted);">| ${Math.round(r).toLocaleString()}៛</small></span>
            </button>`;
        }).join('');

        const bundleBtn = b ? (() => {
            const u = parseFloat(b.price) > 0 ? parseFloat(b.price) : ((parseFloat(b.riel) || 0) / rate);
            const r = parseFloat(b.riel) > 0 ? parseFloat(b.riel) : Math.round(u * rate);
            const setQty = Math.max(1, parseInt(b.setQty) || 14);
            return `<div style="margin-top:10px; padding-top:10px; border-top:1px dashed var(--border);">
                <button type="button" class="btn btn-success" style="width:100%; justify-content:space-between; padding:12px 14px; font-weight:900;" onclick="window.skmPickBundleItem('${esc(prod.id)}')">
                    <span>📦 ${esc(b.label || ('យកទាំងអស់ ' + setQty + ' រូប'))}</span>
                    <span>$${u.toFixed(2)} | ${Math.round(r).toLocaleString()}៛</span>
                </button>
            </div>`;
        })() : '';

        modal.innerHTML = `<div class="modal" style="max-width:430px; width:94%;">
            <div class="modal-header">
                <h2 style="font-size:16px; margin:0;">🎭 ${esc(prod.name)}</h2>
                <button type="button" class="btn-outline" style="border:none; font-size:18px; padding:0;" onclick="document.getElementById('skmVariantPickerModal').style.display='none'">✕</button>
            </div>
            <div class="modal-body" style="display:flex; flex-direction:column; gap:8px;">
                ${varBtns}${bundleBtn}
            </div>
        </div>`;
        modal.style.display = 'flex';
    };

    function pushCartLine(line) {
        if (!Array.isArray(window.cart)) window.cart = [];
        const ex = window.cart.find(c => c && String(c.id) === String(line.id));
        if (ex) {
            ex.cartQty = (parseInt(ex.cartQty) || 1) + 1;
            ex.qty = ex.cartQty;
        } else {
            window.cart.push(line);
        }
        const m = document.getElementById('skmVariantPickerModal');
        if (m) m.style.display = 'none';
        if (typeof window.playBeep === 'function') window.playBeep();
        if (typeof window.renderCart === 'function') window.renderCart();
        if (typeof window.syncPosCartBadgesOnly === 'function') window.syncPosCartBadgesOnly();
    }

    window.skmPickVariantItem = function (prodId, idx) {
        const p = (window.inventory || []).find(i => i && String(i.id) === String(prodId));
        const v = p && Array.isArray(p.variants) ? p.variants[idx] : null;
        if (!p || !v) return;
        const rate = getRate();
        const u = parseFloat(v.price) > 0 ? parseFloat(v.price) : ((parseFloat(v.riel) || 0) / rate);
        const r = parseFloat(v.riel) > 0 ? parseFloat(v.riel) : Math.round(u * rate);
        pushCartLine({
            id: `${p.id}__VAR__${idx}`,
            name: `${p.name} (${v.name})`,
            category: p.category || '',
            unit: p.unit || 'ឯកតា',
            image: p.image || '',
            price: u,
            riel: r,
            cartQty: 1,
            qty: 1,
            skmVariantMeta: { parentId: p.id, variantIndex: idx, deductQty: 1 }
        });
    };

    window.skmPickBundleItem = function (prodId) {
        const p = (window.inventory || []).find(i => i && String(i.id) === String(prodId));
        const b = p && p.bundle ? p.bundle : null;
        if (!p || !b) return;
        const rate = getRate();
        const u = parseFloat(b.price) > 0 ? parseFloat(b.price) : ((parseFloat(b.riel) || 0) / rate);
        const r = parseFloat(b.riel) > 0 ? parseFloat(b.riel) : Math.round(u * rate);
        const setQty = Math.max(1, parseInt(b.setQty) || 14);
        pushCartLine({
            id: `${p.id}__BUNDLE`,
            name: `${p.name} [${b.label || ('សំណុំ ' + setQty + ' រូប')}]`,
            category: p.category || '',
            unit: 'សំណុំ',
            image: p.image || '',
            price: u,
            riel: r,
            cartQty: 1,
            qty: 1,
            skmBundleMeta: { parentId: p.id, deductQty: setQty }
        });
    };

    function applyVariantBundleStockDeduction() {
        if (!Array.isArray(window.cart) || !Array.isArray(window.inventory)) return;
        const br = getBranchId();
        let touched = false;

        window.cart.forEach(c => {
            if (!c) return;
            if (c.skmVariantMeta && c.skmVariantMeta.parentId) {
                const parent = window.inventory.find(p => p && String(p.id) === String(c.skmVariantMeta.parentId));
                if (parent) {
                    const mult = Math.max(1, parseInt(c.skmVariantMeta.deductQty) || 1);
                    const totalDeduct = (parseInt(c.cartQty) || 1) * mult;
                    if (Array.isArray(parent.variants) && parent.variants[c.skmVariantMeta.variantIndex]) {
                        const vObj = parent.variants[c.skmVariantMeta.variantIndex];
                        if (vObj.qty !== undefined) vObj.qty = Math.max(0, (parseInt(vObj.qty) || 0) - totalDeduct);
                    }
                    parent.qty = Math.max(0, (parseFloat(parent.qty) || 0) - totalDeduct);
                    touched = true;
                }
            } else if (c.skmBundleMeta && c.skmBundleMeta.parentId) {
                const parent = window.inventory.find(p => p && String(p.id) === String(c.skmBundleMeta.parentId));
                if (parent) {
                    const mult = Math.max(1, parseInt(c.skmBundleMeta.deductQty) || 14);
                    const totalDeduct = (parseInt(c.cartQty) || 1) * mult;
                    parent.qty = Math.max(0, (parseFloat(parent.qty) || 0) - totalDeduct);
                    touched = true;
                }
            }
        });

        if (touched) {
            localStorage.setItem(`ks2_${br}_inv_pro`, JSON.stringify(window.inventory));
            if (typeof window.renderInventory === 'function') window.renderInventory();
            if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
        }
    }

    function hookAll() {
        ensureAdminToggleUi();
        ensureProductModalUi();

        if (typeof window.openProductModal === 'function' && !window.openProductModal.__skmVarV3) {
            const orig = window.openProductModal;
            window.openProductModal = function () {
                const r = orig.apply(this, arguments);
                syncProductModalForFeature(null);
                return r;
            };
            window.openProductModal.__skmVarV3 = true;
        }

        if (typeof window.editProduct === 'function' && !window.editProduct.__skmVarV3) {
            const orig = window.editProduct;
            window.editProduct = function (id) {
                const r = orig.apply(this, arguments);
                const p = (window.inventory || []).find(i => i && String(i.id) === String(id));
                syncProductModalForFeature(p || null);
                return r;
            };
            window.editProduct.__skmVarV3 = true;
        }

        if (typeof window.saveProduct === 'function' && !window.saveProduct.__skmVarV3) {
            const orig = window.saveProduct;
            window.saveProduct = async function () {
                const vb = readVariantsAndBundle();
                const editId = (document.getElementById('pId')?.value || '').trim();
                const r = await orig.apply(this, arguments);
                if (isEnabled() && Array.isArray(window.inventory)) {
                    const target = editId
                        ? window.inventory.find(p => p && String(p.id) === editId)
                        : window.inventory[window.inventory.length - 1];
                    if (target) {
                        target.variants = vb.variants;
                        target.bundle = vb.bundle;
                        const br = getBranchId();
                        localStorage.setItem(`ks2_${br}_inv_pro`, JSON.stringify(window.inventory));
                        if (window.supabaseClient && navigator.onLine) {
                            try {
                                await window.supabaseClient.from('pos_products')
                                    .update({ variants: vb.variants, bundle: vb.bundle })
                                    .eq('id', String(target.id))
                                    .eq('branch_id', br);
                            } catch (_) {}
                        }
                        if (typeof window.renderInventory === 'function') window.renderInventory();
                        if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();
                    }
                }
                return r;
            };
            window.saveProduct.__skmVarV3 = true;
        }

        if (typeof window.addToCart === 'function' && !window.addToCart.__skmVarV3) {
            const orig = window.addToCart;
            window.addToCart = function (id) {
                if (isEnabled()) {
                    const p = (window.inventory || []).find(i => i && String(i.id) === String(id));
                    if (p && ((Array.isArray(p.variants) && p.variants.length > 0) || p.bundle)) {
                        window.skmOpenVariantPicker(id);
                        return;
                    }
                }
                return orig.apply(this, arguments);
            };
            window.addToCart.__skmVarV3 = true;
        }

        if (typeof window.checkout === 'function' && !window.checkout.__skmVarV3) {
            const orig = window.checkout;
            window.checkout = function (status) {
                if (isEnabled() && status !== 'preorder') {
                    applyVariantBundleStockDeduction();
                }
                return orig.apply(this, arguments);
            };
            window.checkout.__skmVarV3 = true;
        }
    }

    // Keep checking periodically so dynamically loaded tabs/scripts always get hooked
    setInterval(hookAll, 600);
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', hookAll);
    } else {
        hookAll();
    }
})();
