/* Service worker PAP-LFI — mise en cache minimale pour l'installation PWA.
   ⚠️ Règle d'or : ne JAMAIS mettre en cache les appels /api/* (données chiffrées
   et résultats en temps réel). On ne cache que la coquille de l'app.

   🔄 Bumper CACHE_VERSION à chaque mise à jour du front : l'ancien cache est
   supprimé à l'activation, ce qui force les téléphones à reprendre le code neuf. */

const CACHE_VERSION = 'v2026-12-04d';   // ⬅️ incrémenter à chaque livraison de front
const CACHE = 'pap-lfi-' + CACHE_VERSION;
const SHELL = [
  '/',
  '/manifest.webmanifest',
  '/fonts/anton-400-latin.woff2',
  '/fonts/anton-400-latin-ext.woff2',
  '/fonts/inter-400_900-latin.woff2',
  '/fonts/inter-400_900-latin-ext.woff2',
  '/js/config.js',
  '/js/state.js',
  '/js/utils.js',
  '/js/storage.js',
  '/js/api.js',
  '/js/views.js',
  '/js/saisie.js',
  '/js/addresses.js',
  '/js/stats.js',
  '/js/pwa.js',
  '/js/app.js',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
  '/favicon-32.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  // 🔒 Jamais de cache pour l'API (données sensibles / temps réel) ni pour les autres origines.
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  // Coquille de l'app : réseau d'abord (pour avoir la dernière version), cache en secours (hors-ligne).
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('/')))
  );
});
