// Service worker: app shell em cache para abrir offline; bibliotecas de CDN em cache sob demanda.
const VERSION = 'gibiteca-v6';
const SHELL = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/app.js', 'js/db.js', 'js/store.js', 'js/catalog.js', 'js/metadata.js', 'js/formats.js',
  'js/sources.js', 'js/segments.js', 'js/achievements.js', 'js/reader.js', 'js/ui.js',
  'js/discover.js', 'js/discover-views.js', 'js/match.js', 'js/cloud.js', 'js/extras.js', 'js/panels.js',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png',
];
const CDN = /^https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === location.origin) {
    // Rede primeiro (pega atualizações), cache como reserva offline.
    e.respondWith(fetch(request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(request, copy)); }
      return res;
    }).catch(() => caches.match(request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
  } else if (CDN.test(request.url)) {
    e.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((res) => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(request, copy)); }
      return res;
    })));
  }
});
