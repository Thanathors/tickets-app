// Offline support. Pages and files of this site: network first (new versions show up at once),
// cached copy when offline. Google Fonts: cached copy first. GitHub API calls are never touched.
const CACHE = "tickets-v21";
const SHELL = ["./", "index.html", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "fonts/pixel-open-c.woff2",
  "js/github.js", "js/store.js", "js/sync.js", "js/undo.js", "js/filters.js", "js/views.js", "js/dnd.js", "js/bulk.js", "js/devlog.js", "js/dates.js", "js/todo.js", "js/notes.js", "js/wiki.js", "js/modal.js", "js/settings.js", "js/apps.js", "js/calendar.js", "js/home.js", "js/main.js", "js/native.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin === location.origin) {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })
      .then((hit) => hit || (req.mode === "navigate" ? caches.match("index.html") : Response.error()))));
    return;
  }

  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy));
      return res;
    })));
  }
});
