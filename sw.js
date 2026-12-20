/* Pixel Arena service worker: never cache game HTML or Google Apps Script API responses. */
const SW_VERSION = 'pixel-arena-network-first-2026.12.20.24';
self.addEventListener('install', event => {
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('pixel-arena-') && name !== SW_VERSION).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.hostname === 'script.google.com' || url.hostname.endsWith('.googleusercontent.com')) return;
  if (request.mode === 'navigate' || /\.html?$/i.test(url.pathname)) {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })));
    return;
  }
});
