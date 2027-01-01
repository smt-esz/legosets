/* Kiste Service Worker. Bei jeder Auslieferung VERSION hier und APP_VERSION in app.js gleich hochzählen,
   auch wenn sich nur links.json oder sets.json ändert. Die neue Version wartet, bis man sie in der App lädt. */
const VERSION = "1.1.1";
const CACHE = "kiste-" + VERSION, BILDER = "kiste-bilder";
const CORE = ["./", "style.css", "app.js", "leser.js", "pdfjs/pdf.js", "pdfjs/pdf.worker.js", "pdfjs/openjpeg.wasm", "pdfjs/jbig2.wasm", "pdfjs/qcms_bg.wasm",
  "sets.json", "links.json", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png",
  "schrift-bricolage.woff2", "schrift-plexmono-500.woff2", "schrift-plexmono-700.woff2"];

self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: "reload" }))))));
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n.startsWith("kiste-") && n !== CACHE && n !== BILDER).map(n => caches.delete(n))))
  .then(() => self.clients.claim())));
self.addEventListener("message", e => { if (e.data === "uebernehmen") self.skipWaiting(); });
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.hostname === "cdn.rebrickable.com")
    return e.respondWith(caches.open(BILDER).then(c => c.match(url.href)).then(t => t || fetch(e.request)));
  if (url.origin !== location.origin) return;
  const ziel = e.request.mode === "navigate" ? "./" : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(ziel, { ignoreSearch: true })).then(t => t || fetch(e.request)));
});
