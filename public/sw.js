/* على الهوا — service worker: الشبكة الأول، والكاش لما النت يقطع */
const CACHE = 'alhawa-v1';
const SHELL = ['/', '/app.css', '/app.js', '/assets/styles.css', '/assets/sprite.js', '/manifest.webmanifest', '/assets/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()).catch(() => {}));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/share/') || url.pathname.startsWith('/admin')) return;

  /* pages and code: always try the network first so a deploy shows up immediately */
  const fresh = /\.(js|css|webmanifest)$/.test(url.pathname) || req.mode === 'navigate' || url.pathname === '/';
  if (fresh) {
    e.respondWith(
      fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        return res;
      }).catch(() => caches.match(req).then(hit => hit || caches.match('/')))
    );
    return;
  }
  e.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      return res;
    }).catch(() => hit))
  );
});

self.addEventListener('push', e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = {}; }
  const title = data.title || 'على الهوا';
  const body = data.body || 'فيه حاجة جديدة مستنياك';
  e.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/assets/icon-192.png',
    badge: '/assets/icon-192.png',
    dir: 'rtl',
    lang: 'ar',
    tag: data.tag || 'alhawa',
    data: { url: data.url || '/' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if (c.url.includes(location.origin)) { await c.focus(); if (c.navigate) c.navigate(url); return; } }
    await self.clients.openWindow(url);
  })());
});
