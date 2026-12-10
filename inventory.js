window.SKM_IMG_FALLBACK = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'%3E%3Crect fill='%231e293b' width='120' height='120' rx='12'/%3E%3Ctext x='50%25' y='52%25' dominant-baseline='middle' text-anchor='middle' fill='%2394a3b8' font-family='sans-serif' font-size='13' font-weight='bold'%3ENo Image%3C/text%3E%3C/svg%3E";

window.skmDeleteOldCloudImage = function(imgUrl) {
    try {
        if (!imgUrl || typeof imgUrl !== 'string' || !window.supabaseClient || !navigator.onLine) return;
        const marker = '/storage/v1/object/public/shop_assets/';
        const idx = imgUrl.indexOf(marker);
        if (idx === -1) return;
        const filePath = decodeURIComponent(imgUrl.slice(idx + marker.length).split('?')[0]);
        if (filePath && (filePath.startsWith('products/') || filePath.startsWith('branding/'))) {
            window.supabaseClient.storage.from('shop_assets').remove([filePath]).catch(() => {});
        }
    } catch (e) {}
};

function skmCanvasToBestBlob(canvas, quality = 0.72) {
    return new Promise((resolve) => {
        canvas.toBlob((blob) => {
            if (blob && blob.type === 'image/webp') return resolve({ blob, mime: 'image/webp', ext: 'webp' });
            canvas.toBlob((jpgBlob) => resolve({ blob: jpgBlob, mime: 'image/jpeg', ext: 'jpg' }), 'image/jpeg', quality);
        }, 'image/webp', quality);
    });
}

function skmCanvasToBestDataUrl(canvas, quality = 0.65) {
    try {
        const webp = canvas.toDataURL('image/webp', quality);
        if (webp && webp.startsWith('data:image/webp')) return webp;
    } catch(e) {}
    return canvas.toDataURL('image/jpeg', quality);
}

// inventory.js
window.currentInventoryView = 'grid';

function getInvI18n() {
    const lang = localStorage.getItem('app_lang') || 'km';
    return (window.sysI18n && (window.sysI18n[lang] || window.sysI18n.km)) || {};
}

function parseCSVLineSafe(line) {
    const res = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (inQuotes) {
            if (ch === '"' && line[i + 1] === '"') {
                cur += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                cur += ch;
            }
        } else {
            if (ch === '"') {
                inQuotes = true;
            } else if (ch === ',') {
                res.push(cur.trim());
                cur = '';
            } else {
                cur += ch;
            }
        }
    }
    res.push(cur.trim());
    return res;
}



// ==========================================
// 🎭 VARIANTS & BUNDLE ENGINE v6 (Shared across Inventory, POS, Finance, Dashboard & Plugins)
// Features: Stable vid, Auto-KHR calc, Auto-Sum Qty, Up/Down ▲▼, Smart 1-Paste, Cloud Sync
// ==========================================
window.isVariantSetsFeatureEnabled = function() {
    return Boolean(window.sysSettings && window.sysSettings.proFeatures && window.sysSettings.proFeatures.variantSets === true);
};

window.skmMakeVariantId = function() {
    return 'V_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
};

window.skmGetProductPriceRange = function(prod, fallbackRate) {
    if (!prod) return null;
    const rate = parseFloat(fallbackRate || document.getElementById('globalExchangeRate')?.value || window.cartRate || 4000) || 4000;
    const vars = Array.isArray(prod.variants) ? prod.variants.filter(v => v && typeof v === 'object') : [];
    const prices = [];
    vars.forEach(v => {
        const u = parseFloat(v.price) > 0 ? parseFloat(v.price) : ((parseFloat(v.riel) || 0) / rate);
        if (u > 0) prices.push(u);
    });
    if (prices.length === 0 && prod.bundle && typeof prod.bundle === 'object') {
        const bu = parseFloat(prod.bundle.price) > 0 ? parseFloat(prod.bundle.price) : ((parseFloat(prod.bundle.riel) || 0) / rate);
        if (bu > 0) prices.push(bu);
    }
    if (prices.length === 0) return null;
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return { min, max, isRange: Math.abs(max - min) > 0.004 };
};

window.skmFormatProductDisplayPrice = function(prod, fallbackRate) {
    const baseUsd = parseFloat(prod?.price) || 0;
    const baseRiel = parseFloat(prod?.riel) || 0;
    if (baseUsd > 0 || baseRiel > 0) {
        return {
            usdText: typeof window.fMoney === 'function' ? window.fMoney(baseUsd) : ('$' + baseUsd.toFixed(2)),
            rielText: baseRiel > 0 ? (baseRiel.toLocaleString() + ' ៛') : '',
            isVariantRange: false
        };
    }
    if (window.isVariantSetsFeatureEnabled()) {
        const rng = window.skmGetProductPriceRange(prod, fallbackRate);
        if (rng) {
            const f = typeof window.fMoney === 'function' ? window.fMoney : (n => '$' + Number(n || 0).toFixed(2));
            return {
                usdText: rng.isRange ? `${f(rng.min)} - ${f(rng.max)}` : f(rng.min),
                rielText: '',
                isVariantRange: true
            };
        }
    }
    return {
        usdText: typeof window.fMoney === 'function' ? window.fMoney(0) : '$0.00',
        rielText: '',
        isVariantRange: false
    };
};

window.skmMatchesVariantSearch = function(prod, termLower) {
    if (!prod || !termLower || !Array.isArray(prod.variants)) return false;
    return prod.variants.some(v => v && typeof v === 'object' && String(v.name || '').toLowerCase().includes(termLower));
};

window.skmFindVariantInProduct = function(prod, metaOrItem) {
    if (!prod || !Array.isArray(prod.variants) || prod.variants.length === 0) return { variant: null, index: -1 };
    const meta = (metaOrItem && metaOrItem.skmVariantMeta) ? metaOrItem.skmVariantMeta : (metaOrItem || {});
    const vid = meta.vid ? String(meta.vid) : '';
    const vName = meta.variantName ? String(meta.variantName).trim().toLowerCase() : '';
    const vIdx = (meta.variantIndex !== undefined && meta.variantIndex !== null) ? parseInt(meta.variantIndex, 10) : -1;

    if (vid) {
        const i = prod.variants.findIndex(v => v && String(v.vid || '') === vid);
        if (i !== -1) return { variant: prod.variants[i], index: i };
    }
    if (vName) {
        const i = prod.variants.findIndex(v => v && String(v.name || '').trim().toLowerCase() === vName);
        if (i !== -1) return { variant: prod.variants[i], index: i };
    }
    // Try extracting variant name inside parentheses from item.name: "Parent (Variant Name)"
    if (metaOrItem && metaOrItem.name) {
        const m = String(metaOrItem.name).match(/\(([^()]+)\)\s*$/);
        if (m && m[1]) {
            const extracted = m[1].trim().toLowerCase();
            const i = prod.variants.findIndex(v => v && String(v.name || '').trim().toLowerCase() === extracted);
            if (i !== -1) return { variant: prod.variants[i], index: i };
        }
    }
    if (vIdx >= 0 && vIdx < prod.variants.length && prod.variants[vIdx]) {
        return { variant: prod.variants[vIdx], index: vIdx };
    }
    return { variant: null, index: -1 };
};

// 🧮 4-IN-1 DYNAMIC REMAINING BUNDLE PRICING ENGINE (Auto Scale / Custom Tiers / Fixed % / Strict)
window.skmParseBundleTiers = function(rawStr) {
    const mapKh = { '០':'0','១':'1','២':'2','៣':'3','៤':'4','៥':'5','៦':'6','៧':'7','៨':'8','៩':'9' };
    const norm = String(rawStr || '').replace(/[០-៩]/g, ch => mapKh[ch] || ch);
    const out = [];
    norm.split(/[,;\n]+/).forEach(part => {
        const m = part.trim().match(/^(\d+)\s*[:=\-]\s*([0-9]+(?:\.[0-9]+)?)\s*%?$/);
        if (m) {
            const min = Math.max(1, parseInt(m[1], 10));
            const pct = Math.max(0, Math.min(90, parseFloat(m[2])));
            out.push({ min, pct });
        }
    });
    out.sort((a, b) => b.min - a.min);
    return out;
};

window.skmRoundBundlePrice = function(rawUsd, step, maxCapUsd) {
    const val = Math.max(0, Number(rawUsd) || 0);
    const st = parseFloat(step);
    let res = val;
    if (st && st > 0) {
        res = Math.round(val / st) * st;
        if (maxCapUsd > 0 && res > maxCapUsd) {
            res = Math.floor(maxCapUsd / st) * st;
        }
        if (res <= 0 && val > 0) res = Number(val.toFixed(2));
    }
    return Number(res.toFixed(2));
};

window.skmComputeBundleQuote = function(prod, cartItems, fallbackRate) {
    if (!prod || !prod.bundle || typeof prod.bundle !== 'object') return null;
    const b = prod.bundle;
    const rate = parseFloat(fallbackRate || document.getElementById('globalExchangeRate')?.value || window.cartRate || 4000) || 4000;
    const isUnlimited = typeof window.isRestaurantUnlimitedItem === 'function' && window.isRestaurantUnlimitedItem(prod);
    const bUsd = parseFloat(b.price) > 0 ? parseFloat(b.price) : ((parseFloat(b.riel) || 0) / rate);
    const bRiel = parseFloat(b.riel) > 0 ? parseFloat(b.riel) : Math.round(bUsd * rate);
    const setQty = Math.max(1, parseInt(b.setQty) || 14);
    const mode = b.partialMode || 'auto_scale';
    const minQty = Math.max(2, parseInt(b.minQty) || 3);
    const roundStep = (b.roundStep !== undefined && b.roundStep !== null && b.roundStep !== '') ? Math.max(0, parseFloat(b.roundStep)) : 0.5;
    const vars = Array.isArray(prod.variants) ? prod.variants.filter(v => v && typeof v === 'object') : [];
    const listCart = Array.isArray(cartItems) ? cartItems : [];

    // Calculate reservations currently in cart for this product
    const reservedByVarIdx = new Array(vars.length).fill(0);
    let totalReservedUnits = 0;

    listCart.forEach(c => {
        if (!c) return;
        const cq = Math.max(0, parseInt(c.cartQty !== undefined ? c.cartQty : c.qty) || 0);
        if (cq <= 0) return;

        if (c.skmVariantMeta && String(c.skmVariantMeta.parentId) === String(prod.id)) {
            const mult = Math.max(1, parseInt(c.skmVariantMeta.deductQty) || 1);
            const units = cq * mult;
            totalReservedUnits += units;
            if (vars.length > 0) {
                const found = window.skmFindVariantInProduct(prod, c);
                if (found.index >= 0 && found.index < vars.length) {
                    reservedByVarIdx[found.index] += units;
                }
            }
        } else if (c.skmBundleMeta && String(c.skmBundleMeta.parentId) === String(prod.id)) {
            const snap = Array.isArray(c.skmBundleMeta.deductSnapshot) ? c.skmBundleMeta.deductSnapshot : null;
            if (snap && snap.length > 0 && vars.length > 0) {
                snap.forEach(s => {
                    const sq = Math.max(0, parseInt(s.qty) || 0) * cq;
                    totalReservedUnits += sq;
                    const found = window.skmFindVariantInProduct(prod, { skmVariantMeta: s });
                    if (found.index >= 0 && found.index < vars.length) {
                        reservedByVarIdx[found.index] += sq;
                    }
                });
            } else {
                const bStep = Math.max(1, parseInt(c.skmBundleMeta.deductQty) || setQty);
                totalReservedUnits += cq * bStep;
                if (vars.length > 0) {
                    for (let i = 0; i < vars.length; i++) reservedByVarIdx[i] += cq;
                }
            }
        }
    });

    const availList = vars.map((v, idx) => {
        const hasQ = (v.qty !== undefined && v.qty !== null && v.qty !== '');
        const rawQ = isUnlimited ? 999999 : (hasQ ? Math.max(0, parseInt(v.qty) || 0) : Math.max(0, parseInt(prod.qty) || 0));
        const availQty = isUnlimited ? 999999 : Math.max(0, rawQ - reservedByVarIdx[idx]);
        const unitUsd = parseFloat(v.price) > 0 ? parseFloat(v.price) : ((parseFloat(v.riel) || 0) / rate);
        return { idx, vid: v.vid || '', name: v.name || ('ជម្រើស ' + (idx + 1)), rawQ, availQty, unitUsd };
    });

    const parentRawQty = Math.max(0, parseInt(prod.qty) || 0);
    const parentAvailQty = isUnlimited ? 999999 : Math.max(0, parentRawQty - totalReservedUnits);
    const varSumAvail = availList.reduce((s, x) => s + (x.availQty >= 999999 ? 1 : x.availQty), 0);
    const availTotalQty = isUnlimited ? setQty : (vars.length > 0 ? varSumAvail : parentAvailQty);
    const hasZeroVar = !isUnlimited && vars.length > 0 && availList.some(x => x.availQty <= 0);
    const isFullSetAvailable = isUnlimited || (availTotalQty >= setQty && !hasZeroVar);

    // Build snapshot for a Full Set (exact setQty units)
    if (isFullSetAvailable) {
        let fullSnap = [];
        let fullRetailSum = 0;
        if (vars.length > 0 && !isUnlimited) {
            if (availTotalQty === setQty) {
                fullSnap = availList.filter(x => x.availQty > 0).map(x => ({
                    vid: x.vid, variantName: x.name, variantIndex: x.idx, qty: x.availQty
                }));
                fullRetailSum = availList.reduce((s, x) => s + (x.availQty * x.unitUsd), 0);
            } else {
                const take = new Array(vars.length).fill(0);
                let rem = setQty;
                // First take 1 of each variant
                for (let i = 0; i < vars.length && rem > 0; i++) {
                    if (availList[i].availQty > 0) { take[i]++; rem--; }
                }
                let guard = 0;
                while (rem > 0 && guard < 100) {
                    guard++;
                    let progressed = false;
                    for (let i = 0; i < vars.length && rem > 0; i++) {
                        if (availList[i].availQty > take[i]) { take[i]++; rem--; progressed = true; }
                    }
                    if (!progressed) break;
                }
                availList.forEach((x, i) => {
                    if (take[i] > 0) {
                        fullSnap.push({ vid: x.vid, variantName: x.name, variantIndex: x.idx, qty: take[i] });
                        fullRetailSum += take[i] * x.unitUsd;
                    }
                });
            }
        }
        const effPct = (fullRetailSum > bUsd && fullRetailSum > 0) ? Math.round((1 - bUsd / fullRetailSum) * 100) : 0;
        return {
            canBuy: true,
            isPartial: false,
            mode,
            reason: 'full_set',
            label: b.label || ('យកទាំងអស់ ' + setQty + ' រូប'),
            priceUsd: Number(bUsd.toFixed(2)),
            priceRiel: Math.round(bRiel),
            retailSumUsd: Number(fullRetailSum.toFixed(2)),
            effectivePct: effPct,
            actualQty: setQty,
            setQty,
            availTotalQty,
            minQty,
            deductSnapshot: fullSnap
        };
    }

    // Partial / Incomplete Set Logic
    if (mode === 'strict') {
        return {
            canBuy: false, isPartial: false, mode, reason: 'strict',
            label: b.label || ('យកទាំងអស់ ' + setQty + ' រូប'),
            priceUsd: Number(bUsd.toFixed(2)), priceRiel: Math.round(bRiel),
            retailSumUsd: 0, effectivePct: 0, actualQty: setQty, setQty, availTotalQty, minQty, deductSnapshot: []
        };
    }

    if (availTotalQty <= 0) {
        return {
            canBuy: false, isPartial: true, mode, reason: 'out_of_stock',
            label: b.label || ('យកទាំងអស់ ' + setQty + ' រូប'),
            priceUsd: Number(bUsd.toFixed(2)), priceRiel: Math.round(bRiel),
            retailSumUsd: 0, effectivePct: 0, actualQty: 0, setQty, availTotalQty: 0, minQty, deductSnapshot: []
        };
    }

    if (availTotalQty < minQty) {
        return {
            canBuy: false, isPartial: true, mode, reason: 'below_min',
            label: b.label || ('យកទាំងអស់ ' + setQty + ' រូប'),
            priceUsd: Number(bUsd.toFixed(2)), priceRiel: Math.round(bRiel),
            retailSumUsd: 0, effectivePct: 0, actualQty: availTotalQty, setQty, availTotalQty, minQty, deductSnapshot: []
        };
    }

    // Compute actual retail sum of remaining available units
    const availRetailSumUsd = vars.length > 0
        ? availList.reduce((s, x) => s + (x.availQty * x.unitUsd), 0)
        : (availTotalQty * (parseFloat(prod.price) > 0 ? parseFloat(prod.price) : (bUsd / setQty)));

    let discountPct = 0;
    if (mode === 'fixed_pct') {
        discountPct = Math.max(0, Math.min(90, parseFloat(b.fixedPct) || 0));
    } else if (mode === 'tiers') {
        const tiers = window.skmParseBundleTiers(b.tiers || '10:25, 6:18, 3:10');
        const matched = tiers.find(t => availTotalQty >= t.min);
        if (!matched) {
            const lowestMin = tiers.length > 0 ? tiers[tiers.length - 1].min : minQty;
            return {
                canBuy: false, isPartial: true, mode, reason: 'below_min',
                label: b.label || ('យកទាំងអស់ ' + setQty + ' រូប'),
                priceUsd: Number(bUsd.toFixed(2)), priceRiel: Math.round(bRiel),
                retailSumUsd: Number(availRetailSumUsd.toFixed(2)), effectivePct: 0,
                actualQty: availTotalQty, setQty, availTotalQty, minQty: lowestMin, deductSnapshot: []
            };
        }
        discountPct = matched.pct;
    } else {
        // auto_scale: derive original full-set discount % and scale linearly by (availTotalQty / setQty)
        let origFullRetail = parseFloat(b.origRetailSum) || 0;
        if (!(origFullRetail > bUsd) && vars.length > 0) {
            const sumAllAtLeast1 = availList.reduce((s, x) => s + (x.unitUsd * Math.max(1, x.rawQ)), 0);
            const sumCntAtLeast1 = availList.reduce((s, x) => s + Math.max(1, x.rawQ), 0);
            origFullRetail = sumCntAtLeast1 > 0 ? (sumAllAtLeast1 / sumCntAtLeast1) * setQty : 0;
        }
        let baseFullPct = (origFullRetail > bUsd && origFullRetail > 0)
            ? ((1 - (bUsd / origFullRetail)) * 100)
            : 15;
        baseFullPct = Math.max(5, Math.min(65, baseFullPct));
        discountPct = baseFullPct * Math.min(1, availTotalQty / Math.max(1, setQty));
    }

    const rawFinalUsd = availRetailSumUsd * (1 - (discountPct / 100));
    const finalUsd = window.skmRoundBundlePrice(rawFinalUsd, roundStep, availRetailSumUsd);
    const finalRiel = Math.round(finalUsd * rate);
    const effectivePct = availRetailSumUsd > 0 ? Math.max(0, Math.round((1 - (finalUsd / availRetailSumUsd)) * 100)) : Math.round(discountPct);
    const snap = availList.filter(x => x.availQty > 0).map(x => ({
        vid: x.vid, variantName: x.name, variantIndex: x.idx, qty: x.availQty
    }));

    return {
        canBuy: true,
        isPartial: true,
        mode,
        reason: 'partial_ok',
        label: `យកទាំងអស់នៅសល់ ${availTotalQty} រូប`,
        priceUsd: finalUsd,
        priceRiel: finalRiel,
        retailSumUsd: Number(availRetailSumUsd.toFixed(2)),
        effectivePct,
        actualQty: availTotalQty,
        setQty,
        availTotalQty,
        minQty,
        deductSnapshot: snap
    };
};

// Unified stock delta engine for Normal, Variant & Bundle items (deltaUnits > 0 = restore, < 0 = deduct)
window.skmApplyItemStockDelta = function(item, deltaUnits) {
    const inv = window.inventory || [];
    const delta = parseInt(deltaUnits, 10) || 0;
    if (!item || delta === 0) return { parent: null, changed: false, absUnits: 0 };

    // 1. Variant Item
    let varMeta = item.skmVariantMeta || null;
    if (!varMeta && item.id && String(item.id).includes('__VAR__')) {
        const parts = String(item.id).split('__VAR__');
        varMeta = { parentId: parts[0], vid: parts[1], variantIndex: /^\d+$/.test(parts[1]) ? parseInt(parts[1], 10) : -1, deductQty: 1 };
    }
    if (varMeta && varMeta.parentId) {
        const parent = inv.find(p => p && String(p.id) === String(varMeta.parentId));
        if (!parent) return { parent: null, changed: false, absUnits: 0 };
        const step = Math.max(1, parseInt(varMeta.deductQty) || 1);
        const realDelta = delta * step;
        const found = window.skmFindVariantInProduct(parent, { ...item, skmVariantMeta: varMeta });
        if (found.variant && found.variant.qty !== undefined && found.variant.qty !== null) {
            found.variant.qty = Math.max(0, (parseInt(found.variant.qty) || 0) + realDelta);
        }
        parent.qty = Math.max(0, (parseFloat(parent.qty) || 0) + realDelta);
        return { parent, changed: true, absUnits: Math.abs(realDelta), isVariantOrBundle: true };
    }

    // 2. Bundle Item
    let bunMeta = item.skmBundleMeta || null;
    if (!bunMeta && item.id && String(item.id).endsWith('__BUNDLE')) {
        const parentId = String(item.id).replace(/__BUNDLE$/, '');
        const pGuess = inv.find(p => p && String(p.id) === parentId);
        bunMeta = { parentId, deductQty: Math.max(1, parseInt(pGuess?.bundle?.setQty) || 14) };
    }
    if (bunMeta && bunMeta.parentId) {
        const parent = inv.find(p => p && String(p.id) === String(bunMeta.parentId));
        if (!parent) return { parent: null, changed: false, absUnits: 0 };
        const snap = Array.isArray(bunMeta.deductSnapshot) ? bunMeta.deductSnapshot : null;
        if (snap && snap.length > 0) {
            let totalUnitsMoved = 0;
            snap.forEach(s => {
                const moveQ = Math.max(0, parseInt(s.qty) || 0) * delta;
                if (moveQ === 0) return;
                totalUnitsMoved += moveQ;
                if (Array.isArray(parent.variants) && parent.variants.length > 0) {
                    const found = window.skmFindVariantInProduct(parent, { skmVariantMeta: s });
                    if (found.variant && found.variant.qty !== undefined && found.variant.qty !== null) {
                        found.variant.qty = Math.max(0, (parseInt(found.variant.qty) || 0) + moveQ);
                    }
                }
            });
            parent.qty = Math.max(0, (parseFloat(parent.qty) || 0) + totalUnitsMoved);
            return { parent, changed: true, absUnits: Math.abs(totalUnitsMoved), isVariantOrBundle: true };
        }
        const setQty = Math.max(1, parseInt(bunMeta.deductQty || parent.bundle?.setQty) || 14);
        const realDelta = delta * setQty;
        if (Array.isArray(parent.variants) && parent.variants.length > 0) {
            if (realDelta < 0) {
                let remain = Math.abs(realDelta);
                const sumVarQty = parent.variants.reduce((acc, v) => acc + Math.max(0, parseInt(v?.qty) || 0), 0);
                if (sumVarQty <= remain) {
                    parent.variants.forEach(v => { if (v && v.qty !== undefined) v.qty = 0; });
                } else {
                    const rounds = Math.max(1, Math.abs(delta));
                    for (let r = 0; r < rounds && remain > 0; r++) {
                        parent.variants.forEach(v => {
                            if (remain > 0 && v && (parseInt(v.qty) || 0) > 0) {
                                v.qty = Math.max(0, (parseInt(v.qty) || 0) - 1);
                                remain--;
                            }
                        });
                    }
                    // If still remaining (e.g. setQty > variants.length because some variants have 2-3 pcs), continue evenly
                    let guard = 0;
                    while (remain > 0 && guard < 100) {
                        guard++;
                        let deductedInPass = false;
                        parent.variants.forEach(v => {
                            if (remain > 0 && v && (parseInt(v.qty) || 0) > 0) {
                                v.qty = Math.max(0, (parseInt(v.qty) || 0) - 1);
                                remain--;
                                deductedInPass = true;
                            }
                        });
                        if (!deductedInPass) break;
                    }
                }
            } else {
                // Restoring a bundle (e.g. deleted/refunded invoice): distribute +1 across variants cleanly
                let remain = realDelta;
                let guard = 0;
                while (remain > 0 && guard < 100) {
                    guard++;
                    parent.variants.forEach(v => {
                        if (remain > 0 && v) {
                            v.qty = Math.max(0, (parseInt(v.qty) || 0) + 1);
                            remain--;
                        }
                    });
                }
            }
        }
        parent.qty = Math.max(0, (parseFloat(parent.qty) || 0) + realDelta);
        return { parent, changed: true, absUnits: Math.abs(realDelta), isVariantOrBundle: true };
    }

    // 3. Normal Item
    const realItem = inv.find(p => p && String(p.id) === String(item.id));
    if (!realItem) return { parent: null, changed: false, absUnits: 0 };
    realItem.qty = Math.max(0, (parseFloat(realItem.qty) || 0) + delta);
    return { parent: realItem, changed: true, absUnits: Math.abs(delta), isVariantOrBundle: false };
};

window.skmSyncProductsToCloud = async function(productsList) {
    if (!window.supabaseClient || !navigator.onLine || !Array.isArray(productsList) || productsList.length === 0) return;
    const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
    const seen = new Set();
    const nowIso = new Date().toISOString();
    for (const p of productsList) {
        if (!p || !p.id || seen.has(String(p.id))) continue;
        seen.add(String(p.id));
        try {
            const payload = { qty: parseFloat(p.qty) || 0, updated_at: nowIso };
            if (Array.isArray(p.variants)) payload.variants = p.variants;
            if (p.bundle !== undefined) payload.bundle = p.bundle;
            let { error } = await window.supabaseClient.from('pos_products').update(payload).eq('id', String(p.id)).eq('branch_id', branchId);
            if (error && /column|schema cache/i.test(error.message || '')) {
                await window.supabaseClient.from('pos_products').update({ qty: parseFloat(p.qty) || 0, updated_at: nowIso }).eq('id', String(p.id)).eq('branch_id', branchId);
            }
        } catch (err) {
            console.warn('skmSyncProductsToCloud error:', err);
        }
    }
};

window.toggleProductBundleInputs = function(checked) {
    const box = document.getElementById('pBundleFieldsBox');
    if (box) box.style.display = checked ? 'flex' : 'none';
    if (checked) {
        window.onBundlePartialModeChange();
    }
};

window.onBundlePartialModeChange = function() {
    const mode = document.getElementById('pBundlePartialMode')?.value || 'auto_scale';
    const isStrict = (mode === 'strict');
    const minW = document.getElementById('pBundleMinQtyWrap');
    const rndW = document.getElementById('pBundleRoundWrap');
    const tierW = document.getElementById('pBundleTiersWrap');
    const fixW = document.getElementById('pBundleFixedPctWrap');
    if (minW) minW.style.display = isStrict ? 'none' : 'block';
    if (rndW) rndW.style.display = isStrict ? 'none' : 'block';
    if (tierW) tierW.style.display = (mode === 'tiers') ? 'block' : 'none';
    if (fixW) fixW.style.display = (mode === 'fixed_pct') ? 'block' : 'none';
    window.updateBundleLivePreview();
};

window.updateBundleLivePreview = function() {
    const box = document.getElementById('pBundleLivePreview');
    if (!box) return;
    const enabled = document.getElementById('pBundleEnabled')?.checked;
    if (!enabled) { box.innerHTML = ''; return; }

    const mode = document.getElementById('pBundlePartialMode')?.value || 'auto_scale';
    if (mode === 'strict') {
        box.innerHTML = '🔒 <b>ម៉ូដឈុតពេញ ១០០%៖</b> បើលក់រាយអស់សូម្បីតែ ១ រូប ប៊ូតុងសំណុំនឹងចាក់សោមិនឱ្យម៉ៅទេ។';
        return;
    }

    const rate = parseFloat(document.getElementById('globalExchangeRate')?.value) || window.cartRate || 4000;
    const setQty = Math.max(1, parseInt(document.getElementById('pBundleSetQty')?.value) || 14);
    const bPrice = parseFloat(document.getElementById('pBundlePrice')?.value) || ((parseFloat(document.getElementById('pBundleRiel')?.value) || 0) / rate);
    const minQty = Math.max(2, parseInt(document.getElementById('pBundleMinQty')?.value) || 3);
    const roundStep = parseFloat(document.getElementById('pBundleRoundStep')?.value || '0.5');
    const fixedPct = parseFloat(document.getElementById('pBundleFixedPct')?.value) || 0;
    const tiersRaw = document.getElementById('pBundleTiers')?.value || '10:25, 6:18, 3:10';

    // Gather current variant rows in modal to calculate realistic average unit price
    let varRetailSum = 0, varQtySum = 0;
    document.querySelectorAll('#pVariantRowsContainer .skm-var-row').forEach(row => {
        const u = parseFloat(row.querySelector('.var-price')?.value) || ((parseFloat(row.querySelector('.var-riel')?.value) || 0) / rate);
        const q = Math.max(1, parseInt(row.querySelector('.var-qty')?.value) || 1);
        if (u > 0) { varRetailSum += u * q; varQtySum += q; }
    });
    const avgUnit = varQtySum > 0 ? (varRetailSum / varQtySum) : (bPrice > 0 ? (bPrice / setQty) * 1.3 : 3.0);
    const origFullRetail = varQtySum === setQty ? varRetailSum : (avgUnit * setQty);

    const sampleQtys = [];
    [Math.max(minQty, setQty - 2), Math.round(setQty * 0.65), minQty].forEach(q => {
        if (q < setQty && q >= minQty && !sampleQtys.includes(q)) sampleQtys.push(q);
    });

    const parts = sampleQtys.map(q => {
        const fakeProd = {
            id: '_prev',
            price: avgUnit,
            qty: q,
            variants: [{ vid: 'p', name: 'Sample', price: avgUnit, riel: Math.round(avgUnit * rate), qty: q }],
            bundle: {
                label: 'Preview', price: bPrice, riel: Math.round(bPrice * rate), setQty,
                partialMode: mode, minQty, fixedPct, tiers: tiersRaw, roundStep, origRetailSum: origFullRetail
            }
        };
        const qt = window.skmComputeBundleQuote(fakeProd, [], rate);
        if (!qt || !qt.canBuy) return `<span>សល់ ${q} រូប ➔ លក់រាយ</span>`;
        return `<span style="display:inline-block; background:rgba(16,185,129,0.14); color:#10b981; padding:1px 7px; border-radius:6px; font-weight:800; margin:2px 4px 2px 0;">សល់ ${q} រូប ≈ $${qt.priceUsd.toFixed(2)} (-${qt.effectivePct}%)</span>`;
    });

    const fullBadge = bPrice > 0 ? `<span style="display:inline-block; background:rgba(56,189,248,0.14); color:#38bdf8; padding:1px 7px; border-radius:6px; font-weight:800; margin:2px 4px 2px 0;">ពេញ ${setQty} រូប = $${bPrice.toFixed(2)}</span>` : '';
    box.innerHTML = `<div style="margin-bottom:3px; font-weight:800;">👁️ គំរូតម្លៃម៉ៅពេលសល់ (ប៉ាន់ស្មានតាមតម្លៃមធ្យម $${avgUnit.toFixed(2)}/រូប)៖</div><div>${fullBadge}${parts.join('')}<span style="font-size:10.5px; opacity:0.85;"> • សល់ក្រោម ${minQty} រូប ➔ លក់រាយធម្មតា</span></div>`;
};

window.autoCalcVariantRowRiel = function(priceInput) {
    const row = priceInput && priceInput.closest ? priceInput.closest('.skm-var-row') : null;
    if (!row) return;
    const rielInp = row.querySelector('.var-riel');
    if (!rielInp) return;
    const rate = parseFloat(document.getElementById('globalExchangeRate')?.value) || window.cartRate || 4000;
    const usd = parseFloat(priceInput.value);
    if (!isNaN(usd) && usd >= 0) {
        rielInp.value = usd > 0 ? Math.round(usd * rate) : '';
    }
    window.updateBundleLivePreview();
};

window.autoCalcBundleRiel = function(priceInput) {
    const rielInp = document.getElementById('pBundleRiel');
    if (!rielInp || !priceInput) return;
    const rate = parseFloat(document.getElementById('globalExchangeRate')?.value) || window.cartRate || 4000;
    const usd = parseFloat(priceInput.value);
    if (!isNaN(usd) && usd >= 0) {
        rielInp.value = usd > 0 ? Math.round(usd * rate) : '';
    }
    window.updateBundleLivePreview();
};

window.syncParentQtyFromVariants = function() {
    const rows = document.querySelectorAll('#pVariantRowsContainer .skm-var-row');
    if (!rows || rows.length === 0) return;
    let total = 0;
    rows.forEach(row => {
        const qVal = parseInt(row.querySelector('.var-qty')?.value, 10);
        if (!isNaN(qVal) && qVal > 0) total += qVal;
    });
    const pQtyEl = document.getElementById('pQty');
    if (pQtyEl) pQtyEl.value = total;
    window.updateBundleLivePreview();
};

window.refreshVariantRowIndices = function() {
    const rows = document.querySelectorAll('#pVariantRowsContainer .skm-var-row');
    rows.forEach((row, idx) => {
        const badge = row.querySelector('.var-idx-badge');
        if (badge) badge.textContent = '#' + (idx + 1);
        const upBtn = row.querySelector('.var-btn-up');
        const dnBtn = row.querySelector('.var-btn-down');
        if (upBtn) {
            upBtn.disabled = (idx === 0);
            upBtn.style.opacity = (idx === 0) ? '0.35' : '1';
        }
        if (dnBtn) {
            dnBtn.disabled = (idx === rows.length - 1);
            dnBtn.style.opacity = (idx === rows.length - 1) ? '0.35' : '1';
        }
    });
};

window.moveProductVariantRow = function(btn, dir) {
    const row = btn && btn.closest ? btn.closest('.skm-var-row') : null;
    const container = document.getElementById('pVariantRowsContainer');
    if (!row || !container) return;
    if (dir < 0 && row.previousElementSibling) {
        container.insertBefore(row, row.previousElementSibling);
    } else if (dir > 0 && row.nextElementSibling) {
        container.insertBefore(row.nextElementSibling, row);
    }
    window.refreshVariantRowIndices();
};

window.removeProductVariantRow = function(btn) {
    const row = btn && btn.closest ? btn.closest('.skm-var-row') : null;
    if (row) row.remove();
    window.refreshVariantRowIndices();
    window.syncParentQtyFromVariants();
};

window.addProductVariantRow = function(v = {}, skipQtySync = false) {
    const container = document.getElementById('pVariantRowsContainer');
    if (!container) return;
    const row = document.createElement('div');
    row.className = 'skm-var-row';
    row.dataset.vid = v.vid || window.skmMakeVariantId();
    row.style.cssText = 'display:flex; flex-direction:column; gap:6px; background:rgba(0,0,0,0.05); border:1px solid rgba(236,72,153,0.22); padding:8px; border-radius:10px;';
    const escAttr = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const priceVal = (v.price !== undefined && v.price !== '' && v.price !== null) ? escAttr(v.price) : '';
    const rielVal = (v.riel !== undefined && v.riel !== '' && v.riel !== null) ? escAttr(v.riel) : '';
    const qtyVal = (v.qty !== undefined && v.qty !== '' && v.qty !== null) ? escAttr(v.qty) : '1';

    row.innerHTML = `
        <div style="display:flex; gap:5px; align-items:center;">
            <span class="var-idx-badge" style="font-size:11px; font-weight:800; color:#ec4899; min-width:24px; text-align:center;">#1</span>
            <input type="text" class="form-control var-name" placeholder="ឈ្មោះ (ឧ. #01 Gojo)" value="${escAttr(v.name || '')}" style="flex:1; min-width:0; padding:6px 8px; font-size:13px;">
            <button type="button" class="btn btn-outline var-btn-up" title="ឡើងលើ" style="padding:5px 8px; font-size:11px; min-width:30px;" onclick="window.moveProductVariantRow(this, -1)">▲</button>
            <button type="button" class="btn btn-outline var-btn-down" title="ចុះក្រោម" style="padding:5px 8px; font-size:11px; min-width:30px;" onclick="window.moveProductVariantRow(this, 1)">▼</button>
            <button type="button" class="btn btn-danger" title="លុបជួរនេះ" style="padding:5px 8px; font-size:11px; min-width:30px;" onclick="window.removeProductVariantRow(this)">✕</button>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr 0.72fr; gap:6px; padding-left:29px;">
            <div>
                <label style="font-size:10.5px; color:var(--text-muted); display:block; margin-bottom:2px;">តម្លៃ ($)</label>
                <input type="number" step="0.01" class="form-control var-price" placeholder="0.00" value="${priceVal}" oninput="window.autoCalcVariantRowRiel(this)" style="width:100%; padding:6px 8px; font-size:13px;">
            </div>
            <div>
                <label style="font-size:10.5px; color:var(--text-muted); display:block; margin-bottom:2px;">តម្លៃ (៛)</label>
                <input type="number" class="form-control var-riel" placeholder="0" value="${rielVal}" style="width:100%; padding:6px 8px; font-size:13px;">
            </div>
            <div>
                <label style="font-size:10.5px; color:var(--text-muted); display:block; margin-bottom:2px;">ចំនួន</label>
                <input type="number" min="0" class="form-control var-qty" placeholder="1" value="${qtyVal}" oninput="window.syncParentQtyFromVariants()" style="width:100%; padding:6px 8px; font-size:13px;">
            </div>
        </div>
    `;
    container.appendChild(row);
    window.refreshVariantRowIndices();
    if (!skipQtySync) window.syncParentQtyFromVariants();
};

window.toggleVariantPasteBox = function(forceState) {
    const box = document.getElementById('pVariantPasteBox');
    if (!box) return;
    const show = (typeof forceState === 'boolean') ? forceState : (box.style.display === 'none');
    box.style.display = show ? 'block' : 'none';
    if (show) {
        const ta = document.getElementById('pVariantPasteInput');
        if (ta) setTimeout(() => ta.focus(), 50);
    }
};

window.pullDescToVariantPaste = function() {
    const descEl = document.getElementById('pDesc');
    const ta = document.getElementById('pVariantPasteInput');
    if (!descEl || !ta) return;
    const txt = (descEl.value || '').trim();
    if (!txt) {
        if (typeof window.showToast === 'function') window.showToast('⚠️ ប្រអប់ការពណ៌នាទទេ — សូម Paste អត្ថបទផ្ទាល់!', true);
        return;
    }
    ta.value = txt;
    window.parseAndApplyVariantText(false);
};

window.skmNormalizeKhmerDigits = function(str) {
    const map = { '០':'0','១':'1','២':'2','៣':'3','៤':'4','៥':'5','៦':'6','៧':'7','៨':'8','៩':'9' };
    return String(str == null ? '' : str).replace(/[០-៩]/g, ch => map[ch] || ch);
};

window.parseVariantBulkText = function(rawText) {
    const rate = parseFloat(document.getElementById('globalExchangeRate')?.value) || window.cartRate || 4000;
    const lines = String(rawText || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const variants = [];
    let bundle = null;

    const isRetailSummaryLine = (s) => /(តម្លៃលក់រាយសរុប|តម្លៃរាយសរុប|សរុបលក់រាយ|លក់រាយសរុប|តម្លៃសរុបរាយ|retail\s*total|sub\s*total)/i.test(s);
    const isBundleLine = (s) => /(យកទាំងអស់|ទាំងអស់|ទាំងសំណុំ|តម្លៃសំណុំ|ឈុតទាំងអស់|bundle|full\s*set|take\s*all)/i.test(s);

    lines.forEach(origLine => {
        const normLine = window.skmNormalizeKhmerDigits(origLine);
        if (isRetailSummaryLine(normLine)) return;

        let usd = 0;
        const usdM = normLine.match(/\$\s*([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)|([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)\s*(?:\$|usd)/i);
        if (usdM) {
            usd = parseFloat((usdM[1] || usdM[2] || '0').replace(/,/g, '')) || 0;
        }

        let riel = 0;
        const rielM = normLine.match(/([0-9]+(?:,[0-9]{3})*)\s*(?:៛|រៀល|khr)/i);
        if (rielM) {
            riel = parseFloat((rielM[1] || '0').replace(/,/g, '')) || 0;
        }

        if (usd <= 0 && riel <= 0) return;

        if (usd > 0 && riel <= 0) riel = Math.round(usd * rate);
        if (riel > 0 && usd <= 0) usd = Number((riel / rate).toFixed(2));

        if (isBundleLine(normLine)) {
            let labelPart = origLine.split(/[:：]/)[0].trim();
            labelPart = labelPart.replace(/^[•\-*▪–—]+\s*/, '').replace(/^តម្លៃ\s*/i, '').trim() || 'យកទាំងអស់';
            let setQty = 0;
            const qtyM = window.skmNormalizeKhmerDigits(labelPart).match(/(\d+)\s*(?:រូប|តួ|ឈុត|គ្រាប់|ដប|ប្រអប់|pcs|items|figures)?/i);
            if (qtyM) setQty = parseInt(qtyM[1], 10) || 0;
            bundle = { label: labelPart, price: usd, riel: Math.round(riel), setQty: setQty };
            return;
        }

        let leftPart = origLine;
        const colonIdx = origLine.search(/[:：]/);
        if (colonIdx !== -1) {
            leftPart = origLine.slice(0, colonIdx);
        } else {
            leftPart = origLine
                .replace(/\$\s*[0-9០-៩,]+(?:\.[0-9០-៩]+)?/g, '')
                .replace(/[0-9០-៩,]+(?:\.[0-9០-៩]+)?\s*(?:\$|usd)/gi, '')
                .replace(/\(?\s*[0-9០-៩,]+\s*(?:៛|រៀល|khr)\s*\)?/gi, '');
        }

        leftPart = leftPart.replace(/^[•\-*▪–—]+\s*/, '').trim();

        let qty = 1;
        const normLeft = window.skmNormalizeKhmerDigits(leftPart);
        const qtyPatterns = [
            /\(\s*(?:មាន|qty|x|×)?\s*(\d+)\s*(?:រូប|តួ|គ្រាប់|pcs)?\s*\)/i,
            /(?:មាន|qty|x|×)\s*(\d+)\s*$/i
        ];
        for (const pat of qtyPatterns) {
            const qm = normLeft.match(pat);
            if (qm && qm[1]) {
                qty = Math.max(1, parseInt(qm[1], 10) || 1);
                break;
            }
        }
        let cleanName = leftPart
            .replace(/\(\s*(?:មាន|qty|x|×)?\s*[0-9០-៩]+\s*(?:រូប|តួ|គ្រាប់|pcs)?\s*\)/gi, '')
            .replace(/\s+(?:x|×)[0-9០-៩]+\s*$/i, '')
            .trim();

        variants.push({
            vid: window.skmMakeVariantId(),
            name: cleanName || ('ជម្រើស ' + (variants.length + 1)),
            price: usd,
            riel: Math.round(riel),
            qty: qty
        });
    });

    if (bundle && (!bundle.setQty || bundle.setQty <= 0)) {
        const sumVarQty = variants.reduce((acc, v) => acc + (parseInt(v.qty) || 1), 0);
        bundle.setQty = Math.max(1, sumVarQty || 14);
    }

    return { variants, bundle };
};

window.parseAndApplyVariantText = function(appendMode = false) {
    const ta = document.getElementById('pVariantPasteInput');
    const raw = ta ? ta.value.trim() : '';
    if (!raw) {
        if (typeof window.showToast === 'function') window.showToast('⚠️ សូម Paste បញ្ជីតម្លៃចូលប្រអប់ជាមុនសិន!', true);
        return;
    }

    const parsed = window.parseVariantBulkText(raw);
    if (parsed.variants.length === 0 && !parsed.bundle) {
        if (typeof window.showToast === 'function') window.showToast('⚠️ រកមិនឃើញបន្ទាត់តម្លៃ ($ ឬ ៛) ទេ — សូមពិនិត្យទម្រង់អត្ថបទ!', true);
        return;
    }

    const container = document.getElementById('pVariantRowsContainer');
    if (container && !appendMode) {
        container.innerHTML = '';
    }
    parsed.variants.forEach(v => window.addProductVariantRow(v, true));
    window.syncParentQtyFromVariants();

    if (parsed.bundle) {
        const chk = document.getElementById('pBundleEnabled');
        if (chk) {
            chk.checked = true;
            window.toggleProductBundleInputs(true);
        }
        if (document.getElementById('pBundleLabel')) document.getElementById('pBundleLabel').value = parsed.bundle.label || 'យកទាំងអស់';
        if (document.getElementById('pBundlePrice')) document.getElementById('pBundlePrice').value = parsed.bundle.price;
        if (document.getElementById('pBundleRiel')) document.getElementById('pBundleRiel').value = parsed.bundle.riel;
        if (document.getElementById('pBundleSetQty')) document.getElementById('pBundleSetQty').value = parsed.bundle.setQty || 14;
    }

    window.toggleVariantPasteBox(false);
    if (typeof window.showToast === 'function') {
        window.showToast(`✅ បំបែកបាន ${parsed.variants.length} ជម្រើស${parsed.bundle ? ' + សំណុំ Bundle' : ''} — បូកស្តុកមេអូតូរួចរាល់!`);
    }
};

window.populateVariantBundleModal = function(prod = null) {
    const section = document.getElementById('pVariantsBundleSection');
    if (!section) return;
    if (!window.isVariantSetsFeatureEnabled()) {
        section.style.display = 'none';
        return;
    }
    section.style.display = 'block';
    window.toggleVariantPasteBox(false);
    const pasteTa = document.getElementById('pVariantPasteInput');
    if (pasteTa) pasteTa.value = '';

    const container = document.getElementById('pVariantRowsContainer');
    if (container) container.innerHTML = '';

    const vars = (prod && Array.isArray(prod.variants)) ? prod.variants : [];
    vars.forEach(v => window.addProductVariantRow(v, true));

    const b = (prod && prod.bundle && typeof prod.bundle === 'object') ? prod.bundle : null;
    const chk = document.getElementById('pBundleEnabled');
    if (chk) {
        chk.checked = Boolean(b);
        window.toggleProductBundleInputs(Boolean(b));
    }
    if (document.getElementById('pBundleLabel')) document.getElementById('pBundleLabel').value = b?.label || '';
    if (document.getElementById('pBundlePrice')) document.getElementById('pBundlePrice').value = (b && b.price !== undefined) ? b.price : '';
    if (document.getElementById('pBundleRiel')) document.getElementById('pBundleRiel').value = (b && b.riel !== undefined) ? b.riel : '';
    if (document.getElementById('pBundleSetQty')) document.getElementById('pBundleSetQty').value = b?.setQty || 14;
    if (document.getElementById('pBundlePartialMode')) document.getElementById('pBundlePartialMode').value = b?.partialMode || 'auto_scale';
    if (document.getElementById('pBundleMinQty')) document.getElementById('pBundleMinQty').value = b?.minQty || 3;
    if (document.getElementById('pBundleFixedPct')) document.getElementById('pBundleFixedPct').value = (b && b.fixedPct !== undefined) ? b.fixedPct : 20;
    if (document.getElementById('pBundleTiers')) document.getElementById('pBundleTiers').value = b?.tiers || '10:25, 6:18, 3:10';
    if (document.getElementById('pBundleRoundStep')) document.getElementById('pBundleRoundStep').value = (b && b.roundStep !== undefined) ? String(b.roundStep) : '0.5';
    window.onBundlePartialModeChange();
};

window.collectVariantBundleFromModal = function(existingProd = null) {
    if (!window.isVariantSetsFeatureEnabled()) {
        return {
            variants: (existingProd && Array.isArray(existingProd.variants)) ? existingProd.variants : [],
            bundle: (existingProd && existingProd.bundle && typeof existingProd.bundle === 'object') ? existingProd.bundle : null
        };
    }
    const rate = parseFloat(document.getElementById('globalExchangeRate')?.value) || window.cartRate || 4000;
    const variants = [];
    document.querySelectorAll('#pVariantRowsContainer .skm-var-row').forEach(row => {
        const vid = row.dataset.vid || window.skmMakeVariantId();
        const name = (row.querySelector('.var-name')?.value || '').trim();
        const price = parseFloat(row.querySelector('.var-price')?.value) || 0;
        const riel = parseFloat(row.querySelector('.var-riel')?.value) || 0;
        const qtyRaw = row.querySelector('.var-qty')?.value;
        const qty = (qtyRaw === '' || qtyRaw === undefined) ? 1 : Math.max(0, parseInt(qtyRaw) || 0);
        if (name || price > 0 || riel > 0) {
            variants.push({ vid, name: name || 'Variant', price, riel, qty });
        }
    });

    let bundle = null;
    if (document.getElementById('pBundleEnabled')?.checked) {
        const label = (document.getElementById('pBundleLabel')?.value || '').trim() || 'យកទាំងអស់';
        const price = parseFloat(document.getElementById('pBundlePrice')?.value) || 0;
        const riel = parseFloat(document.getElementById('pBundleRiel')?.value) || 0;
        const setQty = Math.max(1, parseInt(document.getElementById('pBundleSetQty')?.value) || 14);
        const partialMode = document.getElementById('pBundlePartialMode')?.value || 'auto_scale';
        const minQty = Math.max(2, parseInt(document.getElementById('pBundleMinQty')?.value) || 3);
        const fixedPct = Math.max(0, Math.min(90, parseFloat(document.getElementById('pBundleFixedPct')?.value) || 0));
        const tiers = (document.getElementById('pBundleTiers')?.value || '10:25, 6:18, 3:10').trim();
        const roundStepRaw = document.getElementById('pBundleRoundStep')?.value;
        const roundStep = (roundStepRaw === '' || roundStepRaw === undefined) ? 0.5 : Math.max(0, parseFloat(roundStepRaw));

        // Preserve or compute origRetailSum when full set is stocked so auto_scale stays accurate even after partial sales
        let origRetailSum = (existingProd && existingProd.bundle && parseFloat(existingProd.bundle.origRetailSum) > 0)
            ? parseFloat(existingProd.bundle.origRetailSum) : 0;
        const totalVarQty = variants.reduce((s, v) => s + (parseInt(v.qty) || 0), 0);
        if (variants.length > 0 && totalVarQty >= setQty) {
            const sumAll = variants.reduce((s, v) => s + ((parseFloat(v.price) > 0 ? parseFloat(v.price) : ((parseFloat(v.riel) || 0) / rate)) * (parseInt(v.qty) || 0)), 0);
            origRetailSum = Number(((sumAll / totalVarQty) * setQty).toFixed(2));
        }

        if (price > 0 || riel > 0) {
            bundle = { label, price, riel, setQty, partialMode, minQty, fixedPct, tiers, roundStep, origRetailSum };
        }
    }
    return { variants, bundle };
};

// អថេរសម្រាប់កំណត់ការបែងចែកទំព័រ (Pagination)
window.invCurrentPage = 1;
window.invItemsPerPage = 20; // លំនាំដើមបង្ហាញ ២០ ក្នុងមួយទំព័រ

window.changeItemsPerPage = function(val) {
    window.invItemsPerPage = val === 'all' ? 'all' : parseInt(val);
    window.invCurrentPage = 1; // ត្រឡប់ទៅទំព័រទី១វិញពេលប្តូរចំនួន
    window.renderInventory();
};

window.changeInvPage = function(page) {
    window.invCurrentPage = page;
    window.renderInventory();
    // អូសត្រឡប់ទៅលើវិញស្វ័យប្រវត្តិពេលប្តូរទំព័រ
    const container = document.getElementById('mainScroller');
    if(container) container.scrollTo({top: 0, behavior: 'smooth'});
};

window.setInventoryView = function(mode, skipRender = false) { 
    const safeMode = (mode === 'compact' || mode === 'list') ? mode : 'grid';
    window.currentInventoryView = safeMode; 
    localStorage.setItem(window.getBranchKey('inv_view_mode'), safeMode); 
    const btnGrid = document.getElementById('btnGridView'); 
    const btnCompact = document.getElementById('btnCompactView'); 
    const btnList = document.getElementById('btnListView'); 
    [
        [btnGrid, safeMode === 'grid'],
        [btnCompact, safeMode === 'compact'],
        [btnList, safeMode === 'list']
    ].forEach(([btn, active]) => {
        if (!btn) return;
        btn.style.background = active ? 'var(--primary)' : 'transparent';
        btn.style.color = active ? '#fff' : 'var(--text-main)';
    });
    if (!skipRender) window.renderInventory(); 
};

window.renderInventory = function() {
    const container = document.getElementById('productGridContainer');
    const d = getInvI18n(); 
    const pageContainer = document.getElementById('inventoryPagination');
    if(!container) return;
    try {
        const searchInputEl = document.getElementById('searchInput'); const search = searchInputEl ? searchInputEl.value.toLowerCase() : ''; 
        const filterCatEl = document.getElementById('filterCategory'); const cat = filterCatEl ? filterCatEl.value : 'all'; 
        let filterStatusEl = document.getElementById('filterStatus'); const status = filterStatusEl ? filterStatusEl.value : 'all'; 
        let sortInventoryEl = document.getElementById('sortInventory'); const sort = sortInventoryEl ? sortInventoryEl.value : 'newest';
        
        let oldFilters = []; let activeFilterIndex = -1;
        if (window.currentInventoryView === 'list' && document.getElementById('mainInventoryTable')) { 
            document.querySelectorAll('#mainInventoryTable thead .col-filter').forEach((inp, idx) => { 
                oldFilters.push(inp.value); 
                if (document.activeElement === inp) activeFilterIndex = idx; 
            }); 
        }
        
        let filtered = window.inventory.filter(p => {
            if(!p) return false;
            const descText = p.description || p.desc || '';
            return (p.name?String(p.name).toLowerCase():'').includes(search) || 
                   (p.customId?String(p.customId).toLowerCase():'').includes(search) || 
                   String(descText).toLowerCase().includes(search) || 
                   (p.id?String(p.id).toLowerCase():'').includes(search) ||
                   (search && typeof window.skmMatchesVariantSearch === 'function' && window.skmMatchesVariantSearch(p, search));
        });
        
        if(cat !== 'all') filtered = filtered.filter(p => p && p.category === cat); 
        if(status === 'in_stock') filtered = filtered.filter(p => p && parseFloat(p.qty) > 0); 
        else if(status === 'out_stock') filtered = filtered.filter(p => p && parseFloat(p.qty) <= 0);
        
        if(sort === 'qty_asc') filtered.sort((a,b) => { if(!a) return 1; if(!b) return -1; return (parseFloat(a.qty)||0) - (parseFloat(b.qty)||0); }); 
        else if(sort === 'qty_desc') filtered.sort((a,b) => { if(!a) return 1; if(!b) return -1; return (parseFloat(b.qty)||0) - (parseFloat(a.qty)||0); }); 
        else filtered.sort((a,b) => { if(!a) return 1; if(!b) return -1; return String(b.id || '').localeCompare(String(a.id || '')); });
        
        if (filtered.length === 0) { 
            container.innerHTML = `<div style="text-align:center; padding:40px; color:var(--text-muted); background:var(--bg-card); border-radius:12px; border:1px solid var(--border);">${d.noInvData || 'មិនមានទិន្នន័យ'}</div>`; 
            if(pageContainer) pageContainer.innerHTML = '';
            return; 
        }

        let totalItems = filtered.length;
        let totalPages = 1;
        let displayItems = filtered;

        if (window.invItemsPerPage !== 'all') {
            totalPages = Math.ceil(totalItems / window.invItemsPerPage) || 1;
            if (window.invCurrentPage > totalPages) window.invCurrentPage = totalPages;
            if (window.invCurrentPage < 1) window.invCurrentPage = 1;
            let startIndex = (window.invCurrentPage - 1) * window.invItemsPerPage;
            let endIndex = startIndex + window.invItemsPerPage;
            displayItems = filtered.slice(startIndex, endIndex); 
        }

        const showCost = window.sysSettings.cost && (window.currentRole === 'admin' || window.currentRole === 'manager'); 
        let enableEdit = (window.currentRole === 'admin' || window.currentRole === 'manager');
        
        if (window.currentInventoryView === 'grid' || window.currentInventoryView === 'compact') {
            const isCompact = (window.currentInventoryView === 'compact');
            let finalHtml = `<div class="product-grid${isCompact ? ' inv-compact-grid' : ''}">`;
            displayItems.forEach(p => {
                if(!p) return;
                let pQty = parseFloat(p.qty) || 0; 
                let sCol = pQty <= 0 ? 'var(--danger)' : (pQty <= 5 ? 'var(--warning)' : 'var(--success)'); 
                let img = p.image ? p.image : 'https://placehold.co/400x300/1e293b/475569?text=No+Image'; 
                let pDisp = window.skmFormatProductDisplayPrice(p);
                let rielStr = pDisp.rielText ? `<span style="font-size:var(--fs-11); color:var(--text-muted);">| ${pDisp.rielText}</span>` : '';
                let conditionBadge = (window.sysSettings.condition && p.condition) ? `<span style="font-size:10px; background:rgba(255,255,255,0.12); padding:1px 5px; border-radius:4px; margin-left:4px;">${p.condition}</span>` : '';
                let expFmt = (window.sysSettings.expiry && p.expiry) ? (window.formatDateDMY ? window.formatDateDMY(p.expiry) : p.expiry) : '';
                let varBadge = (window.isVariantSetsFeatureEnabled() && ((Array.isArray(p.variants) && p.variants.length) || p.bundle)) ? `<div style="font-size:11px; color:#ec4899; font-weight:bold; margin-top:2px;">🎭 ${p.variants?.length || 0} ជម្រើស${p.bundle ? ` • សំណុំ $${Number(p.bundle.price||0).toFixed(2).replace(/\.00$/,'')}` : ''}</div>` : '';

                if (isCompact) {
                    let compactExpiry = expFmt ? `<div class="inv-c-exp">📅 ${expFmt}</div>` : '';
                    let compactCost = showCost ? `<span class="inv-c-cost">${window.fMoney(p.cost)}</span>` : '';
                    let compactActions = enableEdit
                        ? `<div class="inv-c-acts"><button class="btn btn-outline inv-c-btn" onclick="window.editProduct('${p.id}')" title="${d.btnEdit || 'កែប្រែ'}">✏️</button><button class="btn btn-danger inv-c-btn" onclick="window.deleteProduct('${p.id}')" title="${d.btnDelete || 'លុប'}">🗑️</button></div>`
                        : '';
                    finalHtml += `<div class="product-card inv-compact-card">
                        <div class="media-container" onclick="if(window.openImageZoom) window.openImageZoom(this.querySelector('img').src)" style="cursor:zoom-in;">
                            ${p.category ? `<div class="badge-cat">${p.category}</div>` : ''}
                            <img src="${img}" alt="Product" loading="lazy" onerror="this.onerror=null;this.src=window.SKM_IMG_FALLBACK;">
                        </div>
                        <div class="product-info">
                            <div class="p-title" title="${String(p.name || '').replace(/"/g, '&quot;')}">${p.name} ${conditionBadge}</div>
                            <div class="inv-c-code">${p.customId || p.id}</div>
                            <div class="inv-c-prices">
                                <span class="p-price">${pDisp.usdText}</span>
                                ${compactCost}
                            </div>
                            ${varBadge}${compactExpiry}
                            <div class="inv-c-foot">
                                <div class="qty-control" style="border-color:${sCol}">
                                    <button class="qty-btn" onclick="window.updateQty('${p.id}', -1)">-</button>
                                    <span class="qty-val" style="color:${sCol}">${pQty}</span>
                                    <button class="qty-btn" onclick="window.updateQty('${p.id}', 1)">+</button>
                                </div>
                                ${compactActions}
                            </div>
                        </div>
                    </div>`;
                } else {
                    let actionBtns = enableEdit ? `<div class="card-actions"><button class="btn btn-outline" onclick="window.editProduct('${p.id}')">${d.btnEdit || '✏️ កែប្រែ'}</button><button class="btn btn-danger" onclick="window.deleteProduct('${p.id}')">🗑️</button></div>` : ''; 
                    let expiryBadge = expFmt ? `<div style="font-size:11px; color:var(--warning); margin-top:2px;">📅 ផុតកំណត់: ${expFmt}</div>` : '';
                    finalHtml += `<div class="product-card"><div class="media-container" onclick="if(window.openImageZoom) window.openImageZoom(this.querySelector('img').src)" style="cursor:zoom-in;">${p.category?`<div class="badge-cat">${p.category}</div>`:''}<img src="${img}" alt="Product" loading="lazy" onerror="this.onerror=null;this.src=window.SKM_IMG_FALLBACK;"></div><div class="product-info"><div class="p-title">${p.name} ${conditionBadge}</div><div style="font-size: var(--fs-11); color: var(--primary); margin-bottom: 4px; font-family: monospace;">Barcode: ${p.customId||p.id}</div><div style="font-size: var(--fs-12); color: var(--text-muted); margin-bottom: 8px; line-height: 1.3; flex-grow: 1;">${p.description || p.desc || d.noDesc || 'មិនមានការពណ៌នា'}</div><div class="p-finances"><div style="display:${showCost ? 'block':'none'}">ដើម: <span class="p-cost">${window.fMoney(p.cost)}</span></div><div>${d.lblSellShort || 'លក់:'} <span class="p-price">${pDisp.usdText} ${rielStr} <small style="color:var(--text-muted); font-size:var(--fs-11);">/ ${p.unit||'ឯកតា'}</small></span></div></div>${varBadge}${expiryBadge}<div class="qty-control" style="border-color:${sCol}"><button class="qty-btn" onclick="window.updateQty('${p.id}', -1)">-</button><span class="qty-val" style="color:${sCol}">${pQty} <small style="font-size:var(--fs-11);">${p.unit||'ឯកតា'}</small></span><button class="qty-btn" onclick="window.updateQty('${p.id}', 1)">+</button></div>${actionBtns}</div></div>`;
                }
            });
            finalHtml += `</div>`; 
            container.innerHTML = finalHtml;
        } else {
            let tableHTML = `<div class="table-responsive"><table id="mainInventoryTable"><thead><tr class="header-row"><th style="width: 60px;">${d.thImg || 'រូបភាព'}</th><th onclick="if(window.sortTable) window.sortTable('mainInventoryTable', 1)">${d.thNameCode || 'ឈ្មោះទំនិញ / Barcode'} <span>⬍</span></th><th onclick="if(window.sortTable) window.sortTable('mainInventoryTable', 2)">${d.thCategory || 'ប្រភេទ'} <span>⬍</span></th><th onclick="if(window.sortTable) window.sortTable('mainInventoryTable', 3, 'number')">${d.thPrice || 'តម្លៃលក់'} <span>⬍</span></th><th style="text-align:center;" onclick="if(window.sortTable) window.sortTable('mainInventoryTable', 4, 'number')">${d.thStock || 'ស្តុកនៅសល់'} <span>⬍</span></th>${window.sysSettings.expiry?`<th>${d.thExpiry || 'កាលបរិច្ឆេទផុតកំណត់'}</th>`:''}${enableEdit ? `<th style="text-align:center;">${d.thAction || 'សកម្មភាព'}</th>` : ''}</tr><tr class="filter-row"><th></th><th><input type="text" class="col-filter" onkeyup="if(window.filterTable) window.filterTable('mainInventoryTable')" placeholder="${d.tblSearchPlh || 'ស្វែងរក...'}"></th><th><input type="text" class="col-filter" onkeyup="if(window.filterTable) window.filterTable('mainInventoryTable')" placeholder="${d.tblSearchPlh || 'ស្វែងរក...'}"></th><th><input type="text" class="col-filter" onkeyup="if(window.filterTable) window.filterTable('mainInventoryTable')" placeholder="${d.tblSearchPlh || 'ស្វែងរក...'}"></th><th><input type="text" class="col-filter" onkeyup="if(window.filterTable) window.filterTable('mainInventoryTable')" placeholder="${d.tblSearchPlh || 'ស្វែងរក...'}"></th>${window.sysSettings.expiry?'<th></th>':''}${enableEdit ? '<th></th>' : ''}</tr></thead><tbody>`;
            displayItems.forEach(p => { 
                if(!p) return;
                let pQty = parseFloat(p.qty) || 0; 
                let sCol = pQty <= 0 ? 'var(--danger)' : (pQty <= 5 ? 'var(--warning)' : 'var(--success)'); 
                let img = p.image ? p.image : 'https://placehold.co/100x100/1e293b/475569?text=IMG'; 
                let actCol = enableEdit ? `<td style="text-align:center;"><div style="display: flex; gap: 5px; justify-content:center;"><button class="btn btn-outline" style="padding:6px 10px;" onclick="window.editProduct('${p.id}')">✏️</button><button class="btn-danger" style="border:none; padding:6px 10px; border-radius:6px; cursor:pointer;" onclick="window.deleteProduct('${p.id}')">🗑️</button></div></td>` : ''; 
                let pDispL = window.skmFormatProductDisplayPrice(p);
                let rielHtml = pDispL.rielText ? `<br><span style="font-size:var(--fs-11); color:var(--text-muted);">${pDispL.rielText}</span>` : '';
                let safeName = p.name ? String(p.name).replace(/"/g, '&quot;') : '';
                let conditionBadge = (window.sysSettings.condition && p.condition) ? `<span style="font-size:11px; background:rgba(128,128,128,0.1); padding:2px 4px; border-radius:4px; margin-left:4px;">${p.condition}</span>` : '';
                let listVarBadge = (window.isVariantSetsFeatureEnabled() && ((Array.isArray(p.variants) && p.variants.length) || p.bundle)) ? `<div style="font-size:11px; color:#ec4899; font-weight:bold; margin-top:2px;">🎭 ${p.variants?.length || 0} ជម្រើស${p.bundle ? ` • សំណុំ $${Number(p.bundle.price||0).toFixed(2).replace(/\.00$/,'')}` : ''}</div>` : '';
                let expiryTD = '';
                if(window.sysSettings.expiry) {
                    expiryTD = `<td>${p.expiry ? (window.formatDateDMY ? window.formatDateDMY(p.expiry) : p.expiry) : '<span style="color:var(--text-muted); font-size:11px;">មិនមាន</span>'}</td>`;
                }
                
                tableHTML += `<tr data-id="${p.id}"><td><img src="${img}" loading="lazy" onerror="this.onerror=null;this.src=window.SKM_IMG_FALLBACK;" style="width: 45px; height: 45px; object-fit: cover; border-radius: 6px; border:1px solid var(--border);"></td><td data-sort="${safeName}"><div style="font-weight: bold; font-size:var(--fs-15); color:var(--text-main); margin-bottom: 2px;">${p.name} ${conditionBadge}</div><div style="font-size:var(--fs-11); color:var(--primary); font-family:monospace;">Barcode: ${p.customId||p.id}</div>${listVarBadge}</td><td data-sort="${p.category||'-'}"><span class="badge-cat" style="position:static; display:inline-block; font-size:var(--fs-11); padding:4px 8px;">${p.category||'-'}</span></td><td data-sort="${p.price}"><div class="p-price" style="font-size:var(--fs-15);">${pDispL.usdText} ${rielHtml}</div><div class="p-cost" style="font-size:var(--fs-11); margin-top:2px; display:${showCost ? 'block':'none'}">${d.lblCostShort || 'ដើម:'} ${window.fMoney(p.cost)}</div></td><td data-sort="${pQty}" style="text-align:center;"><div class="qty-control" style="border-color:${sCol}; margin: 0 auto; padding: 2px 5px;"><button class="qty-btn" onclick="window.updateQty('${p.id}', -1)" style="width:20px; height:20px; font-size:var(--fs-16);">-</button><span class="qty-val" style="color:${sCol}; min-width:25px;">${pQty}</span><button class="qty-btn" onclick="window.updateQty('${p.id}', 1)" style="width:20px; height:20px; font-size:var(--fs-16);">+</button></div><div style="font-size:var(--fs-11); color:var(--text-muted); margin-top:3px;">${p.unit||'ឯកតា'}</div></td>${expiryTD}${actCol}</tr>`; 
            });
            tableHTML += `</tbody></table></div>`; 
            container.innerHTML = tableHTML;
            let newFilters = document.querySelectorAll('#mainInventoryTable thead .col-filter'); 
            newFilters.forEach((inp, idx) => { 
                if(oldFilters[idx]) inp.value = oldFilters[idx]; 
                if(idx === activeFilterIndex) setTimeout(() => inp.focus(), 10); 
            }); 
            if(typeof window.filterTable === 'function') setTimeout(() => window.filterTable('mainInventoryTable'), 50);
        }

        if (pageContainer) {
            if (window.invItemsPerPage === 'all' || totalItems <= window.invItemsPerPage) {
                pageContainer.innerHTML = ''; 
            } else {
                let pageHtml = `<button class="btn btn-outline" ${window.invCurrentPage === 1 ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : `onclick="window.changeInvPage(${window.invCurrentPage - 1})"`}>${d.btnPrevPage || '◀ មុន'}</button>`;
                pageHtml += `<span style="font-weight:bold; font-size:var(--fs-14);">${d.lblPage || 'ទំព័រ'} ${window.invCurrentPage} ${d.lblOf || 'នៃ'} ${totalPages} <small style="color:var(--text-muted); font-weight:normal;">(${d.lblTotalCount || 'សរុប'} ${totalItems})</small></span>`;
                pageHtml += `<button class="btn btn-outline" ${window.invCurrentPage === totalPages ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : `onclick="window.changeInvPage(${window.invCurrentPage + 1})"`}>${d.btnNextPage || 'បន្ទាប់ ▶'}</button>`;
                pageContainer.innerHTML = pageHtml;
            }
        }
    } catch(err) { 
        container.innerHTML = `<div style="text-align:center; padding:40px; color:var(--danger);">Error Inventory: ${err.message}</div>`; 
    }
};

window.updateQty = async function(id, change) { 
    const item = window.inventory.find(p => p && String(p.id) === String(id)); 
    if(item) {
        if (window.isVariantSetsFeatureEnabled() && Array.isArray(item.variants) && item.variants.length > 0) {
            if (typeof window.showToast === 'function') {
                window.showToast('🎭 ទំនិញនេះមានជម្រើសតាមរូប — សូមកែចំនួនស្តុកតាមរូបនីមួយៗក្នុងផ្ទាំងកែប្រែ!', true);
            }
            if ((window.currentRole === 'admin' || window.currentRole === 'manager') && typeof window.editProduct === 'function') {
                window.editProduct(item.id);
            }
            return;
        }

        let old = parseInt(item.qty)||0; 
        item.qty = Math.max(0, old + change); 
        let diff = item.qty - old; 
        if(diff !== 0) { 
            const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
            const branchKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${branchId}_inv_pro`;
            localStorage.setItem(branchKey, JSON.stringify(window.inventory));

            window.logAction(diff > 0 ? 'add' : 'update', item.name, Math.abs(diff), diff > 0 ? 'បន្ថែមស្តុក' : 'ដកស្តុកចេញ', window.activeUser); 
            window.renderInventory();
            if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();

            if (window.supabaseClient && navigator.onLine) {
                try {
                    const { error } = await window.supabaseClient.from('pos_products').upsert({
                        id: String(item.id),
                        branch_id: branchId,
                        name: item.name,
                        category: item.category || '',
                        cost: parseFloat(item.cost) || 0,
                        price: parseFloat(item.price) || 0,
                        riel: parseFloat(item.riel) || 0,
                        qty: item.qty,
                        unit: item.unit || '',
                        condition: item.condition || '',
                        expiry: item.expiry || '',
                        image: item.image || '',
                        description: item.description || item.desc || '',
                        custom_id: item.customId || item.id,
                        updated_at: new Date().toISOString()
                    }, { onConflict: 'id' });
                    if (error) console.error("Supabase Qty Sync Error:", error);
                } catch (err) {
                    console.error("Failed to sync qty to cloud:", err);
                }
            }

            if (typeof window.touchCloudSync === 'function') await window.touchCloudSync(); else if (typeof window.saveData === 'function') await window.saveData(window.userAccounts); 
        } 
    } 
};

window.generateProductBarcode = function() { 
    document.getElementById('pCustomId').value = 'SKM' + Math.floor(100000 + Math.random() * 900000); 
};

window.openProductModal = function() { 
    if(window.currentRole !== 'admin' && window.currentRole !== 'manager') {
        if(typeof window.ksMsg === 'function') window.ksMsg('គ្មានសិទ្ធិ!', 'បរាជ័យ', true);
        return;
    } 
    document.getElementById('pId').value = ''; 
    document.getElementById('pName').value = ''; 
    document.getElementById('pCategory').value = ''; 
    document.getElementById('pCost').value = ''; 
    document.getElementById('pPrice').value = ''; 
    document.getElementById('pUnit').value = ''; 
    document.getElementById('pQty').value = '0'; 
    document.getElementById('pDesc').value = ''; 
    document.getElementById('pImage').value = ''; 
    document.getElementById('pCustomId').value = 'SKM' + Math.floor(100000 + Math.random() * 900000);
    if(document.getElementById('pRiel')) document.getElementById('pRiel').value = ''; 
    window.updateImagePreview(''); 
    document.getElementById('modalTitle').innerText = 'បន្ថែមទំនិញថ្មី'; 
    
    const condContainer = document.getElementById('pConditionContainer');
    const condSelect = document.getElementById('pCondition');
    if (window.sysSettings && window.sysSettings.condition) {
        if(condContainer) condContainer.style.display = 'block';
        let opts = `<option value="">-- ជ្រើសរើស --</option>`;
        let cList = (window.sysSettings.conditionList || '').split(',');
        cList.forEach(c => {
            if (c.trim()) opts += `<option value="${c.trim()}">${c.trim()}</option>`;
        });
        if(condSelect) { condSelect.innerHTML = opts; condSelect.value = ''; }
    } else {
        if(condContainer) condContainer.style.display = 'none';
        if(condSelect) condSelect.value = '';
    }

    const expiryContainer = document.getElementById('pExpiryContainer');
    if (window.sysSettings && window.sysSettings.expiry) {
        if(expiryContainer) expiryContainer.style.display = 'block';
        if(document.getElementById('pExpiry')) document.getElementById('pExpiry').value = '';
    } else {
        if(expiryContainer) expiryContainer.style.display = 'none';
        if(document.getElementById('pExpiry')) document.getElementById('pExpiry').value = '';
    }

    if (typeof window.populateVariantBundleModal === 'function') window.populateVariantBundleModal(null);
    if (typeof window.updateCategories === 'function') window.updateCategories();
    document.getElementById('productModal').style.display = 'flex'; 
};

window.closeModal = function() { 
    document.getElementById('productModal').style.display = 'none'; 
};

window.updateImagePreview = function(src) { 
    const previewBox = document.getElementById('imagePreviewBox'); 
    if(!previewBox) return;
    if (src && src.trim() !== '') { 
        previewBox.src = src; 
        previewBox.style.display = 'block'; 
    } else { 
        previewBox.src = ''; 
        previewBox.style.display = 'none'; 
    } 
};

window.handleImage = function(e) { 
    const file = e.target.files[0]; if(!file) return; 
    if (typeof window.showToast === 'function') window.showToast('⏳ កំពុងបង្ហាប់ និងផ្ទុករូបភាពទំនិញ...');
    const reader = new FileReader(); 
    reader.onload = (ev) => { 
        const img = new Image(); 
        img.onload = async () => { 
            const canvas = document.createElement('canvas');
            const max = (window.sysSettings?.proFeatures?.mobileSpeedSuite === true) ? 360 : 480;
            let w = img.width, h = img.height; 
            if(w>h) { if(w>max) { h = Math.round(h * (max/w)); w = max; } } else { if(h>max) { w = Math.round(w * (max/h)); h = max; } } 
            canvas.width = w; canvas.height = h; 
            const ctx = canvas.getContext('2d'); 
            ctx.clearRect(0, 0, w, h); 
            ctx.drawImage(img, 0, 0, w, h); 

            let finalImgUrl = '';
            let cloudErrMsg = '';
            let uploadedKb = 0;
            if (window.supabaseClient && navigator.onLine) {
                try {
                    const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
                    const { blob, mime, ext } = await skmCanvasToBestBlob(canvas, 0.68);
                    if (blob) {
                        uploadedKb = Math.max(1, Math.round(blob.size / 1024));
                        const filePath = `products/${branchId}_${Date.now()}_${Math.random().toString(36).slice(2,7)}.${ext}`;
                        const { error } = await window.supabaseClient.storage.from('shop_assets').upload(filePath, blob, { contentType: mime, cacheControl: '31536000', upsert: true });
                        if (!error) {
                            const { data } = window.supabaseClient.storage.from('shop_assets').getPublicUrl(filePath);
                            if (data && data.publicUrl) finalImgUrl = data.publicUrl;
                        } else {
                            cloudErrMsg = error.message || String(error);
                            console.warn('[SKM Product Storage Error]', cloudErrMsg);
                        }
                    }
                } catch(err) {
                    cloudErrMsg = err?.message || String(err);
                    console.warn('Product storage upload fallback to Base64:', cloudErrMsg);
                }
            }

            if (!finalImgUrl) {
                // Offline / Storage fallback: compact WebP/JPEG (max 360px) to keep localStorage tiny
                const fbCanvas = document.createElement('canvas');
                const fbMax = 360; let fw = img.width, fh = img.height;
                if(fw>fh) { if(fw>fbMax) { fh = Math.round(fh * (fbMax/fw)); fw = fbMax; } } else { if(fh>fbMax) { fw = Math.round(fw * (fbMax/fh)); fh = fbMax; } }
                fbCanvas.width = fw; fbCanvas.height = fh;
                const fctx = fbCanvas.getContext('2d');
                fctx.clearRect(0, 0, fw, fh);
                fctx.drawImage(img, 0, 0, fw, fh);
                finalImgUrl = skmCanvasToBestDataUrl(fbCanvas, 0.58);
                uploadedKb = Math.max(1, Math.round((finalImgUrl.length * 0.75) / 1024));
            }

            document.getElementById('pImage').value = finalImgUrl; 
            window.updateImagePreview(finalImgUrl); 
            if (typeof window.skmUpdateProductImgBadge === 'function') {
                window.skmUpdateProductImgBadge(finalImgUrl, uploadedKb, finalImgUrl.startsWith('http'), cloudErrMsg);
            }
            if (typeof window.showToast === 'function') {
                window.showToast(
                    finalImgUrl.startsWith('http')
                        ? `☁️ Upload រូបទំនិញចូល Cloud ជោគជ័យ! (${uploadedKb} KB • URL ខ្លី)`
                        : `⚠️ រក្សាទុកជា Base64 (${uploadedKb} KB)${cloudErrMsg ? ' — ' + cloudErrMsg : ''}`,
                    !finalImgUrl.startsWith('http')
                );
            }
        }; 
        img.src = ev.target.result; 
    }; 
    reader.readAsDataURL(file); 
    e.target.value = '';
};

window.saveProduct = async function() { 
    const id = document.getElementById('pId').value; 
    const customIdInput = document.getElementById('pCustomId').value.trim();
    let expiryVal = document.getElementById('pExpiry') ? document.getElementById('pExpiry').value : '';
    const descVal = document.getElementById('pDesc') ? document.getElementById('pDesc').value.trim() : '';
    const existingProd = id ? (window.inventory || []).find(p => p && String(p.id) === String(id)) : null;
    const vb = typeof window.collectVariantBundleFromModal === 'function' ? window.collectVariantBundleFromModal(existingProd) : { variants: [], bundle: null };

    const data = { 
        id: id ? id : 'P_' + Date.now(), 
        customId: customIdInput ? customIdInput : ('SKM' + Math.floor(100000 + Math.random() * 900000)),
        name: document.getElementById('pName').value.trim(), 
        category: document.getElementById('pCategory').value.trim(), 
        cost: parseFloat(document.getElementById('pCost').value) || 0, 
        price: parseFloat(document.getElementById('pPrice').value) || 0, 
        riel: parseFloat(document.getElementById('pRiel').value) || 0, 
        unit: document.getElementById('pUnit').value.trim(), 
        qty: parseInt(document.getElementById('pQty').value) || 0, 
        desc: descVal,
        description: descVal,
        image: document.getElementById('pImage').value,
        condition: document.getElementById('pCondition') ? document.getElementById('pCondition').value || '' : '',
        expiry: (window.sysSettings && window.sysSettings.expiry) ? expiryVal : '',
        variants: vb.variants,
        bundle: vb.bundle
    }; 
    
    const hasVariantPrice = Array.isArray(data.variants) && data.variants.some(v => (parseFloat(v.price) || 0) > 0 || (parseFloat(v.riel) || 0) > 0);
    const hasBundlePrice = Boolean(data.bundle && ((parseFloat(data.bundle.price) || 0) > 0 || (parseFloat(data.bundle.riel) || 0) > 0));
    if(!data.name || (data.price <= 0 && data.riel <= 0 && !hasVariantPrice && !hasBundlePrice)) {
        if(typeof window.ksMsg === 'function') return window.ksMsg("សូមបញ្ចូលឈ្មោះ និងតម្លៃលក់ (យ៉ាងហោចណាស់ ដុល្លារ ឬ រៀល)!"); 
        return;
    }
    // Auto-convert Base64 product image to short Cloud Storage URL before saving!
    if (typeof data.image === 'string' && data.image.startsWith('data:image/') && !data.image.startsWith('data:image/svg+xml') && typeof window.skmUploadDataUrlToCloud === 'function' && window.supabaseClient && navigator.onLine) {
        const upRes = await window.skmUploadDataUrlToCloud(data.image, 'products', 'p', 360);
        if (upRes && upRes.cloud && upRes.url) data.image = upRes.url;
    }
    
    if(id) { 
        const idx = window.inventory.findIndex(p => p && String(p.id) === String(id)); 
        if(idx !== -1) {
            const oldImg = window.inventory[idx]?.image || '';
            if (oldImg && oldImg !== data.image && typeof window.skmDeleteOldCloudImage === 'function') {
                window.skmDeleteOldCloudImage(oldImg);
            }
            window.inventory[idx] = data;
        }
        window.logAction('update', data.name, 0, 'កែប្រែព័ត៌មាន', window.activeUser); 
    } else { 
        window.inventory.push(data); 
        window.logAction('add', data.name, data.qty, 'នាំចូលថ្មី', window.activeUser); 
    } 
    
    window.closeModal(); 
    window.renderInventory();
    if (typeof window.renderPOSProducts === 'function') window.renderPOSProducts();

    // បញ្ជូនទៅ Supabase Cloud
    if (window.supabaseClient && navigator.onLine) {
        try {
            const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
            const cloudPayload = {
                id: data.id,
                branch_id: branchId,
                name: data.name,
                category: data.category,
                cost: data.cost,
                price: data.price,
                riel: data.riel,
                qty: data.qty,
                unit: data.unit,
                condition: data.condition,
                expiry: data.expiry,
                image: data.image,
                description: data.description,
                custom_id: data.customId,
                variants: data.variants || [],
                bundle: data.bundle || null,
                updated_at: new Date().toISOString()
            };
            let { error } = await window.supabaseClient.from('pos_products').upsert(cloudPayload);
            if (error && /column|schema cache/i.test(error.message || '')) {
                console.warn('⚠️ pos_products missing variants/bundle columns — retrying without them. Run pos_products_variants_bundle.sql in Supabase!');
                if (typeof window.showToast === 'function') window.showToast('⚠️ មិនទាន់បាន Run SQL បន្ថែម column variants/bundle លើ Supabase ទេ — ទើបតែរក្សាទុកក្នុងម៉ាស៊ីន!', true);
                delete cloudPayload.variants;
                delete cloudPayload.bundle;
                const retry = await window.supabaseClient.from('pos_products').upsert(cloudPayload);
                error = retry.error;
            }

            if (error) {
                console.error("🔥 Supabase Error:", error);
                if (typeof window.ksMsg === 'function') {
                    window.ksMsg("បរាជ័យក្នុងការបញ្ជូនទៅ Cloud: " + error.message, "បរាជ័យ");
                }
            } else {
                console.log("✅ Product and description saved to Supabase completely");
            }
        } catch(err) {
            console.error("Error saving product to Supabase:", err);
        }
    }
    
    if (typeof window.touchCloudSync === 'function') await window.touchCloudSync(); else if (typeof window.saveData === 'function') await window.saveData(window.userAccounts); 
};

window.editProduct = function(id) { 
    if(window.currentRole !== 'admin' && window.currentRole !== 'manager') {
        if(typeof window.ksMsg === 'function') window.ksMsg('គ្មានសិទ្ធិ!', 'បរាជ័យ', true);
        return;
    }
    const p = window.inventory.find(i => i && i.id === id); if(!p) return; 
    document.getElementById('pId').value = p.id; 
    document.getElementById('pCustomId').value = p.customId||p.id; 
    document.getElementById('pName').value = p.name; 
    document.getElementById('pCategory').value = p.category||''; 
    document.getElementById('pCost').value = p.cost; 
    document.getElementById('pPrice').value = p.price||''; 
    if(document.getElementById('pRiel')) document.getElementById('pRiel').value = p.riel||''; 
    document.getElementById('pUnit').value = p.unit||''; 
    document.getElementById('pQty').value = p.qty; 
    document.getElementById('pDesc').value = p.description || p.desc || ''; 
    document.getElementById('pImage').value = p.image||''; 
    window.updateImagePreview(p.image||''); 
    
    const condContainer = document.getElementById('pConditionContainer');
    const condSelect = document.getElementById('pCondition');
    if (window.sysSettings && window.sysSettings.condition) {
        if(condContainer) condContainer.style.display = 'block';
        let opts = `<option value="">-- ជ្រើសរើស --</option>`;
        let cList = (window.sysSettings.conditionList || '').split(',');
        cList.forEach(c => {
            if (c.trim()) opts += `<option value="${c.trim()}">${c.trim()}</option>`;
        });
        if(condSelect) { condSelect.innerHTML = opts; condSelect.value = p.condition || ''; }
    } else {
        if(condContainer) condContainer.style.display = 'none';
        if(condSelect) condSelect.value = '';
    }

    const expiryContainer = document.getElementById('pExpiryContainer');
    if (window.sysSettings && window.sysSettings.expiry) {
        if(expiryContainer) expiryContainer.style.display = 'block';
        if(document.getElementById('pExpiry')) document.getElementById('pExpiry').value = p.expiry || '';
    } else {
        if(expiryContainer) expiryContainer.style.display = 'none';
        if(document.getElementById('pExpiry')) document.getElementById('pExpiry').value = '';
    }

    if (typeof window.populateVariantBundleModal === 'function') window.populateVariantBundleModal(p);
    document.getElementById('modalTitle').innerText = 'កែប្រែទំនិញ'; 
    if (typeof window.updateCategories === 'function') window.updateCategories();
    document.getElementById('productModal').style.display = 'flex'; 
};

window.deleteProduct = function(id) { 
    if(window.currentRole !== 'admin' && window.currentRole !== 'manager') {
        if(typeof window.ksMsg === 'function') window.ksMsg('គ្មានសិទ្ធិ!', 'បរាជ័យ', true);
        return;
    }
    const p = window.inventory.find(i => i && i.id === id); if(!p) return;
    
    if(typeof window.ksMsg === 'function') {
        window.ksMsg(`តើអ្នកពិតជាចង់លុប ${p.name} ចេញពីប្រព័ន្ធមែនទេ?`, "បញ្ជាក់ការលុប", true, async () => {
            let deletedProds = JSON.parse(localStorage.getItem('deleted_products_tracker')) || [];
            if (!deletedProds.includes(String(id))) {
                deletedProds.push(String(id));
                localStorage.setItem('deleted_products_tracker', JSON.stringify(deletedProds));
            }

            const idx = window.inventory.findIndex(i => i && String(i.id) === String(id));
            if (idx !== -1) {
                if (window.inventory[idx]?.image && typeof window.skmDeleteOldCloudImage === 'function') {
                    window.skmDeleteOldCloudImage(window.inventory[idx].image);
                }
                window.inventory.splice(idx, 1);
            }
            
            window.logAction('update', p.name, 0, 'លុបចេញពីប្រព័ន្ធ', window.activeUser); 
            
            if (window.supabaseClient && navigator.onLine) {
                try {
                    const bId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
                    const { error } = await window.supabaseClient.from('pos_products').delete().eq('id', String(id)).eq('branch_id', bId);
                    if (error) console.error("Supabase Product Delete Error:", error);
                } catch (err) {
                    console.error("Failed to delete product from cloud:", err);
                }
            }

            if (typeof window.touchCloudSync === 'function') await window.touchCloudSync(); else if (typeof window.saveData === 'function') await window.saveData(window.userAccounts); 
            window.renderInventory();
            window.ksMsg('លុបជោគជ័យ!', 'ជោគជ័យ');
        });
    }
};

// 🌟 មុខងារ Export ទិន្នន័យ (បានបន្ថែមរូបភាព URL)
window.exportCSV = function() {
    if(!window.inventory || window.inventory.length === 0) {
        if(typeof window.ksMsg === 'function') return window.ksMsg('គ្មានទិន្នន័យទំនិញដើម្បី Export ទេ!');
        return;
    }
    const showCost = window.sysSettings && window.sysSettings.cost && (window.currentRole === 'admin' || window.currentRole === 'manager');
    let csv = '\uFEFF"លេខកូដ","ឈ្មោះទំនិញ","ប្រភេទ","តម្លៃដើម($)","តម្លៃលក់($)","តម្លៃរៀល(៛)","ខ្នាត","ស្តុក","ស្ថានភាព","ផុតកំណត់","រូបភាព(URL)","ការពណ៌នា"\n';
    
    window.inventory.forEach(p => {
        if(!p) return;
        let rawIdStr = String(p.customId || p.id || '').replace(/"/g, '""');
        let id = /^\d{11,}$/.test(rawIdStr) ? ('"=""' + rawIdStr + '"""') : ('"' + rawIdStr + '"');
        let name = `"${(p.name || '').replace(/"/g, '""')}"`;
        let cat = `"${(p.category || '').replace(/"/g, '""')}"`;
        let cost = showCost ? (parseFloat(p.cost) || 0) : 0;
        let price = parseFloat(p.price) || 0;
        let riel = parseFloat(p.riel) || 0;
        let unit = `"${(p.unit || '').replace(/"/g, '""')}"`;
        let qty = parseInt(p.qty) || 0;
        let condition = `"${(p.condition || '').replace(/"/g, '""')}"`;
        let expiry = `"${p.expiry || ''}"`;
        let img = `"${(p.image || '').replace(/"/g, '""')}"`;
        let desc = `"${(p.description || p.desc || '').replace(/"/g, '""')}"`;
        
        csv += `${id},${name},${cat},${cost},${price},${riel},${unit},${qty},${condition},${expiry},${img},${desc}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `Inventory_Report_${Date.now()}.csv`;
    link.click();
};

// 🌟 មុខងារ Import ទិន្នន័យ (មានរូបភាព)
window.importCSV = function(directEvent) {
    if(window.currentRole !== 'admin' && window.currentRole !== 'manager') {
        if(typeof window.ksMsg === 'function') window.ksMsg('មានតែ Admin ឬ Manager ប៉ុណ្ណោះដែលអាច Import ទិន្នន័យបាន!', 'គ្មានសិទ្ធិ', true);
        return;
    }
    const processCsvFile = function(file, inputEl) {
        if(!file) return;
        
        const reader = new FileReader();
        reader.onload = async function(event) {
            const text = event.target.result;
            const lines = text.split('\n').filter(l => l.trim() !== '');
            if(lines.length <= 1) return window.ksMsg('ឯកសារ CSV គ្មានទិន្នន័យទេ!', 'បរាជ័យ', true);

            let addedCount = 0;
            let updatedCount = 0;
            let sciNotationCount = 0;
            const syncedItems = [];
            const branchId = window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1';
            const safeBr = String(branchId || 'br1').replace(/[^a-zA-Z0-9_-]/g, '_');

            for(let i = 1; i < lines.length; i++) {
                const cols = parseCSVLineSafe(lines[i].replace(/\r$/, ''));
                if(!cols || cols.length < 5) continue;

                const clean = (str) => str ? String(str).trim() : '';
                // Strip Excel formula wrapper ="8848012901142" if exported by SKM POS
                let customId = clean(cols[0]).replace(/^="?|"?$/g, '').trim();
                if (/^[0-9]+\.?[0-9]*E\+[0-9]+$/i.test(customId)) sciNotationCount++;
                const name = clean(cols[1]);
                if(!name) continue;

                const descClean = clean(cols[11]);
                const newObj = {
                    customId: customId || ('SKM' + Math.floor(100000 + Math.random() * 900000)),
                    name: name,
                    category: clean(cols[2]),
                    cost: parseFloat(clean(cols[3])) || 0,
                    price: parseFloat(clean(cols[4])) || 0,
                    riel: parseFloat(clean(cols[5])) || 0,
                    unit: clean(cols[6]) || 'ឯកតា',
                    qty: parseInt(clean(cols[7])) || 0,
                    condition: clean(cols[8]),
                    expiry: clean(cols[9]),
                    image: clean(cols[10]),
                    desc: descClean,
                    description: descClean
                };

                // Match by BOTH customId AND name so shared pharmacy barcodes NEVER overwrite different items!
                const existingIdx = window.inventory.findIndex(p => p &&
                    String(p.name || '').trim().toLowerCase() === name.toLowerCase() &&
                    (!customId || String(p.customId || '').trim().toLowerCase() === customId.toLowerCase())
                );
                if (existingIdx !== -1) {
                    newObj.id = window.inventory[existingIdx].id;
                    window.inventory[existingIdx] = { ...window.inventory[existingIdx], ...newObj };
                    syncedItems.push(window.inventory[existingIdx]);
                    updatedCount++;
                } else {
                    newObj.id = `P_${safeBr}_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
                    window.inventory.push(newObj);
                    syncedItems.push(newObj);
                    addedCount++;
                }
            }

            const branchKey = typeof window.getBranchKey === 'function' ? window.getBranchKey('inv_pro') : `ks2_${branchId}_inv_pro`;
            const _safeSet = (window.SKM && window.SKM.safeSetItem) ? window.SKM.safeSetItem : (k, v) => localStorage.setItem(k, v);
            _safeSet(branchKey, JSON.stringify(window.inventory));

            let cloudErrors = 0;
            if (syncedItems.length > 0 && window.supabaseClient && navigator.onLine) {
                try {
                    const nowIso = new Date().toISOString();
                    const payload = syncedItems.map(p => ({
                        id: String(p.id),
                        branch_id: branchId,
                        name: p.name,
                        category: p.category || '',
                        cost: parseFloat(p.cost) || 0,
                        price: parseFloat(p.price) || 0,
                        riel: parseFloat(p.riel) || 0,
                        qty: parseInt(p.qty) || 0,
                        unit: p.unit || 'ឯកតា',
                        condition: p.condition || '',
                        expiry: p.expiry || '',
                        image: p.image || '',
                        description: p.description || p.desc || '',
                        custom_id: p.customId || p.id,
                        updated_at: nowIso
                    }));
                    for (let k = 0; k < payload.length; k += 100) {
                        const chunk = payload.slice(k, k + 100);
                        const { error } = await window.supabaseClient.from('pos_products').upsert(chunk, { onConflict: 'id' });
                        if (error) { cloudErrors++; console.error("Supabase CSV Import Sync Error:", error); }
                    }
                } catch (err) {
                    cloudErrors++;
                    console.error("Failed to sync imported CSV products to cloud:", err);
                }
            }
            if (sciNotationCount > 0 && typeof window.showToast === 'function') {
                window.showToast(`⚠️ ប្រយ័ត្ន៖ មាន ${sciNotationCount} មុខជាប់លេខ E+12 ពី Excel (បាកូដអាចខូច)!`, true);
            }
            if (cloudErrors > 0 && typeof window.showToast === 'function') {
                window.showToast(`⚠️ Sync Cloud មានបញ្ហា (${cloudErrors} ជុំ) — សូមពិនិត្យអ៊ីនធឺណិត!`, true);
            }
            if (typeof window.touchCloudSync === 'function') await window.touchCloudSync(); else if (typeof window.saveData === 'function') await window.saveData(window.userAccounts); 
            window.renderInventory();
            window.ksMsg(`Import រួចរាល់!<br>ទំនិញថ្មី: ${addedCount}<br>កែប្រែ: ${updatedCount}`, 'ជោគជ័យ');
        };
        reader.readAsText(file);
        if (inputEl) inputEl.value = '';
    };

    if (directEvent && directEvent.target && directEvent.target.files && directEvent.target.files[0]) {
        processCsvFile(directEvent.target.files[0], directEvent.target);
        return;
    }

    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv';
    input.onchange = function(e) {
        processCsvFile(e.target.files[0], e.target);
    };
    input.click();
};
