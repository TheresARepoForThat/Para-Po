/* AI-WRITTEN (Claude): this whole file.
   Keeps a copy of the app on the phone, so it opens with no signal. It always
   tries the internet first, so people get new versions right away. */
const SAVED = 'para-po-1';
const FILES = ['./', 'index.html', 'style.css', 'icon.svg', 'manifest.webmanifest', 'icons/192.png', 'js/address.js', 'js/app.js', 'js/art.js', 'js/map.js', 'js/planner.js', 'js/store.js', 'data/routes.json', 'data/land.json', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css'];

self.addEventListener('install', (event) => event.waitUntil(caches.open(SAVED).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    fetch(request)
      .then((answer) => {
        if (answer.ok) {
          const copy = answer.clone();
          event.waitUntil(caches.open(SAVED).then((cache) => cache.put(request, copy)));
        }
        return answer;
      })
      .catch(() => caches.match(request, { ignoreSearch: true }).then((saved) => saved || caches.match('./')))
  );
});
