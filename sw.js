/* Pixel Arc Roguelike service worker - do not cache HTML, version.json, or Apps Script API. */
const SW_VERSION = 'pixel-arc-roguelike-2026.12.20.21';
self.addEventListener('install', event => { self.skipWaiting(); });
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('pixel-arc-roguelike-') && key !== SW_VERSION).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/version.json') || request.mode === 'navigate' || /\\.html?$/i.test(url.pathname)) {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })));
  }
});
