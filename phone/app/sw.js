// Keeps the app on the phone, so that it opens at once and without a connection, and shows notifications on an
// iPhone older than iOS 18.4. VERSION and FILES are filled in by build.mjs, so every new version is a new file.
const VERSION = 'dev'; const FILES = [];
const CACHE = `ripen-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(url.pathname, { ignoreSearch: true })) || fetch(e.request)));
});

self.addEventListener('push', (e) => {
  let n = {}; try { n = e.data.json().notification || {}; } catch { /* something is shown anyway, or iOS ends the sign-up */ }
  e.waitUntil(self.registration.showNotification(n.title || 'Ripen', { body: n.body || 'Your session is over.', tag: n.tag || 'ripen', icon: '/icon-192.png', data: { to: n.navigate || '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((open) => (open[0] ? open[0].focus() : self.clients.openWindow('/'))));
});
