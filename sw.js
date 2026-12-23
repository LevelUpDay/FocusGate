// FocusGate — Service Worker: avval tarmoq, internet bo'lmasa — kesh.
// Kesh xotirasi levelupday.github.io dagi boshqa saytlar bilan umumiy: faqat o'zimizning "focusgate-" keshlarga tegamiz.
const CACHE = 'focusgate-v16';
const SHELL = ['./', 'app.css', 'focusgate.css', 'app.js', 'desk.js', 'land.js', 'plus.js', 'focusgate.js', 'more.js', 'fg-icons.js', 'ui-icons.js', 'manifest.json', 'icons/logo.svg', 'icons/icon-192.png',
  'fonts/sofia-sans-latin.woff2', 'fonts/sofia-sans-extra-condensed-latin.woff2',
  'vendor/supabase-2.117.2.js', 'vendor/Sortable-1.15.0.min.js'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('focusgate-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Bildirishnoma bosildi — ochiq oynaga o'tamiz (more.js → push)
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((l) => (l[0] ? l[0].focus() : self.clients.openWindow('./'))));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/downloads/')) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const r = await fetch(e.request, { cache: 'no-cache' });
      if (r.ok) e.waitUntil(c.put(e.request.mode === 'navigate' && !u.pathname.endsWith('.html') ? './' : e.request, r.clone()));
      return r;
    } catch (err) {
      const hit = await c.match(e.request.mode === 'navigate' && !u.pathname.endsWith('.html') ? './' : e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
