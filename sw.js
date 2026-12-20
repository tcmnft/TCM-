'use strict';

const PREFIX = 'tcm-presentation-';
const CACHE = PREFIX + 'v1';
// Only these public presentation files may enter Cache Storage.
const assets = new Map([
    ['/g2-core/install.js', /^(?:text|application)\/javascript$/i],
    ['/g2-core/tcm-brand.css', /^text\/css$/i],
    ['/g2-core/responsive.css', /^text\/css$/i],
    ['/g2-core/tcm-cube.svg', /^image\/svg\+xml$/i],
    ...[180, 192, 512].map(size => [`/g2-core/tcm-${size}.png`, /^image\/png$/i])
]);

// Avoid a second, stale browser memory cache bypassing the worker on the next page.
function revalidate(response) {
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'no-cache');
    return new Response(response.body, { headers });
}

self.addEventListener('activate', event => {
    event.waitUntil(caches.keys().then(keys => Promise.all(
        keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key))
    )));
});

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    // Navigation always goes to the network. Never persist HTML or form responses.
    if (request.mode === 'navigate' && /^\/(?:Android\/)?(?:(?:index|Signup|Dashboard)\.html)?$/.test(url.pathname)) {
        event.respondWith(fetch(request, { cache: 'no-store' }));
        return;
    }
    const mime = assets.get(url.pathname);
    if (!mime || url.search || !['image', 'style', 'script'].includes(request.destination) ||
        request.headers.has('Authorization') || request.headers.has('Range')) return;

    event.respondWith(fetch(request, { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer' }).then(response => {
        if (response.status === 200 && response.type === 'basic' && !response.redirected && response.url === url.href &&
            mime.test((response.headers.get('content-type') || '').split(';')[0].trim()) &&
            !/no-store|no-cache|private/i.test(response.headers.get('cache-control') || '')) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE).then(cache => cache.put(url.href, copy)).catch(() => {}));
            return revalidate(response);
        }
        return response;
    }, async error => {
        const saved = await caches.match(url.href, { cacheName: CACHE });
        if (saved) return revalidate(saved);
        throw error;
    }));
});
