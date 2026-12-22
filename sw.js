const SW_VERSION = 'pixel-arc-roguelike-2026.12.21.69';
const CACHE_PREFIX = 'pixel-arc-roguelike-';

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'PIXELARC_SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
  }
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(CACHE_PREFIX) && key !== SW_VERSION)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isHtml = request.mode === 'navigate' || /\.html?$/i.test(url.pathname);
  const isVersion = url.pathname.endsWith('/version.json');
  if (!isHtml && !isVersion) return;

  event.respondWith((async () => {
    // cache:'reload' bypasses the browser HTTP cache; Cache-Control also asks upstream
    // static hosts/CDNs to revalidate. No stale cached HTML is served on refresh.
    const headers = new Headers(request.headers);
    headers.set('Cache-Control', 'no-cache, no-store, max-age=0, must-revalidate');
    headers.set('Pragma', 'no-cache');
    const freshRequest = new Request(request, { cache: 'reload', headers });
    const response = await fetch(freshRequest);
    if (!response) throw new Error('Empty network response for PixelArc navigation');
    const outHeaders = new Headers(response.headers);
    outHeaders.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    outHeaders.set('Pragma', 'no-cache');
    outHeaders.set('Expires', '0');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: outHeaders
    });
  })());
});
