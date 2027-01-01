// Aufruf wie smoke.js. Eigene PDFs: PDFS=/ordner node tests/leser.js [Bilder]. Erwartet 4125023.pdf, 6437441.pdf und 6424845.pdf von Lego (nicht im Repo).
const { chromium } = require("playwright"), assert = require("assert");
const P = process.env.PDFS, ordner = process.argv[2];
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true });
  const p = await ctx.newPage(), fehler = global.fehler = []; p.setDefaultTimeout(15000);
  p.on("pageerror", e => fehler.push(e.message)); p.on("console", m => { if (["error", "warning"].includes(m.type())) fehler.push(m.text()); });
  await p.addInitScript(() => { window.wach = 0; Object.defineProperty(navigator, "wakeLock", { value: { request: async () => { window.wach++; return { released: false, release: async () => { window.wach--; } }; } } }); });
  const bild = n => ordner && p.screenshot({ path: `${ordner}/${n}.png` });
  const seite = n => p.waitForFunction(n => { const c = document.querySelectorAll(".leser canvas"); return c.length === 1 && +c[0].dataset.seite === n; }, n);
  const bunt = () => p.evaluate(() => { const c = document.querySelector(".leser canvas"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, f = new Set(); for (let i = 0; i < d.length; i += 4004) f.add(d[i] >> 4 << 8 | d[i + 1] >> 4 << 4 | d[i + 2] >> 4); return f.size; });
  await p.goto("http://localhost:8765/");
  const satz = (nr, name) => ({ nr, name, thema: "X", jahr: 2000, teile: 1 });
  await p.evaluate(s => localStorage.kiste_v1 = JSON.stringify({ v: 1, sets: s }), [satz("7140-1", "X-wing"), satz("31058-1", "Dino"), satz("10497-1", "Explorer"), satz("6080-1", "Castle")]);
  await p.reload(); await p.waitForSelector(".karte");
  // Mehrere auf einmal, die App sortiert selbst
  await p.setInputFiles("#pdf", [`${P}/4125023.pdf`, `${P}/6437441.pdf`]);
  await p.waitForSelector("text=2 Anleitungen gespeichert"); assert.equal(await p.locator(".buch").count(), 2);
  // Keine PDF, und eine PDF ohne erkennbares Set
  await p.setInputFiles("#pdf", { name: "a.pdf", mimeType: "application/pdf", buffer: Buffer.from("nix") }); await p.waitForSelector("text=Ging nicht: a.pdf");
  await p.setInputFiles("#pdf", { name: "scan.pdf", mimeType: "application/pdf", buffer: require("fs").readFileSync(`${P}/4125023.pdf`) });
  await p.selectOption("#z-0", "6080-1"); await p.click("#z-ok"); await p.waitForFunction(() => document.querySelectorAll(".buch").length === 3);
  // Ein Heft: Kachel schlägt sofort auf
  await p.click('[data-nr="7140-1"] > a'); await seite(1); assert(await bunt() > 20); assert.equal(await p.evaluate(() => wach), 1); await bild("leser");
  await p.mouse.click(1100, 400); await seite(2); await p.keyboard.press("ArrowRight"); await seite(3); await p.mouse.click(60, 400); await seite(2);
  await p.mouse.move(800, 400); await p.mouse.down(); await p.mouse.move(600, 405, { steps: 4 }); await p.mouse.up(); await seite(3);
  for (let i = 0; i < 9; i++) await p.keyboard.press("ArrowRight"); await seite(12); assert(await bunt() > 20);
  assert(await p.evaluate(() => document.querySelector(".leser").classList.contains("nackt"))); await p.mouse.click(590, 300); await p.waitForTimeout(250);
  await p.click("[data-l=gross]"); await p.waitForFunction(() => document.querySelector(".leser canvas").width > 3000); await bild("leser-gross"); await p.click("[data-l=gross]");
  await p.mouse.click(590, 300); assert(await p.evaluate(() => document.querySelector(".leser").classList.contains("nackt"))); await p.waitForTimeout(250); await bild("leser-nackt"); await p.mouse.click(590, 300);
  await p.click("[data-l=zu]"); assert.equal(await p.evaluate(() => wach), 0);
  // Seite gemerkt, auch nach Neustart und ohne Netz
  await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await ctx.setOffline(true); await p.reload();
  await p.waitForSelector(".buch"); await p.click('[data-nr="7140-1"] > a'); await seite(12); await p.keyboard.press("Escape"); await p.waitForSelector(".leser", { state: "detached" }); await ctx.setOffline(false);
  // Mehrere Hefte: Auswahl
  await p.click('[data-nr="31058-1"] > a'); assert.equal(await p.locator("[data-lesen]").count(), 1); await bild("hefte-neu");
  await p.click("[data-heft-weg]"); assert.equal(await p.locator("[data-lesen]").count(), 0); await p.click("#meldung button"); assert.equal(await p.locator("[data-lesen]").count(), 1); await p.click("[data-zu]");
  // Das große Heft
  await p.setInputFiles("#pdf", `${P}/6424845.pdf`); await p.waitForSelector("text=1 Anleitung gespeichert", { timeout: 30000 });
  let t = Date.now(); await p.click('[data-nr="10497-1"] > a'); await seite(1); console.log("184 MB aufgeschlagen in", Date.now() - t, "ms");
  t = Date.now(); await p.locator(".leser input").evaluate(e => { e.value = 150; e.dispatchEvent(new Event("change")); }); await seite(150); console.log("Sprung auf Seite 150 in", Date.now() - t, "ms"); await p.waitForTimeout(500); assert(await bunt() > 20); await bild("leser-150");
  await p.setViewportSize({ width: 820, height: 1180 }); await p.waitForTimeout(1500); await bild("leser-hoch"); await p.click("[data-l=zu]");
  assert.deepEqual(fehler.filter(f => !/rebrickable|ERR_/.test(f)), []); console.log("Leser grün"); await b.close();
})().catch(e => { console.error(String(e), global.fehler); process.exit(1); });
