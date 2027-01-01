// Aufruf: python3 -m http.server 8765 im Repo-Ordner, dann node tests/smoke.js [Ordner für Bilder]
const { chromium } = require("playwright");
const fs = require("fs"), assert = require("assert");
const URL_ = "http://localhost:8765/", ordner = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
  const p = await ctx.newPage(), fehler = []; p.setDefaultTimeout(8000);
  p.on("pageerror", e => fehler.push(e.message));
  p.on("console", m => { if (m.type() === "error" && !m.location().url.startsWith("https://cdn.rebrickable.com/")) fehler.push(m.text()); });
  p.on("response", r => { if (r.status() >= 400 && !r.url().startsWith("https://cdn.rebrickable.com/")) fehler.push(r.status() + " " + r.url()); });
  const bild = async n => { if (ordner) { await p.waitForFunction(() => [...document.images].every(i => i.complete), null, { timeout: 5000 }).catch(() => {}); await p.waitForTimeout(250); await p.screenshot({ path: `${ordner}/${n}.png` }); } };
  const breit = async w => assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Überlauf nach rechts " + w);
  const stand = () => p.evaluate(() => JSON.parse(localStorage.kiste_v1));
  await p.goto(URL_); await bild("leer");
  await p.click("[data-neu]");
  for (const nr of ["10497", "75192", "21309", "42100", "31058", "7140", "60337", "10295", "6080"]) {
    await p.fill("#eingabe", nr);
    await p.click(`[data-dazu="${nr}-1"]`);
  }
  await p.fill("#eingabe", "42115"); await p.waitForSelector("[data-dazu]"); await bild("hinzufuegen");
  await p.fill("#eingabe", "10497"); await p.click('[data-dazu="10497-1"]'); await p.click("#meldung button");
  assert.equal((await stand()).sets.find(s => s.nr === "10497-1").anzahl, 2);
  await p.click('[data-art="name"]'); await p.fill("#eingabe", "fire station"); assert(await p.locator("[data-dazu]").count() > 5);
  await p.click('[data-art="nummer"]'); await p.fill("#eingabe", "99999123"); await p.click("#hand");
  await p.fill("#e-name", '<img src=x onerror=alert(1)>'); await p.fill("#e-link", "javascript:alert(1)");
  assert.equal((await stand()).sets.at(-1).link, "");
  await p.fill("#e-link", "https://example.org/a.pdf"); await p.click("[data-zu]");
  await p.click('[data-nr="99999123"] > a'); await p.waitForSelector('.hefte a[href="https://example.org/a.pdf"]'); await p.click("[data-zu]");
  await p.click('[data-nr="99999123"] .mehr'); await p.click("#e-weg"); await p.click("#meldung button");
  assert.equal((await stand()).sets.length, 10);
  await p.click('[data-nr="99999123"] .mehr'); await p.click("#e-weg");
  // Ziele der Kacheln
  for (const [nr, ziel] of [["10497-1", "6424845.pdf"], ["6080-1", "building-instructions/6080"]]) { await p.click(`[data-nr="${nr}"] > a`); assert.equal(await p.locator(`.hefte a[href$="${ziel}"]`).count(), 1); await p.click("[data-zu]"); }
  await p.click('[data-nr="31058-1"] > a'); assert.equal(await p.locator(".hefte a").count(), 5); await bild("hefte"); await p.click("[data-zu]");
  for (const nr of ["75192-1", "21309-1", "7140-1"]) { await p.click(`[data-nr="${nr}"] .mehr`); await p.click('[data-z="aufgebaut"]'); if (nr === "7140-1") { await p.check("#e-fehlt"); await p.fill("#e-notiz", "Eine Kanzelscheibe fehlt"); await bild("bearbeiten"); } await p.click("[data-zu]"); }
  await p.evaluate(() => { document.querySelector("#rollen").scrollTop = 0; }); await bild("uebersicht");
  await p.click('[data-zustand="aufgebaut"]'); assert.equal(await p.locator(".karte").count(), 3); await p.click('[data-zustand="alle"]');
  await p.fill("#suche", "bagger"); assert.equal(await p.locator(".karte").count(), 1); await p.click("#suche-leer");
  // Export, Sicherung, Einlesen
  await p.click("#sichern-auf"); await bild("sichern");
  await p.click("#s-nummern"); await p.waitForTimeout(200); assert.match(await p.evaluate(() => navigator.clipboard.readText()), /^Ich habe eine App[^]*\nKISTE-NUMMERN v1\n10497-1 Galaxy Explorer/);
  // Setnummer vor dem Dateinamen ist dasselbe Heft, andere Namen bleiben unverändert
  assert.deepEqual(await p.evaluate(() => ["10497_6424845.pdf", "6424845 (1).pdf", "10497_10497_DE_BI_Build_Translate.pdf", "10497_DE_BI_Build_Translate.pdf", "60461_6557549.pdf"].map(kern)), ["6424845", "6424845", "10497debibuildtranslate", "10497debibuildtranslate", "6557549"]);
  assert.equal(await p.evaluate(() => setZuDatei("10497_1234567.pdf")?.nr), "10497-1");
  // Kopiert wird nur, was noch kein Heft auf dem iPad hat
  const kopie = async nrn => { await p.click("[data-zu]"); await p.evaluate(n => { hefte = (n || daten.sets.map(s => s.nr)).map((nr, i) => ({ id: "t" + i, nr, groesse: 1, datei: "x.pdf" })); zeichnen(); }, nrn); await p.click("#sichern-auf"); };
  await kopie(["10497-1"]); await bild("nummern"); await p.click("#s-nummern"); await p.waitForTimeout(200);
  const ganz = await p.evaluate(() => navigator.clipboard.readText()), block = ganz.split("KISTE-NUMMERN v1\n")[1].split("\n"); assert.equal(block.length, (await stand()).sets.length - 1); assert(!block.some(z => z.startsWith("10497-1")));
  require("fs").writeFileSync(require("os").tmpdir() + "/kiste-auftrag.txt", ganz);
  // Teilen: dieselben Nummern als Textdatei, Abbrechen bleibt still, ohne Teilen-Menü kommt ein Download
  await p.evaluate(() => { window.geteilt = []; window.mm = window.matchMedia; window.matchMedia = q => q.includes("coarse") ? { matches: true } : mm.call(window, q); navigator.canShare = () => true; navigator.share = async d => { geteilt.push([d.files[0].name, d.files[0].type, await d.files[0].text()]); }; });
  await p.click("#s-teilen"); await p.waitForFunction(() => geteilt.length === 1); const [dn, dt, di] = await p.evaluate(() => geteilt[0]);
  assert.match(dn, /^kiste-nummern-\d{4}-\d\d-\d\d\.txt$/); assert.equal(dt, "text/plain"); assert.equal(di.trim(), ganz);
  await p.click("#s-aus"); await p.waitForFunction(() => geteilt.length === 2); assert.match(await p.evaluate(() => geteilt[1][0]), /\.json$/);
  await p.evaluate(() => { navigator.share = async () => { throw new DOMException("x", "AbortError"); }; }); await p.click("#s-teilen");
  await p.evaluate(() => { navigator.canShare = undefined; });
  const [nd] = await Promise.all([p.waitForEvent("download"), p.click("#s-teilen")]); assert.match(nd.suggestedFilename(), /\.txt$/);
  await kopie(null); assert(await p.isDisabled("#s-nummern")); assert(await p.isDisabled("#s-teilen")); await kopie([]);
  await p.evaluate(() => { navigator.canShare = undefined; });
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#s-aus")]);
  const pfad = "/tmp/" + dl.suggestedFilename(); await dl.saveAs(pfad);
  const vorher = (await stand()).sets; assert.equal((await stand()).offen, 0);
  await p.evaluate(() => localStorage.clear()); await p.reload(); assert.equal(await p.locator(".karte").count(), 0);
  await p.setInputFiles("#datei", pfad); await p.waitForSelector(".karte"); assert.deepEqual((await stand()).sets, vorher); fs.unlinkSync(pfad);
  await p.setInputFiles("#datei", { name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") }); await p.waitForSelector("text=keine Sicherung");
  await breit(1180);
  for (const [w, h] of [[820, 1180], [1024, 768], [390, 844]]) { await p.setViewportSize({ width: w, height: h }); await breit(w); await bild("breite-" + w); }
  // Ohne Netz
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(async () => (await (await caches.open("kiste-bilder")).keys()).length >= 8);
  await p.setViewportSize({ width: 1180, height: 820 });
  await p.reload(); await ctx.setOffline(true); await p.reload(); await p.waitForSelector(".karte");
  await p.waitForTimeout(800);
  assert(await p.evaluate(() => [...document.querySelectorAll(".bild img")].filter(i => i.complete && i.naturalWidth).length) >= 6, "Bilder ohne Netz");
  await p.click("#neu"); await p.fill("#eingabe", "42115"); await p.waitForSelector('[data-dazu="42115-1"]');
  // offline fehlende Vorschaubilder sind kein Fehler der App
  const echte = fehler.filter(f => !/ERR_(INTERNET_DISCONNECTED|FAILED)|Failed to fetch/.test(f));
  assert.deepEqual(echte, []);
  const v = f => fs.readFileSync(__dirname + "/../" + f, "utf8").match(/VERSION = "([^"]+)"/)[1];
  assert.equal(v("app.js"), v("sw.js"), "Versionen verschieden");
  console.log("Alles grün"); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
