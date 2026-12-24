const CACHE_NAME = "embervale-v1";
const ASSETS = [
  "./",
  "./manifest.json",
  "./css/style.css",
  "./assets/title-backdrop.webp",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./js/constants.js",
  "./js/rng.js",
  "./js/relics.js",
  "./js/levels.js",
  "./js/scores.js",
  "./js/sprites.js",
  "./js/combat.js",
  "./js/renderer.js",
  "./js/hd2d-shader.js",
  "./js/audio.js",
  "./js/engine.js",
  "./js/main.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  if (new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      }).catch(() => {
        if (event.request.mode === "navigate") {
          return caches.match("./");
        }
        return Response.error();
      });
    })
  );
});
