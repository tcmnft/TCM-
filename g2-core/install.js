(() => {
    'use strict';
    const ua = navigator.userAgent;
    const web = ['https://tcmnft.in', 'https://www.tcmnft.in'].includes(location.origin);
    const local = ['http:', 'https:'].includes(location.protocol) && ['localhost', '127.0.0.1'].includes(location.hostname);
    if ((!web && !local) || /\bwv\b|TCMNFT\//i.test(ua)) return;

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }

    const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const safari = /Version\/\S+.*Safari\//i.test(ua) &&
        !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA\/|FBAN|FBAV|Instagram|YaBrowser/i.test(ua);
    if (!ios || !safari || navigator.standalone || matchMedia('(display-mode: standalone)').matches) return;

    const dismissed = 'tcm_ios_install_dismissed';
    try { if (localStorage.getItem(dismissed)) return; } catch {}
    const host = document.querySelector('.login-container, #view-my');
    if (!host) return;
    const banner = document.createElement('aside');
    banner.id = 'iosInstallBanner';
    banner.setAttribute('aria-label', 'Install TCM NFT');
    banner.style.cssText = 'display:flex;align-items:center;gap:10px;margin:0 auto 16px;max-width:420px;padding:12px 8px 12px 14px;' +
        'background:var(--card,var(--bg-card));color:var(--text-main);border:1px solid #0da99f55;border-radius:18px;' +
        'box-shadow:0 5px 18px #06345812;text-align:left;font-size:13px;line-height:1.5';
    banner.innerHTML = `
        <img src="/g2-core/tcm-180.png" width="38" height="38" style="border-radius:10px" alt="">
        <div style="flex:1;min-width:0">
            <strong style="font-size:15px">Install TCM NFT</strong>
            <div>1. Tap Share.</div>
            <div>2. Choose Add to Home Screen.</div>
        </div>
        <button type="button" aria-label="Dismiss install guide"
            style="align-self:flex-start;flex:0 0 44px;height:44px;color:inherit;font-size:18px;border:0;background:none;cursor:pointer">✕</button>`;
    banner.querySelector('button').addEventListener('click', () => {
        banner.remove();
        try { localStorage.setItem(dismissed, '1'); } catch {}
    });
    host.prepend(banner);
})();
