// Teile, Ideen, Album. Eigener Server: node tests/teile.js [Ordner für Bildschirmfotos]
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), assert = require("assert");
const { chromium } = require("playwright");
const W = path.join(__dirname, ".."), ART = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm" }, O = process.argv[2];
const server = http.createServer((q, r) => { const f = path.join(W, q.url.split("?")[0].replace(/\/$/, "/index.html")); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": ART[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); });
server.listen(0, async () => {
  try {
    const U = `http://localhost:${server.address().port}/`, b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: O ? 2 : 1, acceptDownloads: true }), p = await ctx.newPage(), fehler = [];
    p.setDefaultTimeout(9000); p.on("pageerror", e => fehler.push(e.message)); p.on("console", m => { if (m.type() === "error" && /Content Security/.test(m.text())) fehler.push(m.text()); });
    const bild = async n => { if (O) { fs.mkdirSync(O, { recursive: true }); await p.waitForLoadState("networkidle").catch(() => {}); await p.waitForTimeout(400); await p.screenshot({ path: `${O}/${n}.png` }); } };
    const frei = () => p.evaluate(() => [...vorrat().values()].reduce((n, t) => n + t.frei, 0));
    await p.goto(U);
    const sets = JSON.parse(fs.readFileSync(W + "/sets.json")).sets, meine = "42659 60461 40777 60486 30692 40812 11201 60491 60401 60450 71864 6545".split(" ").map((n, i) => { const s = sets.find(s => s[0] === n + "-1"); return { nr: s[0], name: s[1], jahr: s[2], thema: "Test", teile: s[4], bild: s[5], seit: 99 - i }; });
    await p.evaluate(s => localStorage.kiste_v1 = JSON.stringify({ sets: s }), [...meine, { nr: "99999123", name: "Selbst eingetragen" }]); await p.reload();
    await p.waitForSelector("[data-umbau]"); await bild("sets"); await p.click('[data-umbau="40777-1"]'); assert.equal(await p.locator(".hefte a").count(), 2); await bild("umbau"); await p.click("[data-zu]");
    // Teile: zerlegt ist frei, aufgebaut nicht
    await p.click('[data-bereich="teile"]'); await p.waitForSelector(".teil"); await bild("teile");
    assert.equal(await frei(), 1896); assert.match(await p.textContent("#extra"), /Ohne Teileliste: Selbst eingetragen/);
    await p.evaluate(() => { daten.sets.find(s => s.nr === "40777-1").zustand = "aufgebaut"; zeichnen(); }); assert.equal(await frei(), 1896 - 190);
    await p.click('[data-lage="verbaut"]'); assert.match(await p.textContent("#extra"), /190 Teile/); await p.click('[data-lage="frei"]');
    await p.selectOption("#w-farbe", "0"); assert.equal(await p.locator(".teil small").filter({ hasNotText: "Schwarz" }).count(), 0); await p.selectOption("#w-farbe", "");
    await p.fill("#suche", "platte 1 x 2"); assert.match(await p.textContent(".teil .tname"), /^Platte 1 x 2/);
    // Ein Teil fehlt: zählt nicht mehr als frei, steht unter Fehlen und übersteht einen Neustart
    const vor = await frei(); await p.click(".teil >> nth=0"); await p.click('[data-w="1"]'); await bild("teil"); await p.click("[data-zu]"); assert.equal(await frei(), vor - 1);
    await p.click('[data-lage="weg"]'); assert.equal(await p.locator(".teil").count(), 1);
    await p.reload(); await p.click('[data-bereich="teile"]'); await p.waitForSelector(".teil"); assert.equal(await frei(), vor - 1);
    await p.click('[data-bereich="sets"]'); await p.click('[data-nr="60450-1"] .mehr'); await p.click("[data-teile-von]"); await p.waitForFunction(() => document.querySelector("#titel").textContent === "Radlader"); assert.match(await p.textContent("#extra"), /81 Teile/);
    // Ideen
    await p.click('[data-bereich="ideen"]'); await p.waitForSelector("[data-modell]"); assert.equal(await p.locator("[data-modell]").count(), 200); await bild("ideen");
    const proz = await p.evaluate(() => { const v = freieFormen(); return ideen.m.map(m => [abgleich(m, v, false), abgleich(m, v, true)]); }); assert(proz.every(([a, g]) => g.ist <= a.ist && a.ist + a.fehlt.reduce((n, f) => n + f[0], 0) === a.soll));
    await p.click("[data-modell] >> nth=3"); await bild("modell"); assert(await p.locator('.hefte a[href*="lego.com"]').count() >= 1); await p.click("[data-zu]");
    await p.selectOption("#w-genau", "1"); await p.click('[data-idee="umbau"]'); await bild("umbauten"); assert(await p.locator(".umbauten section").count() === 6);
    await p.click("#werkzeuge [data-aufgabe]"); await bild("aufgabe"); await p.click(".b-inhalt [data-aufgabe]"); await p.click("[data-zu]");
    // Album
    await p.click('[data-bereich="album"]'); await p.waitForSelector("text=Was habt ihr zuletzt gebaut?"); await bild("album-leer");
    await p.setInputFiles("#foto", W + "/start/2732x2048.png".replace("2732x2048", "1366x1024")); await p.waitForSelector("#a-titel"); await p.fill("#a-titel", "<b>Mondauto</b>"); await bild("foto"); await p.click("[data-zu]");
    await p.setInputFiles("#foto", [W + "/icon-512.png", W + "/icon-192.png"]); await p.waitForFunction(() => document.querySelectorAll("[data-foto]").length === 3); await bild("album");
    await p.reload(); await p.click('[data-bereich="album"]'); await p.waitForFunction(() => document.querySelectorAll("[data-foto]").length === 3); assert.match(await p.textContent("#extra"), /<b>Mondauto<\/b>/);
    assert.equal(await p.evaluate(async () => { const i = [...document.querySelectorAll("[data-foto] img")]; await Promise.all(i.map(x => x.decode())); return i.filter(x => x.naturalWidth > 0).length; }), 3);
    // Album sichern, leeren, zurückholen
    await p.click("#sichern-auf"); await p.click("#s-album"); const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#meldung button")]); const datei = path.join(os.tmpdir(), "kiste-album-test.json"); await dl.saveAs(datei); await p.click("[data-zu]");
    await p.evaluate(() => albumTx("readwrite", (b, g) => { b.clear(); g.clear(); })); await p.reload(); await p.click('[data-bereich="album"]'); await p.waitForSelector("text=Was habt ihr zuletzt gebaut?");
    await p.setInputFiles("#datei", datei); await p.waitForFunction(() => document.querySelectorAll("[data-foto]").length === 3); assert.match(await p.textContent("#extra"), /Mondauto/);
    await p.click("[data-foto] >> nth=0"); await p.click("#a-weg"); await p.click("#meldung button"); assert.equal(await p.locator("[data-foto]").count(), 3);
    // Ohne Netz ist nach einem Besuch alles da
    await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForFunction(() => navigator.serviceWorker.controller); await ctx.setOffline(true); await p.reload();
    await p.click('[data-bereich="teile"]'); await p.waitForSelector(".teil"); assert.equal(await frei(), vor - 1); await p.click('[data-bereich="ideen"]'); await p.waitForSelector("[data-modell], .umbauten");
    // Ohne Netz eingetragenes Set bekommt seine Teile, sobald wieder Netz da ist
    await p.evaluate(() => { dazu({ nr: "40215-1", name: "Apfel", teile: 58 }); }); assert.equal(await p.evaluate(() => teileJe.has("40215-1")), false);
    await ctx.setOffline(false); await p.waitForFunction(() => teileJe.get("40215-1")?.length > 5);
    for (const w of [820, 390]) { await p.setViewportSize({ width: w, height: 844 }); for (const x of ["teile", "ideen", "album", "sets"]) { await p.click(`[data-bereich="${x}"]`); await p.waitForTimeout(80); assert(await p.evaluate(() => document.querySelector("#rollen").scrollWidth <= document.querySelector("#rollen").clientWidth + 1), x + " zu breit bei " + w); await bild(x + "-" + w); } }
    assert.deepEqual(fehler, []); console.log("Teile grün"); await b.close(); server.close();
  } catch (e) { console.error(String(e.stack || e).slice(0, 900)); process.exit(1); }
});
