/* Funcionamiento sin conexión. En cada cambio, sube VERSION (v1, v2, v3…). */
const VERSION = 'v4';
const CACHE = 'snake-' + VERSION;

const ARCHIVOS = [
  './',
  'index.html',
  'styles.css',
  'game.js',
  'app.js',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'manrope.woff2',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ARCHIVOS.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(claves => Promise.all(
        claves.filter(k => k.startsWith('snake-') && k !== CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true, cacheName: CACHE }).then(r => {
      if (r) return r;
      return fetch(req).catch(() => {
        if (req.mode === 'navigate') return caches.match('index.html', { cacheName: CACHE });
        return Response.error();
      });
    })
  );
});
