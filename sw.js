/* Pixel Arena service worker: network-only for game HTML and all Google Apps Script requests. */
const SW_VERSION = 'pixel-arena-network-first-2026.12.20.16';

self.addEventListener('install', event => {
  // 새 서비스워커를 대기 상태에 두지 않고 바로 활성화한다.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter(name => name.startsWith('pixel-arena-') && name !== SW_VERSION)
        .map(name => caches.delete(name))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Google Apps Script는 CORS/JSONP 처리에 맡기고 서비스워커 캐시를 거치지 않는다.
  if (url.hostname === 'script.google.com' || url.hostname.endsWith('.googleusercontent.com')) return;

  // GitHub Pages HTML 및 업데이트 확인 요청은 항상 네트워크에서 최신본을 가져온다.
  if (request.mode === 'navigate' || /\.html?$/i.test(url.pathname)) {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })));
  }
});
