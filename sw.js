const SW_VERSION = 'pixel-arc-roguelike-2026.12.20.60';

self.addEventListener('install', event => {
  // 새 서비스 워커가 대기 상태에 머물지 않고 즉시 활성화되도록 합니다.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith('pixel-arc-roguelike-') && key !== SW_VERSION)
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
  const isVersionManifest = url.pathname.endsWith('/version.json');
  if (!isHtml && !isVersionManifest) return;

  // 브라우저의 디스크 캐시를 읽지 않고 최신 배포 파일을 요청합니다.
  event.respondWith((async () => {
    const response = await fetch(new Request(request, { cache: 'no-store' }));
    if (!response || response.type === 'opaque' || response.status === 0) return response;

    // 중간 캐시/CDN에도 HTML과 버전 파일을 보관하지 않도록 응답 정책을 명시합니다.
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    headers.set('Pragma', 'no-cache');
    headers.set('Expires', '0');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  })());
});
