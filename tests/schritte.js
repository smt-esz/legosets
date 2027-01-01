// „Hier fehlt was“ mit echten Heften. PDFS=Ordner mit 6600004.pdf (40777) und 6547775.pdf (60450): node tests/schritte.js [Ordner für Bildschirmfotos]
const http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert");
const { chromium } = require("playwright");
const W = path.join(__dirname, ".."), P = process.env.PDFS, O = process.argv[2], ART = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm" };
if (!P) { console.log("Ohne PDFS übersprungen"); process.exit(0); }
const server = http.createServer((q, r) => { const f = path.join(W, q.url.split("?")[0].replace(/\/$/, "/index.html")); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": ART[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); });
server.listen(0, async () => {
  try {
    const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1180, height: 820 } }), p = await ctx.newPage(), fehler = [];
    p.setDefaultTimeout(25000); p.on("pageerror", e => fehler.push(e.message)); p.on("console", m => { if (m.type() === "error" && /Content Security/.test(m.text())) fehler.push(m.text()); });
    const bild = async n => { if (O) { fs.mkdirSync(O, { recursive: true }); await p.waitForLoadState("networkidle").catch(() => {}); await p.waitForTimeout(300); await p.screenshot({ path: `${O}/${n}.png` }); } };
    await p.goto(`http://localhost:${server.address().port}/`);
    await p.evaluate(() => localStorage.kiste_v1 = JSON.stringify({ sets: [{ nr: "40777-1", name: "Lok", teile: 190 }, { nr: "60450-1", name: "Radlader", teile: 81 }, { nr: "6545-1", name: "Ohne Liste", teile: 80 }] })); await p.reload();
    await p.waitForFunction(() => Object.keys(links).length > 0);
    const einlesen = async (f, nr) => { await p.evaluate(nr => { pdfZiel = nr; }, nr); await p.setInputFiles("#pdf", path.join(P, f)); await p.waitForFunction(nr => hefte.some(h => h.nr === nr), nr); };
    await einlesen("6600004.pdf", "40777-1"); await einlesen("6547775.pdf", "60450-1"); await einlesen("4125023.pdf", "6545-1");
    const auf = async (nr, seite) => { await p.evaluate(([nr, seite]) => { blatt.open && blatt.close(); const h = hefte.find(h => h.nr === nr); h.seite = seite; lesen(h.id); }, [nr, seite]); await p.waitForSelector(".l-buehne canvas"); await p.click('[data-l="fehlt"]'); };
    const zu = async () => { if (await p.locator(".l-fehlt").isVisible()) await p.click("[data-fertig]"); await p.click('[data-l="zu"]'); };
    const namen = () => p.locator(".stein > button > span").allTextContents();
    // Kasten mit Mengen
    await auf("40777-1", 15); await p.waitForSelector(".stein"); await bild("kasten");
    assert.deepEqual((await p.locator(".stein b").allTextContents()), ["2×", "2×"]); assert.match((await namen()).join(), /Platte 1 x 2/);
    const verbaut = () => p.evaluate(() => +document.querySelector(".l-kopf span").textContent.match(/^\d+/)[0]), vor = await verbaut();
    await p.mouse.click(1050, 300); await p.waitForFunction(v => +document.querySelector(".l-kopf span").textContent.match(/^\d+/)[0] === v + 2, vor);
    // Fehlt antippen, zurücknehmen, höchstens so viele wie da sind
    await p.click(".stein button"); await p.click(".stein button"); await p.click(".stein button"); assert.match(await p.textContent(".wegzahl"), /2 fehlen/);
    assert.equal(await p.evaluate(() => Object.values(daten.weg)[0]), 2); assert.equal(await p.evaluate(() => daten.sets[0].fehlt), true); await bild("fehlt");
    await p.click("[data-da]"); assert.match(await p.textContent(".wegzahl"), /1 fehlt/);
    await p.click("[data-sicht]"); await p.waitForFunction(() => document.querySelectorAll(".stein").length === 69); await bild("ganz"); await p.click("[data-sicht]");
    await p.click("[data-fertig]"); assert.equal(await p.locator(".l-fehlt").isVisible(), false); await zu();
    await p.click('[data-bereich="teile"]'); await p.click('[data-lage="weg"]'); assert.equal(await p.locator(".teil").count(), 1); await p.click('[data-bereich="sets"]');
    // Hände ohne Mengen: rechts wird gebaut, die Teile stehen links. Beim zweiten Mal kommt alles aus dem Zwischenspeicher, auch ohne Netz
    await auf("60450-1", 79); await p.waitForSelector(".stein"); await bild("haende"); assert.match(await p.textContent(".l-kopf h3"), /Seite 78/); assert.deepEqual((await p.locator(".stein b").allTextContents()).sort(), ["2×", "2×", "2×"]);
    await zu(); await p.evaluate(() => schrittJe.clear()); await ctx.setOffline(true); await auf("60450-1", 79); await p.waitForSelector(".stein", { timeout: 2000 }); await zu(); await ctx.setOffline(false);
    // Heft ohne Liste zeigt das ganze Set
    await auf("6545-1", 2); await p.waitForSelector("text=Für dieses Heft kenne ich die Schritte nicht"); assert(await p.locator(".stein").count() > 20); await zu();
    // Mitten im Lesen zumachen darf nichts kaputt machen
    await p.evaluate(() => { schrittJe.clear(); return caches.delete("teile-kiste"); }); await auf("40777-1", 15); await p.waitForTimeout(700); await zu(); await auf("40777-1", 15); await p.waitForSelector(".stein"); assert.equal(await p.locator(".stein").count(), 2);
    assert.deepEqual(fehler, []); console.log("Schritte grün"); await b.close(); server.close();
  } catch (e) { console.error(String(e.stack || e).slice(0, 900)); process.exit(1); }
});
