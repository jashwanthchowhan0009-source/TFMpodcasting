// Keeps the scanner opening even with no network. Bump V whenever a file here changes.
const V = 'tfm-gate-4';
const SHELL = ['./', 'gate.css?v=1', 'gate.js?v=4', 'jsqr.js?v=1', 'manifest.webmanifest', 'icon-192.png', '../content.js?v=20261228f', '../fonts/poppins-latin-600-normal.woff2', '../fonts/poppins-latin-700-normal.woff2', '../fonts/poppins-latin-800-normal.woff2'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('tfm-gate-') && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // newest page when online, saved one when not
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('./')));
  else e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
