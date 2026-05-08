const CACHE_NAME = 'dijkstra-cache-v1';
const assets = ['./index.html', './style.css', './graph.js', './ui.js', './main.js', './manifest.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(assets)));
});

self.addEventListener('fetch', (e) => {
  e.respondWith(caches.match(e.request).then(res => res || fetch(e.request)));
});