// Service worker de Pasaporte English: guarda la app para que funcione sin conexión.
// Cambia CACHE (por ejemplo a "pasaporte-v5") cada vez que publiques cambios.
const CACHE = "pasaporte-v34";
const ASSETS = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "data/tutor.json",
  "data/karaoke.json",
  "data/viajes.json", "data/escenas.json", "data/mision.json",
  "data/m1.json", "data/m2.json", "data/m3.json", "data/m4.json", "data/m5.json", "data/m6.json", "data/m7.json", "data/m8.json", "data/m9.json", "data/m10.json", "data/m11.json", "data/m12.json", "data/m13.json", "data/m14.json", "data/m15.json", "data/m16.json", "data/m17.json", "data/m18.json", "data/m19.json", "data/m20.json", "data/m21.json", "data/m22.json", "data/m23.json", "data/m24.json", "data/m25.json", "data/m26.json", "data/m27.json", "data/m28.json", "data/m29.json", "data/m30.json"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS.map(u => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;               // el tutor (POST) siempre va a la red
  const url = new URL(req.url);
  if (url.pathname.includes("/api/")) return;
  const sameOrigin = url.origin === self.location.origin;
  // Consultas a otros sitios (traductor, diccionario…): siempre a la red. Antes se guardaban
  // ignorando la palabra buscada y el diccionario mostraba la traducción de otra palabra.
  if (!sameOrigin && url.search && url.hostname !== "fonts.googleapis.com") return;

  // La página y los datos: primero internet (para ver siempre lo último); sin conexión, la copia guardada.
  if (req.mode === "navigate" || (sameOrigin && /\.(html|json)$/.test(url.pathname))) {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.ok) caches.open(CACHE).then(cache => cache.put(req, res.clone()));
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("./")))
    );
    return;
  }

  // Íconos, fuentes y demás: copia guardada al instante y actualización en segundo plano.
  event.respondWith(
    caches.open(CACHE).then(cache =>
      cache.match(req, { ignoreSearch: true }).then(cached => {
        const network = fetch(req)
          .then(res => {
            if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })
    )
  );
});
