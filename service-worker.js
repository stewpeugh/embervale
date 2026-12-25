const CACHE_NAME = "embervale-v3";
const ASSETS = [
  "./",
  "./manifest.json",
  "./css/style.css",
  "./assets/title-backdrop.webp",
  "./assets/sprites/hero-front.webp",
  "./assets/sprites/hero-back.webp",
  "./assets/sprites/hero-slash.webp",
  "./assets/sprites/archer-front.webp",
  "./assets/sprites/archer-back.webp",
  "./assets/sprites/archer-attack.webp",
  "./assets/sprites/mage-front.webp",
  "./assets/sprites/mage-back.webp",
  "./assets/sprites/mage-attack.webp",
  "./assets/sprites/enemy-sentinel.webp",
  "./assets/sprites/enemy-lancer.webp",
  "./assets/sprites/enemy-ronin.webp",
  "./assets/sprites/enemy-onmyoji.webp",
  "./assets/sprites/enemy-golem.webp",
  "./assets/sprites/enemy-wisp.webp",
  "./assets/sprites/enemy-ember_knight.webp",
  "./assets/sprites/boss-stone_warden.webp",
  "./assets/sprites/boss-astral_archon.webp",
  "./assets/sprites/archon-wing.webp",
  "./assets/sprites/prop-pillar.webp",
  "./assets/sprites/prop-arch.webp",
  "./assets/sprites/prop-torii.webp",
  "./assets/sprites/prop-tree.webp",
  "./assets/sprites/prop-sakura.webp",
  "./assets/sprites/prop-lantern.webp",
  "./assets/sprites/prop-brazier.webp",
  "./assets/sprites/prop-crystal_spire.webp",
  "./assets/sprites/prop-obelisk.webp",
  "./assets/sprites/prop-urn.webp",
  "./assets/sprites/prop-chest.webp",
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
