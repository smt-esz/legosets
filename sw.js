/* Kiste Service Worker.
   VERSION und DATEIEN schreibt werkzeug/version.py, nicht von Hand ändern.
   Start immer vom Gerät, das Netz wird nur gefragt, wenn eine Datei wirklich fehlt.
   Eine neue Version wird erst übernommen, wenn jede Datei mit der richtigen Prüfsumme da ist, und wartet dann,
   bis man sie in der App lädt oder die App ganz neu startet. */
const VERSION = "1.5.0";
const DATEIEN = {
  "index.html": "1ed0b037aaf94fed",
  "style.css": "8492096fed3c43ec",
  "app.js": "007e07b18a82b229",
  "leser.js": "855a7fb98e713947",
  "teile.js": "3bc1c604a9c6755b",
  "schritte.js": "1e3fb18a6aa9dfc1",
  "album.js": "61908ccff86a3100",
  "links.json": "544568ebee44e337",
  "umbauten.json": "30e812e7ab224be3",
  "ideen.json": "44b77463c993935e",
  "teile/farben.json": "9a89156a11380b00",
  "sets.json": "5027f1d26279bae5",
  "manifest.webmanifest": "e9328599f93f3a0e",
  "icon-180.png": "7b051a0fcd4eef36",
  "icon-192.png": "03329bf7378cae1c",
  "icon-512.png": "defbfc741e670470",
  "schrift-bricolage.woff2": "d76a8e27a4f094d9",
  "schrift-plexmono-500.woff2": "4ae77c15808b998b",
  "schrift-plexmono-700.woff2": "5b13e036a50426cf",
  "pdfjs/pdf.js": "522ad2c83bc8a001",
  "pdfjs/pdf.worker.js": "b4c8353ded0d88d2",
  "pdfjs/openjpeg.wasm": "7ea4b2b04613370a",
  "pdfjs/jbig2.wasm": "466f45c2a61a6981",
  "pdfjs/qcms_bg.wasm": "663d86126d5f5fcb"
};
const CACHE = "kiste-" + VERSION, BILDER = "kiste-bilder";

async function pruefsumme(daten) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", daten))].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}
async function holen(name, summe, alte) {
  // Unverändertes aus der vorigen Version übernehmen, das spart bei jedem Update rund 4 MB
  for (const c of alte) {
    const t = await c.match(name);
    if (t && t.headers.get("X-Summe") === summe) return t;
  }
  // GitHub liefert kurz nach dem Hochladen manchmal noch alte Dateien. Dann mit Zusatz in der Adresse noch mal fragen.
  for (const url of [name, `${name}?v=${VERSION}`]) {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) continue;
    const daten = await r.arrayBuffer();
    if (await pruefsumme(daten) === summe)
      return new Response(daten, { headers: { "Content-Type": r.headers.get("Content-Type") || "application/octet-stream", "X-Summe": summe } });
  }
  throw new Error(name + " ist noch nicht so weit");
}
self.addEventListener("install", e => e.waitUntil((async () => {
  const namen = (await caches.keys()).filter(n => n.startsWith("kiste-") && n !== BILDER && n !== CACHE);
  const alte = await Promise.all(namen.map(n => caches.open(n)));
  const fertig = await Promise.all(Object.entries(DATEIEN).map(async ([n, s]) => [n, await holen(n, s, alte)]));
  // Erst jetzt speichern: entweder alles oder nichts
  const c = await caches.open(CACHE);
  await Promise.all(fertig.map(([n, r]) => c.put(n, r)));
})()));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith("kiste-") && n !== CACHE && n !== BILDER) await caches.delete(n);
  await self.clients.claim();
})()));
self.addEventListener("message", e => { if (e.data === "uebernehmen") self.skipWaiting(); });

const wurzel = new URL("./", self.location).pathname;
self.addEventListener("fetch", e => {
  const q = e.request, url = new URL(q.url);
  if (q.method !== "GET") return;
  if (url.hostname === "cdn.rebrickable.com")
    return e.respondWith(caches.open(BILDER).then(c => c.match(url.href)).then(t => t || fetch(q)).catch(() => Response.error()));
  // sw.js selbst kommt immer aus dem Netz, sonst sähe die App nie etwas Neues
  if (url.origin !== self.location.origin || !url.pathname.startsWith(wurzel) || url.pathname === self.location.pathname) return;
  const seite = q.mode === "navigate" && (url.pathname === wurzel || url.pathname === wurzel + "index.html");
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    return (await c.match(seite ? "index.html" : url.pathname)) || fetch(q);
  })());
});
