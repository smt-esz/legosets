// Start, Offline und Updates. Eigener Server: node tests/start.js
const http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert"), crypto = require("crypto");
const { chromium } = require("playwright");
const W = path.join(__dirname, ".."), ART = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm" };
let bremse = 0, aendern = (n, d) => d; const geholt = [];
const server = http.createServer((q, r) => setTimeout(() => {
  const n = q.url.split("?")[0].replace("/legosets/", "") || "index.html", f = path.join(W, n);
  geholt.push(n);
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": ART[path.extname(f)] || "application/octet-stream", "Cache-Control": "max-age=600" });
  r.end(aendern(n, fs.readFileSync(f)));
}, bremse));
(async () => {
  await new Promise(ok => server.listen(0, ok));
  const U = `http://localhost:${server.address().port}/legosets/`, b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  let p; const fehler = [];
  const auf = async () => { if (p) await p.close(); p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on("pageerror", e => fehler.push(e.message)); const t = Date.now(); await p.goto(U, { waitUntil: "commit" }); await p.waitForSelector(".karte, #leer:not([hidden])"); return Date.now() - t; };
  const version = () => p.evaluate(() => APP_VERSION), lager = () => p.evaluate(() => caches.keys());
  await auf(); const jetzt = await version();
  await p.evaluate(() => { localStorage.kiste_v1 = JSON.stringify({ sets: Array.from({ length: 30 }, (_, i) => ({ nr: i ? `9${i}-1` : "60450-1", name: "Set " + i })) }); });
  await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => navigator.serviceWorker.controller);
  await auf(); await p.waitForTimeout(400);
  // Der zweite Start zeigt sofort den deutschen Namen, auch bevor links.json da ist
  bremse = 5000; geholt.length = 0;
  const t = await auf(); console.log("Start bei 5 s Netzverzögerung:", t, "ms"); assert(t < 1500, "Start wartet auf das Netz");
  assert.equal(await p.textContent('[data-nr="60450-1"] h3'), "Radlader");
  bremse = 0; await p.waitForTimeout(300);
  // Nichts lässt sich verschieben, nur die Liste rollt
  await p.mouse.move(700, 500); await p.mouse.wheel(0, 900); await p.waitForTimeout(300);
  let m = await p.evaluate(() => ({ seite: scrollY, liste: document.querySelector("#rollen").scrollTop, kopf: document.querySelector(".kopf").getBoundingClientRect().top, hoehe: document.documentElement.scrollHeight - innerHeight }));
  assert.equal(m.seite, 0); assert.equal(m.hoehe, 0); assert(m.liste > 300); assert.equal(m.kopf, 20);
  await p.mouse.move(100, 60); await p.mouse.wheel(0, 900); await p.evaluate(() => scrollTo(0, 500)); assert.equal(await p.evaluate(() => scrollY), 0);
  for (const s of ["html", "body"]) assert.equal(await p.evaluate(s => getComputedStyle(document.querySelector(s)).backgroundColor, s), "rgb(247, 198, 47)");
  // Ohne Netz ganz neu starten
  await ctx.setOffline(true); await auf(); await p.click("#sichern-auf"); await p.waitForSelector("text=Läuft auch ohne Internet."); await p.click("#s-version"); await p.waitForSelector("text=Kein Internet"); await p.click("[data-zu]");
  await p.click('[data-nr="60450-1"] > a'); await p.click(".hefte a >> nth=0"); await p.waitForSelector("text=Das geht nur mit Internet"); await ctx.setOffline(false);
  // GitHub hat schon die neue sw.js, aber noch die alte app.js: nichts übernehmen
  const appNeu = d => Buffer.from(d.toString().replace(`VERSION = "${jetzt}"`, 'VERSION = "9.9.9"'));
  const summe = crypto.createHash("sha256").update(appNeu(fs.readFileSync(W + "/app.js"))).digest("hex").slice(0, 16);
  const swNeu = d => Buffer.from(d.toString().replace(`VERSION = "${jetzt}"`, 'VERSION = "9.9.9"').replace(/"app\.js": "[^"]+"/, `"app.js": "${summe}"`));
  aendern = (n, d) => n === "sw.js" ? swNeu(d) : d;
  await auf(); await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()).catch(() => {})); await p.waitForTimeout(1200);
  assert(!(await lager()).includes("kiste-9.9.9"), "Halbes Update gespeichert"); assert(await p.isHidden("#update"));
  // Jetzt ist alles da: Hinweis, Knopf, neue Version, nur Geändertes geladen, Daten bleiben
  aendern = (n, d) => n === "sw.js" ? swNeu(d) : n === "app.js" ? appNeu(d) : d; geholt.length = 0;
  await p.click("#sichern-auf"); await p.click("#s-version"); await p.waitForSelector("text=Version 9.9.9 ist da"); assert.equal(await version(), jetzt);
  assert(!geholt.includes("sets.json") && !geholt.includes("pdfjs/pdf.worker.js"), "Unverändertes neu geladen");
  await p.click("#meldung button"); await p.waitForFunction(() => typeof APP_VERSION !== "undefined" && APP_VERSION === "9.9.9"); await p.waitForSelector(".karte");
  assert.equal(await p.locator(".karte").count(), 30); await p.waitForFunction(async () => (await caches.keys()).filter(k => k !== "kiste-bilder").join() === "kiste-9.9.9");
  assert.deepEqual(fehler, []); console.log("Start grün"); await b.close(); server.close();
})().catch(e => { console.error(String(e)); process.exit(1); });
