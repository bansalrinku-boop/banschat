// BansChat service worker: keeps the app screens available offline and makes it installable.
// Messages always come live from the server; only the app files are cached.
const CACHE = 'banschat-v2.4.1';
const FILES = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './css/style.css',
  './js/config.js', './js/core.js', './js/alerts.js', './js/auth.js', './js/chats.js', './js/chat.js',
  './js/people.js', './js/admin.js', './js/settings.js', './js/extras.js', './js/groups.js', './js/push.js', './js/tools.js', './js/main.js'];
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

// Alerts when the app is closed (sent by the back office through Firebase).
self.addEventListener('push', (e) => {
  let d = {};
  try { const j = e.data ? e.data.json() : {}; d = j.data || j.notification || j; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    if (list.some((c) => c.visibilityState === 'visible' && c.focused)) return; // app is on screen: it shows the message itself
    return self.registration.showNotification(d.title || 'BansChat', {
      body: d.body || 'New message', tag: d.chatId || 'banschat', renotify: true,
      icon: './icon-192.png', badge: './icon-192.png', data: { open: d.open || '' }
    });
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const open = (e.notification.data && e.notification.data.open) || '';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const c = list[0];
    if (c) { c.postMessage({ open }); return c.focus(); }
    return self.clients.openWindow('./' + (open ? '?chat=' + encodeURIComponent(open) : ''));
  }));
});
