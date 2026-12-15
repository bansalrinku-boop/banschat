// BansChat service worker: keeps the app screens available offline and makes it installable.
// Messages always come live from the server; only the app files are cached.
const CACHE = 'banschat-v2.1';
const FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './css/style.css',
  './js/config.js', './js/core.js', './js/alerts.js', './js/auth.js', './js/chats.js', './js/chat.js',
  './js/people.js', './js/admin.js', './js/settings.js', './js/main.js'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'bc-files').map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/__bc_file/')) return;
  // Network first, so updates show right away; cached copy when offline.
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html'))));
});
