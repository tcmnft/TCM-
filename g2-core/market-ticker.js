/* Read-only display quotes. This component never supplies prices to wallet or trading code. */
(() => {
    'use strict';
    const bar = document.getElementById('marketTicker');
    if (!bar) return;
    const dashboard = bar.dataset.scope === 'dashboard';
    const symbols = ['BTC','BNB','SOL'];
    const url = 'https://data-api.binance.vision/api/v3/ticker/price?symbols=' +
        encodeURIComponent(JSON.stringify(symbols.map(s => s + 'USDT')));
    const format = new Intl.NumberFormat('en-US', {minimumFractionDigits:2, maximumFractionDigits:2});
    let revision = 0, timer, pending, lastQuotes, lastRead = 0;
    function clear() {
        ++revision;
        clearTimeout(timer);
        pending?.abort();
        pending = null;
        bar.hidden = true;
        bar.replaceChildren();
        bar.removeAttribute('aria-label');
    }
    function display(items, prices) {
        const track = document.createElement('div'), group = document.createElement('div');
        track.className = 'ticker-track';
        group.className = 'tcm-run';
        for (const [key, value] of items) {
            const item = document.createElement('span');
            item.className = prices ? 't-item' : 'tcm-note';
            if (prices) {
                const price = document.createElement('span');
                price.textContent = value;
                item.append(key+' ', price);
            } else {
                item.dataset.key = key;
                item.textContent = value;
            }
            group.append(item);
        }
        const duplicate = group.cloneNode(true);
        duplicate.setAttribute('aria-hidden','true');
        track.append(group,duplicate);
        if (!prices) track.style.setProperty('--ticker-duration', Math.max(14,group.textContent.length / 5)+'s');
        bar.setAttribute('aria-label', prices ? 'BTC, BNB and SOL prices in USDT' : 'Dashboard announcement');
        bar.replaceChildren(track);
        bar.hidden = false;
    }
    function prices(values) {
        display(symbols.map((s,i) => [s, values ? '$'+format.format(values[i]) : '—']),true);
    }
    async function quote(id) {
        if (id !== revision || document.hidden) return;
        const remaining = Math.max(0,60000 - (Date.now()-lastRead));
        if (remaining > 0) {
            prices(lastQuotes);
            timer = setTimeout(() => quote(id),remaining);
            return;
        }
        const controller = new AbortController();
        pending = controller;
        const deadline = setTimeout(() => controller.abort(),8000);
        try {
            const response = await fetch(url, {signal:controller.signal,cache:'no-store',credentials:'omit',
                referrerPolicy:'no-referrer',redirect:'error'});
            if (!response.ok) throw Error();
            const rows = await response.json();
            if (!Array.isArray(rows) || rows.length !== symbols.length) throw Error();
            const result = symbols.map(s => Number(rows.find(r => r.symbol === s+'USDT')?.price));
            if (!result.every(v => Number.isFinite(v) && v > 0)) throw Error();
            if (id === revision) lastQuotes = result;
        } catch {
            if (id === revision) lastQuotes = null;
        } finally {
            clearTimeout(deadline);
            if (id === revision) {
                pending = null;
                lastRead = Date.now();
                prices(lastQuotes);
                timer = setTimeout(() => quote(id),60000);
            }
        }
    }
    async function refresh() {
        clear();
        if (document.hidden) return;
        const id = revision;
        if (dashboard) {
            let config;
            try { config = await window.fetchAPI('/dashboard-ticker'); }
            catch { return; }
            if (id !== revision || document.hidden || config?.success !== true || config.enabled !== true) return;
            if (config.mode === 'promo') {
                const rows = ['label','address','promo'].map(key=>[key,config[key]])
                    .filter(([,value])=>typeof value === 'string' && value.trim());
                if (rows.length) display(rows,false);
                return;
            }
            if (config.mode !== 'prices') return;
        }
        prices(Date.now()-lastRead < 60000 ? lastQuotes : null);
        await quote(id);
    }
    if (dashboard) {
        window.socket?.on('dashboard_ticker_changed',refresh);
        window.socket?.on('connect',refresh);
        window.addEventListener('storage',event=>{
            if (!event.key || ['uid','token'].includes(event.key)) clear();
        });
    }
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('pagehide',clear);
    window.addEventListener('pageshow',event=>{if(event.persisted) void refresh();});
    void refresh();
})();
