// Service worker for the GitHub Pages version only (the downloaded file never registers it).
// Keeps a copy of the app so it opens offline after the first visit. Its scope is /silicon-sprint/,
// so it never touches the owner's other apps on the same noelchan127.github.io origin, and it only
// deletes caches whose names start with "silicon-sprint-". Offline, it only answers from its own cache.
const CACHE = "silicon-sprint-v1";
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("silicon-sprint-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Network first, so a new release shows up as soon as you're online; the saved copy is used offline.
self.addEventListener("fetch", e => {
  const req = e.request;
  // Only this app's own files (inside /silicon-sprint/), never the owner's other apps on the same site.
  if (req.method !== "GET" || !req.url.startsWith(self.registration.scope)) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) {
        const copy = res.clone(), u = new URL(req.url), scopePath = new URL(self.registration.scope).pathname;
        const isPage = u.pathname === scopePath || u.pathname === scopePath + "index.html";
        const copy2 = isPage ? res.clone() : null;
        e.waitUntil(caches.open(CACHE).then(c => isPage
          ? Promise.all([c.put("./", copy), c.put("./index.html", copy2)])
          : c.put(req, copy)).catch(() => {}));   // let the save finish
      }
      return res;
    }).catch(() => caches.open(CACHE).then(c => c.match(req, { ignoreSearch: true })
      .then(hit => hit || (req.mode === "navigate" ? c.match("./index.html") : Response.error()))))
  );
});
