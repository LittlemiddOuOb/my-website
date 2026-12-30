(function () {
    'use strict';

    const STORAGE_ENABLED_KEY = 'devModeEnabled';
    const STORAGE_TAINTED_KEY = 'devModeTaintedRun';
    const STORAGE_STAGE8_INVINCIBLE_KEY = 'devModeStage8Invincible';
    const SESSION_JUMP_KEY = 'devJumpLanding';

    const GENERAL_DESTINATIONS = [
        { path: '/index.html', label: '會員入口', desc: '登入 / 註冊頁' },
        { path: '/dashboard.html', label: '典藏長廊', desc: '3D 畫廊入口' },
        { path: '/victory.html', label: '通關殿堂', desc: '證書與排行榜' }
    ];

    const STAGE_DESTINATIONS = [
        { path: '/main.html', code: '01', label: '第一關', desc: '黑色按鈕' },
        { path: '/stage2.html', code: '02', label: '第二關', desc: '大家來找碴' },
        { path: '/stage3.html', code: '03', label: '第三關', desc: '請勿觸碰' },
        { path: '/stage4.html', code: '04', label: '第四關', desc: '地獄測驗' },
        { path: '/stage5.html', code: '05', label: '第五關', desc: '順序點擊' },
        { path: '/stage6.html', code: '06', label: '第六關', desc: '冷笑話展品' },
        { path: '/stage7.html', code: '07', label: '第七關', desc: '獎勵關' },
        { path: '/stage8.html', code: '08', label: '第八關', desc: '碎鏡風暴' }
    ];

    let panelOpen = false;
    let uiRefs = null;

    function normalizePath(pathname) {
        if (!pathname || pathname === '/') return '/index.html';
        return pathname.toLowerCase();
    }

    function isEnabled() {
        try {
            return localStorage.getItem(STORAGE_ENABLED_KEY) === 'true';
        } catch (e) {
            return false;
        }
    }

    function isRunTainted() {
        try {
            return localStorage.getItem(STORAGE_TAINTED_KEY) === 'true';
        } catch (e) {
            return false;
        }
    }

    function markRunTainted() {
        try {
            localStorage.setItem(STORAGE_TAINTED_KEY, 'true');
        } catch (e) {
            // ignore storage errors
        }
    }

    function shouldSkipLeaderboard() {
        return isEnabled() || isRunTainted();
    }

    function getStage8InvinciblePref() {
        try {
            return localStorage.getItem(STORAGE_STAGE8_INVINCIBLE_KEY) !== 'false';
        } catch (e) {
            return true;
        }
    }

    function isStage8Invincible() {
        return isEnabled() && getStage8InvinciblePref();
    }

    function emitDevModeChange() {
        try {
            window.dispatchEvent(new CustomEvent('devmodechange', {
                detail: {
                    enabled: isEnabled(),
                    stage8Invincible: isStage8Invincible(),
                    tainted: isRunTainted()
                }
            }));
        } catch (e) {
            // ignore
        }
    }

    function setStage8Invincible(nextState) {
        const val = Boolean(nextState);
        try {
            localStorage.setItem(STORAGE_STAGE8_INVINCIBLE_KEY, val ? 'true' : 'false');
            if (val && isEnabled()) {
                markRunTainted();
            }
        } catch (e) {
            // ignore storage errors
        }
        syncUI();
        emitDevModeChange();
    }

    function setEnabled(nextState) {
        const enabled = Boolean(nextState);
        try {
            localStorage.setItem(STORAGE_ENABLED_KEY, enabled ? 'true' : 'false');
            if (enabled) {
                markRunTainted();
            }
        } catch (e) {
            // ignore storage errors
        }
        syncUI();
        emitDevModeChange();
    }

    function handleStage1Entry(username) {
        let landedViaJump = false;
        try {
            landedViaJump = sessionStorage.getItem(SESSION_JUMP_KEY) === '1';
            if (landedViaJump) {
                sessionStorage.removeItem(SESSION_JUMP_KEY);
            }
        } catch (e) {
            landedViaJump = false;
        }

        if (isEnabled() || landedViaJump) {
            markRunTainted();
            return { resetTimer: false, tainted: true };
        }

        // 若開發者模式已關閉，且不是透過跳關進入第一關，
        // 則清除上一輪的開發者標記並重置本輪起點時間，讓正式挑戰可正常記入排行榜。
        const wasTainted = isRunTainted();
        if (wasTainted) {
            try {
                localStorage.removeItem(STORAGE_TAINTED_KEY);
                if (username) {
                    localStorage.removeItem(`gameRunStartAt_${username}`);
                }
            } catch (e) {
                // ignore
            }
            return { resetTimer: true, tainted: false };
        }

        return { resetTimer: false, tainted: false };
    }

    function navigateTo(targetPath) {
        if (!isEnabled()) {
            setEnabled(true);
        } else {
            markRunTainted();
        }

        try {
            sessionStorage.setItem(SESSION_JUMP_KEY, '1');
            // 若目前未登入而欲跳轉至館內關卡或頁面，自動補上開發者臨時身份，避免被導回入口頁
            if (targetPath !== '/index.html' && !localStorage.getItem('loggedInUser')) {
                localStorage.setItem('loggedInUser', '開發者');
                localStorage.setItem('isGuest', 'true');
            }
        } catch (e) {
            // ignore
        }

        window.location.href = targetPath;
    }

    function isPanelOpen() {
        return panelOpen;
    }

    function setPanelOpen(open) {
        panelOpen = Boolean(open);
        if (uiRefs && uiRefs.panel && uiRefs.fab) {
            uiRefs.panel.classList.toggle('open', panelOpen);
            uiRefs.fab.setAttribute('aria-expanded', panelOpen ? 'true' : 'false');
        }
    }

    function injectStyles() {
        if (document.getElementById('dev-mode-styles')) return;
        const style = document.createElement('style');
        style.id = 'dev-mode-styles';
        style.textContent = `
            #dev-mode-root {
                position: fixed;
                left: max(1rem, env(safe-area-inset-left));
                bottom: max(1rem, env(safe-area-inset-bottom));
                z-index: 9500;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans TC", sans-serif;
                color: var(--text-main, #f3efe6);
            }

            .dev-fab {
                display: inline-flex;
                align-items: center;
                gap: 0.48rem;
                padding: 0.52rem 0.92rem;
                background: var(--frame-bg, rgba(15, 18, 26, 0.92));
                color: var(--text-main, #f3efe6);
                border: 1px solid var(--frame-border, rgba(212, 175, 55, 0.45));
                border-radius: 2px;
                font-size: 0.82rem;
                font-weight: 600;
                letter-spacing: 0.08em;
                cursor: pointer;
                backdrop-filter: blur(12px);
                box-shadow: 0 10px 28px rgba(0, 0, 0, 0.32);
                transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease, color 0.2s ease;
                user-select: none;
            }
            .dev-fab:hover {
                border-color: var(--accent, #d4af37);
                color: var(--accent, #d4af37);
                transform: translateY(-1px);
            }
            .dev-fab.is-on {
                border-color: var(--accent, #d4af37);
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.42), 0 0 18px rgba(212, 175, 55, 0.32);
            }

            .dev-status-dot {
                width: 8px;
                height: 8px;
                border-radius: 50%;
                background: #64748b;
                flex-shrink: 0;
                transition: background 0.2s ease, box-shadow 0.2s ease;
            }
            .dev-fab.is-on .dev-status-dot {
                background: #22c55e;
                box-shadow: 0 0 8px rgba(34, 197, 94, 0.85);
            }

            .dev-fab-badge {
                padding: 0.08rem 0.38rem;
                font-size: 0.68rem;
                font-weight: 700;
                letter-spacing: 0.08em;
                border-radius: 2px;
                background: rgba(148, 163, 184, 0.18);
                color: var(--text-sub, #9c9689);
            }
            .dev-fab.is-on .dev-fab-badge {
                background: var(--accent, #d4af37);
                color: #090a0f;
            }

            .dev-panel {
                position: absolute;
                left: 0;
                bottom: calc(100% + 0.6rem);
                width: min(356px, calc(100vw - 2rem));
                max-height: min(76dvh, 560px);
                overflow-y: auto;
                background: var(--frame-bg, rgba(15, 18, 26, 0.96));
                color: var(--text-main, #f3efe6);
                border: 1px solid var(--accent, #d4af37);
                border-radius: 2px;
                padding: 1rem 1rem 0.95rem;
                box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55), 0 0 28px rgba(212, 175, 55, 0.18);
                backdrop-filter: blur(16px);
                opacity: 0;
                transform: translateY(10px) scale(0.98);
                pointer-events: none;
                transition: opacity 0.2s ease, transform 0.2s ease;
                text-align: left;
            }
            .dev-panel.open {
                opacity: 1;
                transform: translateY(0) scale(1);
                pointer-events: auto;
            }

            .dev-panel-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 0.6rem;
                padding-bottom: 0.72rem;
                margin-bottom: 0.72rem;
                border-bottom: 1px solid var(--frame-inner-border, rgba(212, 175, 55, 0.25));
            }
            .dev-panel-title-wrap {
                display: flex;
                flex-direction: column;
                gap: 0.14rem;
            }
            .dev-panel-kicker {
                font-size: 0.65rem;
                letter-spacing: 0.24em;
                color: var(--accent, #d4af37);
                font-weight: 700;
            }
            .dev-panel-title {
                font-size: 0.96rem;
                font-weight: 600;
                letter-spacing: 0.1em;
                color: var(--text-main, #f3efe6);
            }

            .dev-header-controls {
                display: flex;
                align-items: center;
                gap: 0.45rem;
            }

            .dev-toggle-btn {
                display: inline-flex;
                align-items: center;
                gap: 0.42rem;
                padding: 0.32rem 0.68rem;
                border-radius: 2px;
                border: 1px solid var(--frame-border, rgba(212, 175, 55, 0.4));
                background: transparent;
                color: var(--text-sub, #9c9689);
                font-size: 0.76rem;
                font-weight: 700;
                letter-spacing: 0.08em;
                cursor: pointer;
                transition: all 0.2s ease;
            }
            .dev-toggle-btn:hover {
                border-color: var(--accent, #d4af37);
                color: var(--accent, #d4af37);
            }
            .dev-toggle-btn.is-on {
                background: var(--accent, #d4af37);
                border-color: var(--accent, #d4af37);
                color: #090a0f;
            }

            .dev-close-btn {
                width: 28px;
                height: 28px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                border-radius: 2px;
                border: 1px solid var(--frame-border, rgba(212, 175, 55, 0.35));
                background: transparent;
                color: var(--text-sub, #9c9689);
                font-size: 0.95rem;
                line-height: 1;
                cursor: pointer;
                transition: all 0.2s ease;
            }
            .dev-close-btn:hover {
                border-color: var(--accent, #d4af37);
                color: var(--accent, #d4af37);
            }

            .dev-notice {
                font-size: 0.76rem;
                line-height: 1.55;
                letter-spacing: 0.04em;
                padding: 0.52rem 0.68rem;
                margin-bottom: 0.82rem;
                border-radius: 2px;
                border: 1px solid var(--frame-inner-border, rgba(212, 175, 55, 0.28));
                background: rgba(212, 175, 55, 0.08);
                color: var(--text-sub, #9c9689);
            }
            .dev-notice.active {
                border-color: rgba(212, 175, 55, 0.55);
                background: rgba(212, 175, 55, 0.14);
                color: var(--text-main, #f3efe6);
            }
            .dev-notice.warn {
                border-color: rgba(245, 158, 11, 0.55);
                background: rgba(245, 158, 11, 0.12);
                color: var(--text-main, #f3efe6);
            }

            .dev-section-label {
                font-size: 0.7rem;
                font-weight: 700;
                letter-spacing: 0.16em;
                color: var(--text-sub, #9c9689);
                margin-bottom: 0.45rem;
                display: flex;
                align-items: center;
                justify-content: space-between;
            }

            .dev-jump-group {
                transition: opacity 0.2s ease;
            }
            .dev-jump-group.is-locked {
                opacity: 0.48;
            }

            .dev-general-grid {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 0.42rem;
                margin-bottom: 0.8rem;
            }
            .dev-stage-grid {
                display: grid;
                grid-template-columns: repeat(2, 1fr);
                gap: 0.42rem;
            }

            .dev-jump-btn {
                position: relative;
                display: flex;
                flex-direction: column;
                align-items: flex-start;
                justify-content: center;
                gap: 0.12rem;
                width: 100%;
                padding: 0.48rem 0.58rem;
                border-radius: 2px;
                border: 1px solid var(--frame-border, rgba(212, 175, 55, 0.34));
                background: rgba(128, 128, 128, 0.06);
                color: var(--text-main, #f3efe6);
                text-align: left;
                cursor: pointer;
                transition: border-color 0.18s ease, background 0.18s ease, transform 0.15s ease;
            }
            .dev-jump-btn:hover:not(:disabled) {
                border-color: var(--accent, #d4af37);
                background: rgba(212, 175, 55, 0.14);
                transform: translateY(-1px);
            }
            .dev-jump-btn:disabled {
                cursor: not-allowed;
            }
            .dev-jump-btn.is-current {
                border-color: var(--accent, #d4af37);
                background: rgba(212, 175, 55, 0.18);
                box-shadow: inset 0 0 0 1px rgba(212, 175, 55, 0.25);
            }

            .dev-jump-top {
                display: flex;
                align-items: center;
                justify-content: space-between;
                width: 100%;
                gap: 0.3rem;
            }
            .dev-jump-name {
                font-size: 0.8rem;
                font-weight: 700;
                letter-spacing: 0.06em;
                color: var(--text-main, #f3efe6);
                white-space: nowrap;
            }
            .dev-jump-code {
                font-size: 0.66rem;
                font-weight: 700;
                color: var(--accent, #d4af37);
                letter-spacing: 0.08em;
                font-variant-numeric: tabular-nums;
            }
            .dev-jump-desc {
                font-size: 0.69rem;
                color: var(--text-sub, #9c9689);
                letter-spacing: 0.03em;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                max-width: 100%;
            }
            .dev-current-tag {
                font-size: 0.62rem;
                font-weight: 700;
                padding: 0.04rem 0.3rem;
                border-radius: 2px;
                background: var(--accent, #d4af37);
                color: #090a0f;
                letter-spacing: 0.04em;
                flex-shrink: 0;
            }

            .dev-panel-footer {
                margin-top: 0.72rem;
                padding-top: 0.55rem;
                border-top: 1px solid var(--frame-inner-border, rgba(212, 175, 55, 0.2));
                font-size: 0.68rem;
                color: var(--text-sub, #9c9689);
                display: flex;
                justify-content: space-between;
                align-items: center;
                gap: 0.5rem;
            }

            .dev-assist-box {
                margin-bottom: 0.8rem;
            }
            .dev-assist-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 0.65rem;
                padding: 0.54rem 0.66rem;
                border-radius: 2px;
                border: 1px solid var(--frame-border, rgba(212, 175, 55, 0.34));
                background: rgba(128, 128, 128, 0.06);
                transition: border-color 0.2s ease, background 0.2s ease;
            }
            .dev-assist-row.is-active {
                border-color: rgba(34, 197, 94, 0.68);
                background: rgba(34, 197, 94, 0.12);
            }
            .dev-assist-info {
                display: flex;
                flex-direction: column;
                gap: 0.12rem;
                min-width: 0;
            }
            .dev-assist-title {
                font-size: 0.8rem;
                font-weight: 700;
                letter-spacing: 0.06em;
                color: var(--text-main, #f3efe6);
            }
            .dev-assist-desc {
                font-size: 0.68rem;
                color: var(--text-sub, #9c9689);
                letter-spacing: 0.03em;
            }
            .dev-assist-toggle {
                flex-shrink: 0;
                padding: 0.3rem 0.66rem;
                border-radius: 2px;
                border: 1px solid var(--frame-border, rgba(212, 175, 55, 0.4));
                background: transparent;
                color: var(--text-sub, #9c9689);
                font-size: 0.74rem;
                font-weight: 700;
                letter-spacing: 0.08em;
                cursor: pointer;
                transition: all 0.18s ease;
            }
            .dev-assist-toggle:hover:not(:disabled) {
                border-color: var(--accent, #d4af37);
                color: var(--accent, #d4af37);
            }
            .dev-assist-toggle.is-on {
                background: #22c55e;
                border-color: #22c55e;
                color: #052e16;
            }
            .dev-assist-toggle:disabled {
                cursor: not-allowed;
            }

            @media (max-width: 640px) {
                #dev-mode-root {
                    left: max(0.65rem, env(safe-area-inset-left));
                    bottom: max(0.65rem, env(safe-area-inset-bottom));
                }
                .dev-fab {
                    padding: 0.42rem 0.72rem;
                    font-size: 0.75rem;
                    gap: 0.38rem;
                }
                .dev-panel {
                    width: calc(100vw - 1.3rem);
                    padding: 0.85rem;
                }
            }
        `;
        document.head.appendChild(style);
    }

    function createDestinationButton(item, currentPath) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dev-jump-btn';
        btn.dataset.targetPath = item.path;

        const isCurrent = normalizePath(item.path) === currentPath;
        if (isCurrent) {
            btn.classList.add('is-current');
        }

        const top = document.createElement('div');
        top.className = 'dev-jump-top';

        const nameEl = document.createElement('span');
        nameEl.className = 'dev-jump-name';
        nameEl.textContent = item.label;
        top.appendChild(nameEl);

        if (isCurrent) {
            const curTag = document.createElement('span');
            curTag.className = 'dev-current-tag';
            curTag.textContent = '目前';
            top.appendChild(curTag);
        } else if (item.code) {
            const codeEl = document.createElement('span');
            codeEl.className = 'dev-jump-code';
            codeEl.textContent = `S${item.code}`;
            top.appendChild(codeEl);
        }

        const descEl = document.createElement('span');
        descEl.className = 'dev-jump-desc';
        descEl.textContent = item.desc;

        btn.appendChild(top);
        btn.appendChild(descEl);

        btn.addEventListener('click', () => {
            if (!isEnabled()) return;
            navigateTo(item.path);
        });

        return btn;
    }

    function syncUI() {
        if (!uiRefs) return;
        const enabled = isEnabled();
        const tainted = isRunTainted();
        const stage8Invincible = isStage8Invincible();
        const stage8Pref = getStage8InvinciblePref();

        uiRefs.fab.classList.toggle('is-on', enabled);
        uiRefs.fabBadge.textContent = enabled ? 'ON' : 'OFF';

        uiRefs.toggleBtn.classList.toggle('is-on', enabled);
        uiRefs.toggleBtn.textContent = enabled ? '已開啟 · 點擊關閉' : '已關閉 · 點擊開啟';
        uiRefs.toggleBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');

        uiRefs.jumpGroup.classList.toggle('is-locked', !enabled);
        uiRefs.jumpButtons.forEach((btn) => {
            btn.disabled = !enabled;
            btn.title = enabled ? `前往 ${btn.dataset.targetPath}` : '請先開啟開發者模式';
        });

        uiRefs.invincibleBtn.disabled = !enabled;
        uiRefs.invincibleBtn.classList.toggle('is-on', stage8Invincible);
        uiRefs.invincibleBtn.textContent = stage8Invincible ? '無敵：開' : (enabled ? '無敵：關' : (stage8Pref ? '無敵：開' : '無敵：關'));
        uiRefs.invincibleBtn.setAttribute('aria-pressed', stage8Invincible ? 'true' : 'false');
        uiRefs.invincibleBtn.title = enabled ? '切換第八關無敵模式' : '請先開啟開發者模式';
        uiRefs.invincibleRow.classList.toggle('is-active', stage8Invincible);

        if (enabled) {
            uiRefs.notice.className = 'dev-notice active';
            uiRefs.notice.textContent = '🛡️ 排行榜保護中：已啟用開發者模式，可任意跳關並使用第八關無敵，通關一律不寫入正式排行榜。';
            uiRefs.lockHint.textContent = '點擊即可跳轉';
        } else if (tainted) {
            uiRefs.notice.className = 'dev-notice warn';
            uiRefs.notice.textContent = '⚠️ 本輪已使用過開發者模式，本次通關不會寫入正式排行榜；若要恢復正式計分，請關閉後從第一關重新開始。';
            uiRefs.lockHint.textContent = '請先開啟上方開關';
        } else {
            uiRefs.notice.className = 'dev-notice';
            uiRefs.notice.textContent = '開啟後可一鍵直達全站各頁面與第 1～8 關，並支援第八關無敵；啟用開發者模式之場次一律不寫入正式排行榜。';
            uiRefs.lockHint.textContent = '請先開啟上方開關';
        }
    }

    function mountUI() {
        if (!document.body || document.getElementById('dev-mode-root')) return;

        injectStyles();

        const currentPath = normalizePath(window.location.pathname);

        const root = document.createElement('div');
        root.id = 'dev-mode-root';

        // 防止互動事件向上冒泡到關卡（如第三關的全域點擊／觸控監聽）
        ['mousedown', 'touchstart', 'click'].forEach((evtName) => {
            root.addEventListener(evtName, (e) => {
                e.stopPropagation();
            });
        });

        // 控制面板
        const panel = document.createElement('div');
        panel.className = 'dev-panel';
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', '開發者模式控制面板');

        const header = document.createElement('div');
        header.className = 'dev-panel-header';

        const titleWrap = document.createElement('div');
        titleWrap.className = 'dev-panel-title-wrap';
        titleWrap.innerHTML = `
            <span class="dev-panel-kicker">DEVELOPER MODE</span>
            <span class="dev-panel-title">開發者跳關面板</span>
        `;

        const controls = document.createElement('div');
        controls.className = 'dev-header-controls';

        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'dev-toggle-btn';
        toggleBtn.addEventListener('click', () => {
            setEnabled(!isEnabled());
        });

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'dev-close-btn';
        closeBtn.textContent = '✕';
        closeBtn.title = '收合面板';
        closeBtn.setAttribute('aria-label', '收合開發者面板');
        closeBtn.addEventListener('click', () => {
            setPanelOpen(false);
        });

        controls.appendChild(toggleBtn);
        controls.appendChild(closeBtn);
        header.appendChild(titleWrap);
        header.appendChild(controls);

        const notice = document.createElement('div');
        notice.className = 'dev-notice';

        const jumpGroup = document.createElement('div');
        jumpGroup.className = 'dev-jump-group';

        const generalLabel = document.createElement('div');
        generalLabel.className = 'dev-section-label';
        const generalTitle = document.createElement('span');
        generalTitle.textContent = '館內主要頁面';
        const lockHint = document.createElement('span');
        generalLabel.appendChild(generalTitle);
        generalLabel.appendChild(lockHint);

        const generalGrid = document.createElement('div');
        generalGrid.className = 'dev-general-grid';

        const stageLabel = document.createElement('div');
        stageLabel.className = 'dev-section-label';
        stageLabel.textContent = '關卡任意直達（STAGE 01 – 08）';

        const stageGrid = document.createElement('div');
        stageGrid.className = 'dev-stage-grid';

        const jumpButtons = [];
        GENERAL_DESTINATIONS.forEach((item) => {
            const b = createDestinationButton(item, currentPath);
            jumpButtons.push(b);
            generalGrid.appendChild(b);
        });
        STAGE_DESTINATIONS.forEach((item) => {
            const b = createDestinationButton(item, currentPath);
            jumpButtons.push(b);
            stageGrid.appendChild(b);
        });

        const assistBox = document.createElement('div');
        assistBox.className = 'dev-assist-box';

        const assistLabel = document.createElement('div');
        assistLabel.className = 'dev-section-label';
        assistLabel.textContent = '關卡輔助功能';

        const invincibleRow = document.createElement('div');
        invincibleRow.className = 'dev-assist-row';

        const invincibleInfo = document.createElement('div');
        invincibleInfo.className = 'dev-assist-info';
        invincibleInfo.innerHTML = `
            <span class="dev-assist-title">🛡️ 第八關無敵</span>
            <span class="dev-assist-desc">免疫碎鏡碰撞與移出畫框判定</span>
        `;

        const invincibleBtn = document.createElement('button');
        invincibleBtn.type = 'button';
        invincibleBtn.className = 'dev-assist-toggle';
        invincibleBtn.addEventListener('click', () => {
            if (!isEnabled()) return;
            setStage8Invincible(!getStage8InvinciblePref());
        });

        invincibleRow.appendChild(invincibleInfo);
        invincibleRow.appendChild(invincibleBtn);
        assistBox.appendChild(assistLabel);
        assistBox.appendChild(invincibleRow);

        jumpGroup.appendChild(assistBox);
        jumpGroup.appendChild(generalLabel);
        jumpGroup.appendChild(generalGrid);
        jumpGroup.appendChild(stageLabel);
        jumpGroup.appendChild(stageGrid);

        const footer = document.createElement('div');
        footer.className = 'dev-panel-footer';
        footer.innerHTML = '<span>捷徑：Alt + D 開關面板</span><span>不寫入排行榜</span>';

        panel.appendChild(header);
        panel.appendChild(notice);
        panel.appendChild(jumpGroup);
        panel.appendChild(footer);

        // 常駐左下角按鈕
        const fab = document.createElement('button');
        fab.type = 'button';
        fab.className = 'dev-fab';
        fab.setAttribute('aria-expanded', 'false');
        fab.title = '開啟或收合開發者模式面板 (Alt+D)';

        const dot = document.createElement('span');
        dot.className = 'dev-status-dot';
        const fabText = document.createElement('span');
        fabText.textContent = '🛠️ 開發者模式';
        const fabBadge = document.createElement('span');
        fabBadge.className = 'dev-fab-badge';

        fab.appendChild(dot);
        fab.appendChild(fabText);
        fab.appendChild(fabBadge);

        fab.addEventListener('click', () => {
            setPanelOpen(!panelOpen);
        });

        root.appendChild(panel);
        root.appendChild(fab);
        document.body.appendChild(root);

        uiRefs = { root, panel, fab, fabBadge, toggleBtn, notice, jumpGroup, jumpButtons, lockHint, invincibleRow, invincibleBtn };
        syncUI();

        // 若進入非第一關頁面時消費掉跳關標記
        if (currentPath !== '/main.html') {
            try {
                if (sessionStorage.getItem(SESSION_JUMP_KEY) === '1') {
                    sessionStorage.removeItem(SESSION_JUMP_KEY);
                }
            } catch (e) {
                // ignore
            }
        }
    }

    // 點擊面板外部可自動收合（但不干擾關卡正常點擊）
    document.addEventListener('click', (e) => {
        if (!panelOpen || !uiRefs) return;
        if (!uiRefs.root.contains(e.target)) {
            setPanelOpen(false);
        }
    });

    // Alt + D 快速展開/收合開發者面板，Esc 關閉面板
    document.addEventListener('keydown', (e) => {
        if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'd') {
            e.preventDefault();
            setPanelOpen(!panelOpen);
        } else if (e.key === 'Escape' && panelOpen) {
            setPanelOpen(false);
        }
    });

    // 跨分頁同步開發者模式開關狀態
    window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_ENABLED_KEY || e.key === STORAGE_TAINTED_KEY || e.key === STORAGE_STAGE8_INVINCIBLE_KEY) {
            syncUI();
            emitDevModeChange();
        }
    });

    window.DevMode = {
        isEnabled,
        isRunTainted,
        shouldSkipLeaderboard,
        isStage8Invincible,
        setStage8Invincible,
        setEnabled,
        navigateTo,
        handleStage1Entry,
        isPanelOpen,
        setPanelOpen
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mountUI);
    } else {
        mountUI();
    }
})();
