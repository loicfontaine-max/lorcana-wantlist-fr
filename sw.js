const CACHE_NAME = "lorcana-wantlist-v27";
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./assets/style.css?v=20261225d",
  "./assets/app.js?v=20261225d",
  "./assets/icon.svg",
  "./manifest.json"
];
const DATA_FILES = [
  "lorcery_collection.csv",
  "meta.json",
  "promos_catalog.json",
  "cards_names_fr.json",
  "cards_rarities.json",
  "prices_cardmarket.json",
  "history.json"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(STATIC_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for data and HTML/JS/CSS so updates appear immediately online, with offline fallback
  const isData = DATA_FILES.some(f => url.pathname.endsWith(f));
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.status === 200) {
          const clone = res.clone();
          const cacheKey = isData ? new Request(url.origin + url.pathname) : req;
          caches.open(CACHE_NAME).then(cache => cache.put(cacheKey, clone));
        }
        return res;
      })
      .catch(() => {
        const fallbackKey = isData ? new Request(url.origin + url.pathname) : req;
        return caches.match(fallbackKey).then(cached => cached || caches.match("./index.html"));
      })
  );
});
