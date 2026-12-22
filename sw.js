// Service Worker: tüm dosyaları önbelleğe alır, uygulama çevrimdışı da açılır.
// Dosya değiştirirseniz CACHE sürümünü artırın (v2, v3 ...).
const CACHE = 'omr-v1';
const FILES = ['./', './index.html', './form.html', './manifest.json', './css/style.css',
  './js/layout.js', './js/omr.js', './js/scoring.js', './js/camera.js', './js/app.js',
  './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
