/* Executive Impact — Service Worker（オフライン対応）
 * ROI Simulator の sw.js と同じ方式（版ごとのキャッシュ + キャッシュ優先）。名前と適用範囲は別にしてある。
 * ★アプリを更新したら VERSION を上げる（js/app.js の APP_VERSION と同じ値）。
 */
const VERSION = '1.1.0';
const CACHE_PREFIX = 'executive-impact-';         // ROI Simulator（roi-simulator-*）や他アプリのキャッシュとは名前で分ける
const CACHE_NAME = CACHE_PREFIX + VERSION;
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/engine.js',
  './js/format.js',
  './js/ui.js',
  './js/app.js',
  './img/sunset-sea.webp',
  './img/splash.webp',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !req.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch (e) {
      if (req.mode === 'navigate') {
        const page = await cache.match('./index.html');
        if (page) return page;
      }
      return new Response('', { status: 504, statusText: 'offline' });
    }
  })());
});
