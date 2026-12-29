/* e-Hudur — service worker: cache fail app supaya boleh dibuka walaupun perlahan/luar talian.
   Permintaan ke Apps Script dan CDN TIDAK di-cache (data sentiasa dari server). */
const VERSI = 'ehudur-v6';
const FAIL_APP = [
  './', './index.html', './manifest.json',
  './css/style.css', './js/config.js', './js/api.js', './js/e-hudur.js', './js/event.js', './js/solat.js', './js/app.js',
  './assets/logo.png', './assets/icon-192.png', './assets/icon-512.png', './assets/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSI).then((c) => c.addAll(FAIL_APP)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nama) => Promise.all(nama.filter((n) => n !== VERSI).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Hanya fail sendiri (same-origin) dan GET. Apps Script, Google & CDN dibiarkan terus ke rangkaian.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Rangkaian dahulu (elak fail lama bercampur dengan fail baharu); cache hanya bila offline
  e.respondWith(
    fetch(e.request).then((resp) => {
      if (resp && resp.ok) { const salinan = resp.clone(); caches.open(VERSI).then((c) => c.put(e.request, salinan)); }
      return resp;
    }).catch(() => caches.match(e.request))
  );
});
