/**
 * ============================================================================
 * SKM INTEGRATE POS — ZERO-SPIN INDUSTRIAL MOTION UX ENGINE (v12.53)
 * File: skm_motion_ux.js (Root Folder — 100% Decoupled, 0 External CDNs, 0 Cloud Egress)
 *
 * 4 Non-Spinning, Zero-Text Industrial Animations Mapped to POS Workflows:
 *   [1] Storefront Open    -> App Launch / Opening Shift (once per session)
 *   [2] Barcode Laser Scan -> Enter POS Terminal (tab-pos)
 *   [3] Bento Grid Slide   -> Enter Dashboard / Overview (tab-dashboard)
 *   [4] Receipt Reveal     -> Checkout Paid Success (non-blocking micro-overlay)
 *
 * Clean Architecture:
 *   - No floating clutter dock on POS screen!
 *   - Controlled cleanly from Settings -> Appearance -> "SKM Motion UX" card
 *   - Local per-device storage (fast for Xiaomi 14T Pro, Tablets & PC cashiers)
 *   - Respects SKM Dark/Light theme and sysSettings.enableSound automatically
 * ============================================================================
 */
(function () {
    'use strict';
    if (window.__SKM_MOTION_UX_READY__) return;
    window.__SKM_MOTION_UX_READY__ = true;

    const getBranch = () => (window.SHOP_BRANCH_ID || new URLSearchParams(window.location.search).get('branch') || 'branch_1').trim();
    const getCfgKey = () => `ks2_${getBranch()}_motion_ux_cfg_v1`;
    const getSessKey = (tag) => `skm_motion_seen_${getBranch()}_${tag}`;

    const DEFAULT_CFG = {
        enabled: true,
        speed: 'fast',        // 'fast' (~0.95s daily) | 'standard' (~1.6s demo)
        frequency: 'session', // 'session' (once per session) | 'always' (every trigger)
        sound: true,
        workflows: {
            boot: true,       // Storefront Open on App Launch
            pos: true,        // Barcode Laser Scan on Entering POS
            dashboard: false, // Bento Grid Slide on Entering Dashboard (OFF by default for speed)
            checkout: true    // Receipt Reveal on Checkout Paid (non-blocking corner/center badge)
        }
    };

    function loadCfg() {
        try {
            const raw = localStorage.getItem(getCfgKey());
            if (!raw) return JSON.parse(JSON.stringify(DEFAULT_CFG));
            const p = JSON.parse(raw) || {};
            return {
                enabled: p.enabled !== false,
                speed: p.speed === 'standard' ? 'standard' : 'fast',
                frequency: p.frequency === 'always' ? 'always' : 'session',
                sound: p.sound !== false,
                workflows: Object.assign({}, DEFAULT_CFG.workflows, p.workflows || {})
            };
        } catch (_) {
            return JSON.parse(JSON.stringify(DEFAULT_CFG));
        }
    }

    function saveCfg(cfg) {
        try { localStorage.setItem(getCfgKey(), JSON.stringify(cfg)); } catch (_) {}
    }

    let timers = [];
    let isPlaying = false;
    let audioCtx = null;

    function clearTimers() {
        timers.forEach(clearTimeout);
        timers = [];
    }

    function schedule(fn, ms) {
        const id = setTimeout(fn, ms);
        timers.push(id);
        return id;
    }

    // Procedural Tactile Web Audio (0 external audio files)
    function getAC() {
        const cfg = loadCfg();
        if (!cfg.sound) return null;
        if (window.sysSettings && window.sysSettings.enableSound === false) return null;
        try {
            if (!audioCtx) {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (AC) audioCtx = new AC();
            }
            if (audioCtx && audioCtx.state === 'suspended') {
                audioCtx.resume().catch(() => {});
            }
            return audioCtx;
        } catch (_) {
            return null;
        }
    }

    const SFX = {
        scannerBeep() {
            const ac = getAC();
            if (!ac) return;
            const now = ac.currentTime;
            const osc = ac.createOscillator();
            const g = ac.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(2400, now);
            g.gain.setValueAtTime(0.001, now);
            g.gain.linearRampToValueAtTime(0.07, now + 0.008);
            g.gain.setValueAtTime(0.07, now + 0.075);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
            osc.connect(g); g.connect(ac.destination);
            osc.start(now); osc.stop(now + 0.12);
        },
        click(pitch = 950) {
            const ac = getAC();
            if (!ac) return;
            const now = ac.currentTime;
            const osc = ac.createOscillator();
            const g = ac.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(pitch, now);
            osc.frequency.exponentialRampToValueAtTime(pitch * 0.35, now + 0.03);
            g.gain.setValueAtTime(0.075, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
            osc.connect(g); g.connect(ac.destination);
            osc.start(now); osc.stop(now + 0.04);
        },
        printerStep() {
            const ac = getAC();
            if (!ac) return;
            const now = ac.currentTime;
            const dur = 0.065;
            const len = Math.floor(ac.sampleRate * dur);
            const buf = ac.createBuffer(1, len, ac.sampleRate);
            const d = buf.getChannelData(0);
            for (let i = 0; i < len; i++) {
                d[i] = (Math.random() * 2 - 1) * (Math.sin((i / ac.sampleRate) * 240) > 0 ? 1 : 0.25);
            }
            const src = ac.createBufferSource();
            src.buffer = buf;
            const f = ac.createBiquadFilter();
            f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 1.8;
            const g = ac.createGain();
            g.gain.setValueAtTime(0.055, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + dur);
            src.connect(f); f.connect(g); g.connect(ac.destination);
            src.start(now); src.stop(now + dur);
        }
    };

    function injectStyles() {
        if (document.getElementById('skmMotionUxStyles')) return;
        const st = document.createElement('style');
        st.id = 'skmMotionUxStyles';
        st.textContent = `
            #skmMotionStage {
                position: fixed; inset: 0; z-index: 999990;
                display: none; align-items: center; justify-content: center;
                overflow: hidden; background: #0C0E12;
                opacity: 1; transition: opacity 320ms cubic-bezier(0.16,1,0.3,1);
                pointer-events: auto;
            }
            :root.light-theme #skmMotionStage { background: #F4F5F7; }
            #skmMotionStage.skm-m-open { display: flex; }
            #skmMotionStage.skm-m-fade { opacity: 0; pointer-events: none; }
            #skmMotionStage.skm-m-toast-mode {
                background: rgba(12, 14, 18, 0.38);
                backdrop-filter: blur(4px);
                -webkit-backdrop-filter: blur(4px);
                pointer-events: none;
            }
            :root.light-theme #skmMotionStage.skm-m-toast-mode {
                background: rgba(244, 245, 247, 0.45);
            }

            .skm-m-scene { position: relative; display: none; align-items: center; justify-content: center; width: 100%; height: 100%; }
            .skm-m-scene.active { display: flex; }

            /* 1. BARCODE LASER SCAN (Zero Spin) */
            .skm-bc-frame { position: relative; padding: 24px 30px; display: flex; align-items: center; justify-content: center; }
            .skm-bc-br { position: absolute; width: 16px; height: 16px; border: 0 solid rgba(255,255,255,0.45); transition: border-color 150ms, transform 200ms, opacity 220ms; }
            :root.light-theme .skm-bc-br { border-color: rgba(15,23,42,0.35); }
            .skm-bc-tl { top: 0; left: 0; border-top-width: 2.5px; border-left-width: 2.5px; border-top-left-radius: 4px; }
            .skm-bc-tr { top: 0; right: 0; border-top-width: 2.5px; border-right-width: 2.5px; border-top-right-radius: 4px; }
            .skm-bc-bl { bottom: 0; left: 0; border-bottom-width: 2.5px; border-left-width: 2.5px; border-bottom-left-radius: 4px; }
            .skm-bc-br2 { bottom: 0; right: 0; border-bottom-width: 2.5px; border-right-width: 2.5px; border-bottom-right-radius: 4px; }
            .skm-bc-frame.verified .skm-bc-br { border-color: #10B981; transform: scale(1.1); }
            .skm-bc-frame.split .skm-bc-br { opacity: 0; }
            .skm-bc-wrap { position: relative; display: flex; align-items: center; gap: 4px; height: 84px; }
            .skm-bc-half { display: flex; align-items: center; gap: 4px; height: 100%; transition: transform 380ms cubic-bezier(0.16,1,0.3,1), opacity 320ms ease; }
            .skm-bc-frame.split .skm-bc-left { transform: translateX(-45vw); opacity: 0; }
            .skm-bc-frame.split .skm-bc-right { transform: translateX(45vw); opacity: 0; }
            .skm-bc-bar { height: 100%; border-radius: 2px; background: #CBD5E1; opacity: 0; transform: scaleY(0); transition: transform 220ms cubic-bezier(0.16,1,0.3,1), opacity 160ms, background-color 120ms; }
            :root.light-theme .skm-bc-bar { background: #1E293B; }
            .skm-bc-bar.in { opacity: 0.88; transform: scaleY(1); }
            .skm-bc-bar.lit { background: #FF4D4F; opacity: 1; box-shadow: 0 0 10px rgba(255,77,79,0.7); }
            .skm-bc-bar.ok { background: #10B981; opacity: 1; }
            .skm-bc-laser { position: absolute; top: -10px; bottom: -10px; left: 0; width: 2.5px; background: #FF4D4F; box-shadow: 0 0 12px 2px rgba(255,77,79,0.9); border-radius: 999px; opacity: 0; pointer-events: none; }

            /* 2. STOREFRONT OPEN (Shutter Lift + Warm Glow + Dolly) */
            .skm-sf-rig { position: relative; width: 260px; max-width: 78vw; opacity: 0; transform: scale(0.95); transition: opacity 220ms ease, transform 460ms cubic-bezier(0.16,1,0.3,1); }
            .skm-sf-rig.vis { opacity: 1; transform: scale(1); }
            .skm-sf-rig.dolly { transform: scale(3.6); opacity: 0; }
            .skm-sf-awning { position: relative; z-index: 10; height: 32px; border-radius: 9px 9px 4px 4px; background: repeating-linear-gradient(90deg,#1E293B 0px,#1E293B 22px,#334155 22px,#334155 44px); border: 1px solid rgba(255,255,255,0.12); box-shadow: 0 8px 18px rgba(0,0,0,0.3); }
            .skm-sf-win { position: relative; margin: -2px 10px 0; height: 162px; background: #0B0F17; border: 3px solid #334155; border-top: none; border-radius: 0 0 8px 8px; overflow: hidden; }
            .skm-sf-int { position: absolute; inset: 0; background: radial-gradient(circle at 50% 18%, rgba(251,191,36,0.58) 0%, rgba(245,158,11,0.16) 55%, rgba(15,23,42,0.95) 100%); opacity: 0; transition: opacity 200ms ease-out; }
            .skm-sf-rig.lit .skm-sf-int { opacity: 1; }
            .skm-sf-cord { position: absolute; top: 0; left: 50%; width: 2px; height: 20px; transform: translateX(-50%); background: rgba(255,255,255,0.35); }
            .skm-sf-shade { position: absolute; top: 18px; left: 50%; width: 26px; height: 11px; transform: translateX(-50%); background: #1E293B; border-radius: 14px 14px 2px 2px; }
            .skm-sf-glow { position: absolute; top: 27px; left: 50%; width: 12px; height: 7px; transform: translateX(-50%); background: #FEF3C7; border-radius: 0 0 8px 8px; box-shadow: 0 0 24px 8px rgba(251,191,36,0.85); }
            .skm-sf-shutters { position: absolute; inset: 0; display: flex; flex-direction: column; z-index: 5; }
            .skm-sf-slat { flex: 1; background: linear-gradient(180deg,#475569 0%,#334155 45%,#1E293B 100%); border-bottom: 1.5px solid #0F172A; border-top: 1px solid rgba(255,255,255,0.14); transition: transform 300ms cubic-bezier(0.22,1,0.36,1); }
            :root.light-theme .skm-sf-slat { background: linear-gradient(180deg,#CBD5E1 0%,#94A3B8 55%,#64748B 100%); border-bottom-color: #475569; }
            .skm-sf-slat.up { transform: translateY(-180px); }

            /* 3. BENTO GRID SLIDE (Orthogonal X/Y Snap) */
            .skm-bn-grid { position: relative; display: grid; grid-template-columns: repeat(3,1fr); gap: 9px; width: 256px; max-width: 78vw; transition: transform 180ms cubic-bezier(0.16,1,0.3,1); }
            .skm-bn-grid.press { transform: scale(0.96); }
            .skm-bn-tile { height: 78px; border-radius: 16px; display: flex; align-items: center; justify-content: center; opacity: 0; color: #fff; border: 1px solid rgba(255,255,255,0.14); box-shadow: 0 12px 24px -8px rgba(0,0,0,0.28); transition: transform 320ms cubic-bezier(0.16,1,0.3,1), opacity 220ms ease; }
            .skm-bn-1 { grid-column: span 2; background: linear-gradient(135deg,#F59E0B,#D97706); transform: translateX(-100px); }
            .skm-bn-2 { grid-column: span 1; background: linear-gradient(135deg,#3B82F6,#2563EB); transform: translateY(-100px); }
            .skm-bn-3 { grid-column: span 1; background: linear-gradient(135deg,#10B981,#059669); transform: translateY(100px); }
            .skm-bn-4 { grid-column: span 2; background: linear-gradient(135deg,#4F46E5,#3730A3); transform: translateX(100px); }
            .skm-bn-tile.in { opacity: 1; transform: translate(0,0); }
            .skm-bn-tile.ex-u { opacity: 0; transform: translateY(-130px); }
            .skm-bn-tile.ex-r { opacity: 0; transform: translateX(130px); }
            .skm-bn-tile.ex-l { opacity: 0; transform: translateX(-130px); }
            .skm-bn-tile.ex-d { opacity: 0; transform: translateY(130px); }

            /* 4. RECEIPT REVEAL (Thermal Stepper Feed + Check Dot) */
            .skm-rc-rig { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; width: 220px; height: 260px; }
            .skm-rc-mask { position: relative; width: 180px; height: 222px; overflow: hidden; display: flex; align-items: flex-end; justify-content: center; z-index: 4; }
            .skm-rc-paper { position: relative; width: 162px; height: 204px; background: #fff; color: #0F172A; box-shadow: 0 14px 32px rgba(0,0,0,0.3); transform: translateY(106%); transition: transform 140ms cubic-bezier(0.22,1,0.36,1); display: flex; flex-direction: column; padding: 14px; }
            .skm-rc-zig { position: absolute; top: -7px; left: 0; width: 100%; height: 8px; }
            .skm-rc-chk { position: absolute; top: 10px; right: 10px; width: 20px; height: 20px; border-radius: 999px; background: #10B981; color: #fff; display: flex; align-items: center; justify-content: center; transform: scale(0); opacity: 0; transition: transform 200ms cubic-bezier(0.16,1,0.3,1), opacity 150ms; }
            .skm-rc-chk.pop { transform: scale(1); opacity: 1; }
            .skm-rc-slot { position: relative; z-index: 10; width: 210px; height: 16px; border-radius: 999px; background: linear-gradient(180deg,#334155 0%,#1E293B 100%); border: 1px solid rgba(255,255,255,0.14); display: flex; align-items: center; justify-content: center; transition: opacity 220ms, transform 220ms; }
            :root.light-theme .skm-rc-slot { background: linear-gradient(180deg,#CBD5E1 0%,#94A3B8 100%); }
            .skm-rc-slit { width: 180px; height: 5px; border-radius: 999px; background: #090B0F; }
            .skm-rc-line { height: 7px; border-radius: 999px; background: #E2E8F0; }
        `;
        document.head.appendChild(st);
    }

    function ensureStage() {
        let stage = document.getElementById('skmMotionStage');
        if (stage) return stage;
        injectStyles();
        stage = document.createElement('div');
        stage.id = 'skmMotionStage';
        stage.setAttribute('aria-hidden', 'true');
        stage.innerHTML = `
            <!-- 1. BARCODE LASER SCAN -->
            <div id="skmMScene-barcode" class="skm-m-scene">
                <div id="skmBcFrame" class="skm-bc-frame">
                    <span class="skm-bc-br skm-bc-tl"></span><span class="skm-bc-br skm-bc-tr"></span>
                    <span class="skm-bc-br skm-bc-bl"></span><span class="skm-bc-br skm-bc-br2"></span>
                    <div id="skmBcWrap" class="skm-bc-wrap">
                        <div id="skmBcLeft" class="skm-bc-half skm-bc-left"></div>
                        <div id="skmBcRight" class="skm-bc-half skm-bc-right"></div>
                        <div id="skmBcLaser" class="skm-bc-laser"></div>
                    </div>
                </div>
            </div>

            <!-- 2. STOREFRONT OPEN -->
            <div id="skmMScene-storefront" class="skm-m-scene">
                <div id="skmSfRig" class="skm-sf-rig">
                    <div class="skm-sf-awning"></div>
                    <div class="skm-sf-win">
                        <div class="skm-sf-int">
                            <div class="skm-sf-cord"></div><div class="skm-sf-shade"></div><div class="skm-sf-glow"></div>
                            <svg style="position:absolute;bottom:0;left:0;width:100%;height:84px;color:rgba(15,23,42,0.55);" viewBox="0 0 260 96" fill="currentColor" preserveAspectRatio="none">
                                <rect x="26" y="18" width="76" height="5" rx="2" fill-opacity="0.55"/>
                                <rect x="158" y="18" width="76" height="5" rx="2" fill-opacity="0.55"/>
                                <rect x="18" y="54" width="224" height="42" rx="4"/>
                                <rect x="108" y="34" width="44" height="20" rx="3"/>
                            </svg>
                        </div>
                        <div id="skmSfShutters" class="skm-sf-shutters">
                            <div class="skm-sf-slat"></div><div class="skm-sf-slat"></div><div class="skm-sf-slat"></div>
                            <div class="skm-sf-slat"></div><div class="skm-sf-slat"></div><div class="skm-sf-slat"></div>
                            <div class="skm-sf-slat"></div><div class="skm-sf-slat"></div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- 3. BENTO GRID SLIDE -->
            <div id="skmMScene-bento" class="skm-m-scene">
                <div id="skmBnGrid" class="skm-bn-grid">
                    <div id="skmBn1" class="skm-bn-tile skm-bn-1"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/></svg></div>
                    <div id="skmBn2" class="skm-bn-tile skm-bn-2"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg></div>
                    <div id="skmBn3" class="skm-bn-tile skm-bn-3"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z"/><circle cx="7" cy="7" r="1.2" fill="currentColor"/></svg></div>
                    <div id="skmBn4" class="skm-bn-tile skm-bn-4"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2.5"/><line x1="2" y1="10" x2="22" y2="10"/><line x1="6" y1="15" x2="10" y2="15"/></svg></div>
                </div>
            </div>

            <!-- 4. RECEIPT REVEAL -->
            <div id="skmMScene-receipt" class="skm-m-scene">
                <div class="skm-rc-rig">
                    <div class="skm-rc-mask">
                        <div id="skmRcPaper" class="skm-rc-paper">
                            <svg class="skm-rc-zig" viewBox="0 0 162 8" preserveAspectRatio="none"><polygon fill="#FFFFFF" points="0,8 9,0 18,8 27,0 36,8 45,0 54,8 63,0 72,8 81,0 90,8 99,0 108,8 117,0 126,8 135,0 144,8 153,0 162,8"/></svg>
                            <div id="skmRcChk" class="skm-rc-chk"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></div>
                            <div style="display:flex;flex-direction:column;align-items:center;margin-bottom:10px;">
                                <div style="width:24px;height:24px;border-radius:6px;background:#0F172A;display:flex;align-items:center;justify-content:center;"><div style="width:10px;height:10px;border-radius:2px;background:#fff;"></div></div>
                                <div style="width:52px;height:5px;border-radius:999px;background:#CBD5E1;margin-top:6px;"></div>
                            </div>
                            <div style="border-top:1px dashed #CBD5E1;margin:5px 0;"></div>
                            <div style="display:flex;flex-direction:column;gap:8px;margin:8px 0;">
                                <div style="display:flex;justify-content:space-between;"><div class="skm-rc-line" style="width:68px;"></div><div class="skm-rc-line" style="width:22px;background:#CBD5E1;"></div></div>
                                <div style="display:flex;justify-content:space-between;"><div class="skm-rc-line" style="width:54px;"></div><div class="skm-rc-line" style="width:18px;background:#CBD5E1;"></div></div>
                                <div style="display:flex;justify-content:space-between;"><div class="skm-rc-line" style="width:76px;"></div><div class="skm-rc-line" style="width:24px;background:#CBD5E1;"></div></div>
                            </div>
                            <div style="border-top:1px dashed #CBD5E1;margin:5px 0;"></div>
                            <div style="display:flex;justify-content:space-between;margin-top:6px;">
                                <div style="width:42px;height:9px;border-radius:999px;background:#94A3B8;"></div>
                                <div style="width:36px;height:10px;border-radius:999px;background:#0F172A;"></div>
                            </div>
                        </div>
                    </div>
                    <div id="skmRcSlot" class="skm-rc-slot"><div class="skm-rc-slit"></div></div>
                </div>
            </div>
        `;
        // Tap/click anywhere to dismiss immediately if cashier is in a rush
        stage.addEventListener('click', () => closeStageImmediate());
        document.body.appendChild(stage);
        return stage;
    }

    function closeStageImmediate() {
        clearTimers();
        const st = document.getElementById('skmMotionStage');
        if (st) st.classList.remove('skm-m-open', 'skm-m-fade', 'skm-m-toast-mode');
        isPlaying = false;
    }

    function fadeOutStage(delayMs) {
        const st = document.getElementById('skmMotionStage');
        schedule(() => {
            if (st) st.classList.add('skm-m-fade');
            schedule(() => {
                if (st) st.classList.remove('skm-m-open', 'skm-m-fade', 'skm-m-toast-mode');
                isPlaying = false;
            }, 340);
        }, delayMs);
    }

    const BAR_W = [4,2,3,6,2,3,2,5,3,2,6,3,2, 5,2,3,5,2,3,6,2,3,2,5,3,4];

    function runBarcode(scale) {
        const frame = document.getElementById('skmBcFrame');
        const left = document.getElementById('skmBcLeft');
        const right = document.getElementById('skmBcRight');
        const wrap = document.getElementById('skmBcWrap');
        const laser = document.getElementById('skmBcLaser');
        left.innerHTML = ''; right.innerHTML = '';
        BAR_W.forEach((w, idx) => {
            const b = document.createElement('div');
            b.className = 'skm-bc-bar';
            b.style.width = w + 'px';
            b.style.transformOrigin = idx % 2 === 0 ? 'top center' : 'bottom center';
            (idx < 13 ? left : right).appendChild(b);
        });
        const bars = wrap.querySelectorAll('.skm-bc-bar');
        frame.className = 'skm-bc-frame';
        laser.style.transition = 'none'; laser.style.opacity = '0'; laser.style.transform = 'translateX(0px)';

        bars.forEach((b, i) => schedule(() => b.classList.add('in'), Math.round((20 + i * 11) * scale)));

        schedule(() => {
            const totalW = wrap.offsetWidth || 180;
            laser.style.opacity = '1';
            void laser.offsetWidth;
            const sweepMs = Math.round(460 * scale);
            laser.style.transition = `transform ${sweepMs}ms cubic-bezier(0.25,0.8,0.25,1)`;
            laser.style.transform = `translateX(${totalW}px)`;
            bars.forEach((b, i) => {
                schedule(() => {
                    b.classList.add('lit');
                    schedule(() => b.classList.remove('lit'), Math.round(100 * scale));
                }, Math.round((i / bars.length) * sweepMs * 0.92));
            });
        }, Math.round(360 * scale));

        schedule(() => {
            laser.style.opacity = '0';
            frame.classList.add('verified');
            bars.forEach(b => b.classList.add('ok'));
            SFX.scannerBeep();
        }, Math.round(850 * scale));

        schedule(() => {
            frame.classList.add('split');
        }, Math.round(1020 * scale));

        fadeOutStage(Math.round(1080 * scale));
    }

    function runStorefront(scale) {
        const rig = document.getElementById('skmSfRig');
        const slats = rig.querySelectorAll('.skm-sf-slat');
        rig.className = 'skm-sf-rig';
        slats.forEach(s => s.classList.remove('up'));
        void rig.offsetWidth;

        schedule(() => rig.classList.add('vis'), 30);
        schedule(() => {
            Array.from(slats).reverse().forEach((sl, i) => {
                schedule(() => sl.classList.add('up'), Math.round(i * 55 * scale));
            });
        }, Math.round(220 * scale));

        schedule(() => {
            rig.classList.add('lit');
            SFX.click(1100);
        }, Math.round(740 * scale));

        schedule(() => rig.classList.add('dolly'), Math.round(980 * scale));
        fadeOutStage(Math.round(1060 * scale));
    }

    function runBento(scale) {
        const grid = document.getElementById('skmBnGrid');
        const tiles = [1, 2, 3, 4].map(n => document.getElementById('skmBn' + n));
        grid.className = 'skm-bn-grid';
        tiles.forEach((t, i) => { t.className = `skm-bn-tile skm-bn-${i + 1}`; });
        void grid.offsetWidth;

        const pitches = [380, 460, 540, 660];
        tiles.forEach((t, i) => {
            schedule(() => {
                t.classList.add('in');
                SFX.click(pitches[i]);
            }, Math.round((40 + i * 110) * scale));
        });

        schedule(() => {
            grid.classList.add('press');
            SFX.click(780);
        }, Math.round(620 * scale));

        schedule(() => grid.classList.remove('press'), Math.round(740 * scale));

        schedule(() => {
            tiles[0].classList.add('ex-u');
            tiles[1].classList.add('ex-r');
            tiles[2].classList.add('ex-l');
            tiles[3].classList.add('ex-d');
        }, Math.round(860 * scale));

        fadeOutStage(Math.round(920 * scale));
    }

    function runReceipt(scale) {
        const paper = document.getElementById('skmRcPaper');
        const chk = document.getElementById('skmRcChk');
        const slot = document.getElementById('skmRcSlot');
        paper.style.transition = 'none';
        paper.style.transform = 'translateY(106%)';
        chk.classList.remove('pop');
        slot.style.opacity = '1';
        slot.style.transform = 'translateY(0)';
        void paper.offsetWidth;

        paper.style.transition = `transform ${Math.round(130 * scale)}ms cubic-bezier(0.22,1,0.36,1)`;
        const steps = [
            { y: '72%', ms: 80 },
            { y: '44%', ms: 240 },
            { y: '18%', ms: 400 },
            { y: '0%',  ms: 560 }
        ];
        steps.forEach(s => {
            schedule(() => {
                paper.style.transform = `translateY(${s.y})`;
                SFX.printerStep();
            }, Math.round(s.ms * scale));
        });

        schedule(() => {
            chk.classList.add('pop');
            SFX.click(1200);
        }, Math.round(730 * scale));

        schedule(() => {
            paper.style.transform = 'translateY(-14px)';
            slot.style.opacity = '0';
            slot.style.transform = 'translateY(10px)';
        }, Math.round(880 * scale));

        fadeOutStage(Math.round(960 * scale));
    }

    // Public API: Play any of the 4 animations cleanly
    window.playSkmMotion = function (styleName, opts = {}) {
        const cfg = loadCfg();
        const isForce = Boolean(opts.force);
        if (!isForce && !cfg.enabled) return;

        // Avoid covering Auth or License lock screens
        if (!isForce) {
            const auth = document.getElementById('authScreen');
            const lic = document.getElementById('licenseLockScreen');
            if ((auth && getComputedStyle(auth).display !== 'none') || (lic && getComputedStyle(lic).display !== 'none')) {
                return;
            }
        }

        clearTimers();
        const stage = ensureStage();
        isPlaying = true;

        stage.classList.remove('skm-m-fade', 'skm-m-toast-mode');
        if (opts.nonBlocking) stage.classList.add('skm-m-toast-mode');
        stage.classList.add('skm-m-open');

        stage.querySelectorAll('.skm-m-scene').forEach(s => s.classList.remove('active'));
        const scene = document.getElementById('skmMScene-' + styleName);
        if (!scene) return closeStageImmediate();
        scene.classList.add('active');

        const scale = (opts.speed || cfg.speed) === 'standard' ? 1.25 : 0.78;
        if (styleName === 'barcode') runBarcode(scale);
        else if (styleName === 'storefront') runStorefront(scale);
        else if (styleName === 'bento') runBento(scale);
        else runReceipt(scale);
    };

    function shouldTriggerWorkflow(wfKey) {
        const cfg = loadCfg();
        if (!cfg.enabled || !cfg.workflows[wfKey]) return false;
        if (wfKey === 'checkout') return true; // Receipt feedback triggers on each paid sale when enabled
        if (cfg.frequency === 'session') {
            try {
                if (sessionStorage.getItem(getSessKey(wfKey)) === '1') return false;
                sessionStorage.setItem(getSessKey(wfKey), '1');
            } catch (_) {}
        }
        return true;
    }

    // Hook into SKM POS Workflows (100% Non-Invasive & Decoupled)
    function hookWorkflows() {
        // 1. Tab Switch Hook: POS -> Barcode Laser Scan | Dashboard -> Bento Grid Slide
        if (typeof window.switchTab === 'function' && !window.switchTab.__skmMotionHooked) {
            const origSwitch = window.switchTab;
            window.switchTab = function (tabId) {
                const res = origSwitch.apply(this, arguments);
                try {
                    if (tabId === 'pos' && shouldTriggerWorkflow('pos')) {
                        window.playSkmMotion('barcode');
                    } else if (tabId === 'dashboard' && shouldTriggerWorkflow('dashboard')) {
                        window.playSkmMotion('bento');
                    }
                } catch (_) {}
                return res;
            };
            window.switchTab.__skmMotionHooked = true;
        }

        // 2. Checkout Paid Hook: Paid Sale -> Receipt Reveal (Non-blocking micro-overlay!)
        if (typeof window.checkout === 'function' && !window.checkout.__skmMotionHooked) {
            const origCheckout = window.checkout;
            window.checkout = function (status) {
                const hadItems = Array.isArray(window.cart) && window.cart.length > 0;
                const res = origCheckout.apply(this, arguments);
                try {
                    if (hadItems && String(status || '').toLowerCase() === 'paid' && shouldTriggerWorkflow('checkout')) {
                        window.playSkmMotion('receipt', { nonBlocking: true, speed: 'fast' });
                    }
                } catch (_) {}
                return res;
            };
            window.checkout.__skmMotionHooked = true;
        }
    }

    // Clean Settings Card (Zero Clutter on POS Screen!)
    function mountSettingsCard() {
        const settingsWrap = document.querySelector('#tab-settings > div');
        if (!settingsWrap || document.getElementById('skmMotionSettingsCard')) return;

        const cfg = loadCfg();
        const card = document.createElement('div');
        card.id = 'skmMotionSettingsCard';
        card.style.cssText = 'background: var(--bg-card); padding: 26px 30px; border-radius: 12px; border: 1px solid var(--border); border-left: 4px solid #6366f1;';
        card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; border-bottom:1px solid var(--border); padding-bottom:12px; margin-bottom:16px;">
                <div>
                    <h2 style="font-size: var(--fs-20); color: #6366f1; margin:0;">🎬 ចលនាប្រព័ន្ធ SKM Motion (Zero-Spin UX)</h2>
                    <div style="font-size:12px; color:var(--text-muted); margin-top:3px;">ចលនាស្អាតស្រាល ៤ បែបគ្មានវិល និងគ្មានអក្សររញ៉េរញ៉ៃ — កំណត់ផ្ទាល់លើម៉ាស៊ីននេះ (Local)</div>
                </div>
                <label style="display:inline-flex; align-items:center; gap:8px; font-size:14px; font-weight:800; cursor:pointer;">
                    <input type="checkbox" id="skmMotMaster" ${cfg.enabled ? 'checked' : ''} style="width:20px; height:20px; accent-color:#6366f1; cursor:pointer;">
                    <span>បើកដំណើរការ</span>
                </label>
            </div>

            <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:10px; margin-bottom:16px;">
                <label style="display:flex; align-items:center; gap:9px; padding:10px 12px; border-radius:10px; border:1px solid var(--border); cursor:pointer; font-size:13px;">
                    <input type="checkbox" id="skmMotWfBoot" ${cfg.workflows.boot ? 'checked' : ''} style="width:17px; height:17px; accent-color:#6366f1;">
                    <span><b>🏪 ទ្វារហាងបើក</b><br><small style="color:var(--text-muted);">ពេលបើកប្រព័ន្ធចូលវេនដំបូង</small></span>
                </label>
                <label style="display:flex; align-items:center; gap:9px; padding:10px 12px; border-radius:10px; border:1px solid var(--border); cursor:pointer; font-size:13px;">
                    <input type="checkbox" id="skmMotWfPos" ${cfg.workflows.pos ? 'checked' : ''} style="width:17px; height:17px; accent-color:#6366f1;">
                    <span><b>🔫 ស្កេនបាកូដ</b><br><small style="color:var(--text-muted);">ពេលចូលផ្ទាំងលក់ POS</small></span>
                </label>
                <label style="display:flex; align-items:center; gap:9px; padding:10px 12px; border-radius:10px; border:1px solid var(--border); cursor:pointer; font-size:13px;">
                    <input type="checkbox" id="skmMotWfDash" ${cfg.workflows.dashboard ? 'checked' : ''} style="width:17px; height:17px; accent-color:#6366f1;">
                    <span><b>🧩 ប្លុកផ្គុំ Bento</b><br><small style="color:var(--text-muted);">ពេលចូលផ្ទាំង Dashboard</small></span>
                </label>
                <label style="display:flex; align-items:center; gap:9px; padding:10px 12px; border-radius:10px; border:1px solid var(--border); cursor:pointer; font-size:13px;">
                    <input type="checkbox" id="skmMotWfCheckout" ${cfg.workflows.checkout ? 'checked' : ''} style="width:17px; height:17px; accent-color:#6366f1;">
                    <span><b>🧾 វិក្កយបត្រលោត</b><br><small style="color:var(--text-muted);">ពេលទូទាត់ប្រាក់ជោគជ័យ (មិនបាំងព្រីន)</small></span>
                </label>
            </div>

            <div style="display:flex; gap:12px; flex-wrap:wrap; align-items:center; justify-content:space-between; margin-bottom:14px;">
                <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                    <select id="skmMotSpeed" class="form-control" style="width:auto; height:36px; font-size:12.5px;">
                        <option value="fast" ${cfg.speed === 'fast' ? 'selected' : ''}>⚡ ល្បឿនរហ័ស ~0.9s (ប្រើប្រចាំថ្ងៃ)</option>
                        <option value="standard" ${cfg.speed === 'standard' ? 'selected' : ''}>🎬 ល្បឿនស្តង់ដារ ~1.6s (បង្ហាញភ្ញៀវ)</option>
                    </select>
                    <select id="skmMotFreq" class="form-control" style="width:auto; height:36px; font-size:12.5px;">
                        <option value="session" ${cfg.frequency === 'session' ? 'selected' : ''}>🛡️ ១ ដងក្នុង ១ វេន (មិនរំខាន F5)</option>
                        <option value="always" ${cfg.frequency === 'always' ? 'selected' : ''}>🔁 រាល់ពេលចូលផ្ទាំង</option>
                    </select>
                    <label style="display:inline-flex; align-items:center; gap:6px; font-size:12.5px; cursor:pointer;">
                        <input type="checkbox" id="skmMotSound" ${cfg.sound ? 'checked' : ''} style="width:16px; height:16px; accent-color:#6366f1;">
                        <span>🔊 សំឡេង FX</span>
                    </label>
                </div>
            </div>

            <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center; padding-top:12px; border-top:1px dashed var(--border);">
                <span style="font-size:12px; color:var(--text-muted); font-weight:700;">▶ សាកមើលចលនា៖</span>
                <button type="button" class="btn btn-outline" style="padding:5px 11px; font-size:12px;" onclick="window.playSkmMotion('storefront',{force:true})">🏪 ទ្វារហាង</button>
                <button type="button" class="btn btn-outline" style="padding:5px 11px; font-size:12px;" onclick="window.playSkmMotion('barcode',{force:true})">🔫 បាកូដ</button>
                <button type="button" class="btn btn-outline" style="padding:5px 11px; font-size:12px;" onclick="window.playSkmMotion('bento',{force:true})">🧩 ប្លុកផ្គុំ</button>
                <button type="button" class="btn btn-outline" style="padding:5px 11px; font-size:12px;" onclick="window.playSkmMotion('receipt',{force:true,nonBlocking:true})">🧾 វិក្កយបត្រ</button>
            </div>
        `;

        // Insert cleanly right after Appearance card (index 0)
        const firstCard = settingsWrap.children[0];
        if (firstCard && firstCard.nextSibling) settingsWrap.insertBefore(card, firstCard.nextSibling);
        else settingsWrap.appendChild(card);

        const syncFromUI = () => {
            const next = {
                enabled: document.getElementById('skmMotMaster').checked,
                speed: document.getElementById('skmMotSpeed').value,
                frequency: document.getElementById('skmMotFreq').value,
                sound: document.getElementById('skmMotSound').checked,
                workflows: {
                    boot: document.getElementById('skmMotWfBoot').checked,
                    pos: document.getElementById('skmMotWfPos').checked,
                    dashboard: document.getElementById('skmMotWfDash').checked,
                    checkout: document.getElementById('skmMotWfCheckout').checked
                }
            };
            saveCfg(next);
            if (typeof window.showToast === 'function') window.showToast('✅ បានរក្សាទុកការកំណត់ SKM Motion!');
        };

        ['skmMotMaster', 'skmMotWfBoot', 'skmMotWfPos', 'skmMotWfDash', 'skmMotWfCheckout', 'skmMotSpeed', 'skmMotFreq', 'skmMotSound'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('change', syncFromUI);
        });
    }

    function boot() {
        hookWorkflows();
        mountSettingsCard();
        setTimeout(() => {
            hookWorkflows();
            mountSettingsCard();
            if (shouldTriggerWorkflow('boot')) {
                window.playSkmMotion('storefront');
            }
        }, 350);
        setTimeout(hookWorkflows, 1500);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
