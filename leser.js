/* Leser: Anleitung auf dem ganzen Bildschirm, umblättern, zoomen, Display bleibt an. */
import * as pdfjs from "./pdfjs/pdf.js";
pdfjs.GlobalWorkerOptions.workerSrc = new URL("./pdfjs/pdf.worker.js", import.meta.url).href;

/* Liest das Heft häppchenweise aus der gespeicherten Datei. Manche haben über 180 MB. */
export class Haeppchen extends pdfjs.PDFDataRangeTransport {
  constructor(datei, anfang) { super(datei.size, anfang); this.datei = datei; }
  requestDataRange(von, bis) {
    this.datei.slice(von, bis).arrayBuffer().then(a => this.onDataRange(von, new Uint8Array(a)), () => this.beiFehler?.());
  }
}

const ruhig = matchMedia("(prefers-reduced-motion: reduce)");
let offen = null;

export async function aufschlagen({ datei, titel, seite, merken, melden, fehlt }) {
  if (offen) offen.zu();
  const d = document.createElement("dialog");
  d.className = "leser";
  d.setAttribute("aria-label", titel);
  d.innerHTML = `<div class="l-buehne"><p class="l-warten">Anleitung wird aufgeschlagen …</p></div>
    <div class="l-leiste l-oben"><button data-l="zu">Schließen</button><b></b><button data-l="fehlt" aria-pressed="false">Hier fehlt was</button><button data-l="gross" aria-pressed="false">Größer</button></div>
    <div class="l-leiste l-unten"><button data-l="zurueck" aria-label="Seite zurück"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><input type="range" min="1" max="1" value="1" aria-label="Seite wählen"><output></output><button data-l="vor" aria-label="Seite vor"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div>
    <section class="l-fehlt" aria-label="Teile in diesem Schritt" hidden></section>`;
  document.body.append(d);
  d.querySelector("b").textContent = titel;
  const feld = d.querySelector(".l-fehlt");
  d.querySelector("[data-l=fehlt]").hidden = !fehlt;
  function fehltAuf(an) {
    feld.hidden = !an; d.classList.toggle("mit-teilen", an);
    d.classList.toggle("nackt", an); // Die Leisten würden sonst den Kasten mit den Teilen verdecken
    d.querySelector("[data-l=fehlt]").setAttribute("aria-pressed", an);
    if (an) fehlt.zeigen(feld, n, () => fehltAuf(false)); else fehlt.zu();
  }
  const buehne = d.firstElementChild, regler = d.querySelector("input"), anzeige = d.querySelector("output");
  let pdf = null, n = 1, blatt = null, lauf = 0, zu = false, sperre = null, z = 1, x = 0, y = 0, scharfUhr, groesseUhr;
  const fertig = new Map(); // Seite -> Promise<canvas>, nur die Nachbarn bleiben im Speicher

  /* ---------- Display wach halten ---------- */
  async function wach() {
    if (zu || document.hidden || (sperre && !sperre.released)) return;
    try {
      const s = await navigator.wakeLock.request("screen");
      if (zu) s.release(); else sperre = s;
    } catch {
      if (!wach.gesagt) { wach.gesagt = true; melden("Das Display lässt sich hier nicht wach halten. Stell in den iPad-Einstellungen die automatische Sperre auf „Nie“."); }
    }
  }
  const sichtbar = () => { if (!document.hidden) wach(); };
  document.addEventListener("visibilitychange", sichtbar);

  /* ---------- Seiten zeichnen ---------- */
  async function male(nr, zoom = 1) {
    const p = await pdf.getPage(nr), roh = p.getViewport({ scale: 1 });
    const passt = Math.min(buehne.clientWidth / roh.width, buehne.clientHeight / roh.height);
    const dichte = Math.min(window.devicePixelRatio || 1, 2);
    // Safari erlaubt ungefähr 16 Millionen Punkte je Zeichenfläche
    const faktor = Math.min(passt * dichte * zoom, Math.sqrt(15e6 / (roh.width * roh.height)));
    const c = document.createElement("canvas"); c.dataset.seite = nr;
    const v = p.getViewport({ scale: faktor });
    c.width = Math.floor(v.width); c.height = Math.floor(v.height);
    c.style.width = Math.round(roh.width * passt) + "px"; c.style.height = Math.round(roh.height * passt) + "px";
    await p.render({ canvas: c, viewport: v }).promise;
    return c;
  }
  const leeren = c => { c.width = c.height = 0; };
  function hole(nr) {
    if (!fertig.has(nr)) {
      const v = male(nr);
      v.catch(() => fertig.delete(nr));
      fertig.set(nr, v);
    }
    return fertig.get(nr);
  }
  function aufraeumen() {
    for (const [k, v] of fertig) if (Math.abs(k - n) > 1) { fertig.delete(k); v.then(c => { if (c !== blatt) leeren(c); }, () => {}); }
  }
  async function zeige(nr, richtung = 0) {
    nr = Math.min(pdf.numPages, Math.max(1, nr));
    const meiner = ++lauf;
    n = nr;
    regler.value = n; anzeige.textContent = `${n} von ${pdf.numPages}`;
    d.querySelector("[data-l=zurueck]").disabled = n === 1;
    d.querySelector("[data-l=vor]").disabled = n === pdf.numPages;
    merken(n, pdf.numPages);
    if (!feld.hidden) fehlt.zeigen(feld, n);
    let c;
    try { c = await hole(nr); } catch { if (!zu && meiner === lauf) melden("Diese Seite ließ sich nicht anzeigen."); return; }
    if (zu || meiner !== lauf) return;
    const alt = blatt;
    blatt = c; zuruecksetzen();
    buehne.replaceChildren(...(alt && alt !== c && richtung ? [alt, c] : [c]));
    if (alt && alt !== c && richtung && !ruhig.matches) {
      const weit = buehne.clientWidth, art = { duration: 190, easing: "cubic-bezier(.3,.7,.3,1)" };
      alt.style.transform = "";
      alt.animate([{ transform: "none" }, { transform: `translateX(${-richtung * weit}px)` }], art);
      await c.animate([{ transform: `translateX(${richtung * weit}px)` }, { transform: "none" }], art).finished.catch(() => {});
    }
    if (alt && alt !== c) alt.remove();
    if (zu || meiner !== lauf) return;
    aufraeumen();
    if (n < pdf.numPages) await hole(n + 1).catch(() => {});
    if (!zu && meiner === lauf && n > 1) hole(n - 1).catch(() => {});
  }
  const blaettern = r => { if (pdf && n + r >= 1 && n + r <= pdf.numPages) zeige(n + r, r); };

  /* ---------- Zoom ---------- */
  function stelle() {
    if (!blatt) return;
    const mx = Math.max(0, (blatt.offsetWidth * z - buehne.clientWidth) / 2), my = Math.max(0, (blatt.offsetHeight * z - buehne.clientHeight) / 2);
    x = Math.min(mx, Math.max(-mx, x)); y = Math.min(my, Math.max(-my, y));
    blatt.style.transform = z === 1 ? "" : `translate(${x}px, ${y}px) scale(${z})`;
    d.querySelector("[data-l=gross]").setAttribute("aria-pressed", z > 1);
    d.querySelector("[data-l=gross]").textContent = z > 1 ? "Ganze Seite" : "Größer";
  }
  function zuruecksetzen() { z = 1; x = y = 0; clearTimeout(scharfUhr); stelle(); }
  function zoome(neu, px = 0, py = 0) {
    neu = Math.min(4, Math.max(1, neu));
    x = px - (px - x) * neu / z; y = py - (py - y) * neu / z; z = neu;
    stelle();
    clearTimeout(scharfUhr);
    if (z > 1) scharfUhr = setTimeout(schaerfen, 250);
  }
  /* Nach dem Zoomen dieselbe Seite feiner zeichnen und an Ort und Stelle tauschen */
  async function schaerfen() {
    const vorher = blatt, meiner = lauf;
    let c; try { c = await male(n, z); } catch { return; }
    if (zu || meiner !== lauf || blatt !== vorher || z === 1) return leeren(c);
    vorher.replaceWith(c); blatt = c; stelle();
    // Das feine Bild ersetzt auch das gemerkte
    fertig.set(n, Promise.resolve(c)); leeren(vorher);
  }

  // Mit dem Finger geblättert wird beim Bauen, da sollen die Leisten nichts verdecken
  const weiter = r => { d.classList.add("nackt"); blaettern(r); };

  /* ---------- Finger ---------- */
  const finger = new Map();
  let start = null, kneif = null;
  const mitte = () => { const [a, b] = [...finger.values()], r = buehne.getBoundingClientRect(); return { w: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2 - r.left - r.width / 2, y: (a.y + b.y) / 2 - r.top - r.height / 2 }; };
  buehne.addEventListener("pointerdown", e => {
    buehne.setPointerCapture(e.pointerId);
    finger.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (finger.size === 1) start = { x: e.clientX, y: e.clientY, bx: x, by: y, t: e.timeStamp, weg: false };
    else if (finger.size === 2) { kneif = mitte(); start = null; }
  });
  buehne.addEventListener("pointermove", e => {
    if (!finger.has(e.pointerId)) return;
    finger.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (finger.size === 2 && kneif) { const m = mitte(); x += m.x - kneif.x; y += m.y - kneif.y; zoome(z * m.w / kneif.w, m.x, m.y); kneif = m; return; }
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) > 10) start.weg = true;
    if (z > 1 && start.weg) { x = start.bx + dx; y = start.by + dy; stelle(); }
  });
  const los = e => {
    if (!finger.delete(e.pointerId)) return;
    if (finger.size) { start = null; kneif = null; return; }
    kneif = null;
    const s = start; start = null;
    if (!s || e.type === "pointercancel") return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (s.weg) { if (z === 1 && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) weiter(dx < 0 ? 1 : -1); return; }
    if (e.timeStamp - s.t > 600) return;
    const r = buehne.getBoundingClientRect(), wo = (e.clientX - r.left) / r.width;
    if (z === 1 && wo > .7) weiter(1);
    else if (z === 1 && wo < .3) weiter(-1);
    else d.classList.toggle("nackt");
  };
  buehne.addEventListener("pointerup", los);
  buehne.addEventListener("pointercancel", los);

  d.addEventListener("click", e => {
    const was = e.target.closest("[data-l]")?.dataset.l;
    if (was === "zu") schliessen();
    if (was === "vor") blaettern(1);
    if (was === "zurueck") blaettern(-1);
    if (was === "fehlt" && pdf) fehltAuf(feld.hidden);
    if (was === "gross" && blatt) z > 1 ? zuruecksetzen() : zoome(2);
  });
  regler.addEventListener("input", () => { anzeige.textContent = `${regler.value} von ${regler.max}`; });
  regler.addEventListener("change", () => zeige(+regler.value));
  d.addEventListener("keydown", e => {
    if (e.target === regler) return;
    if (["ArrowRight", "PageDown", " "].includes(e.key) && e.target.tagName !== "BUTTON" || e.key === "ArrowRight") { e.preventDefault(); blaettern(1); }
    if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); blaettern(-1); }
  });
  let masse = "";
  const groesse = new ResizeObserver(() => {
    const jetzt = buehne.clientWidth + "x" + buehne.clientHeight;
    if (jetzt === masse) return;
    masse = jetzt;
    clearTimeout(groesseUhr);
    groesseUhr = setTimeout(() => { if (!pdf || zu || !blatt) return; for (const v of fertig.values()) v.then(c => { if (c !== blatt) leeren(c); }, () => {}); fertig.clear(); zeige(n); }, 200);
  });

  /* ---------- Zu ---------- */
  function schliessen() {
    if (zu) return;
    zu = true; offen = null; fehlt?.zu();
    clearTimeout(scharfUhr); clearTimeout(groesseUhr); groesse.disconnect();
    document.removeEventListener("visibilitychange", sichtbar);
    sperre?.release().catch(() => {});
    for (const v of fertig.values()) v.then(leeren, () => {});
    aufgabe?.destroy();
    document.body.append(document.getElementById("meldung"));
    d.close(); d.remove();
    document.dispatchEvent(new Event("leser-zu"));
  }
  offen = { zu: schliessen };
  d.addEventListener("cancel", e => { e.preventDefault(); schliessen(); });

  let aufgabe = null;
  d.showModal();
  wach();
  try {
    const quelle = new Haeppchen(datei, new Uint8Array(await datei.slice(0, 65536).arrayBuffer()));
    quelle.beiFehler = () => { if (!zu) { schliessen(); melden("Das iPad konnte das gespeicherte Heft nicht lesen. Lies die PDF bitte noch mal ein."); } };
    if (zu) return;
    aufgabe = pdfjs.getDocument({ range: quelle, rangeChunkSize: 262144, disableAutoFetch: true, disableStream: true, wasmUrl: new URL("./pdfjs/", import.meta.url).href });
    pdf = await aufgabe.promise;
    if (zu) return;
    regler.max = pdf.numPages;
    masse = buehne.clientWidth + "x" + buehne.clientHeight;
    await zeige(seite || 1);
    groesse.observe(buehne);
  } catch (e) {
    if (zu) return;
    console.warn("Leser:", e);
    schliessen();
    melden(e?.name === "PasswordException" ? "Diese PDF ist mit einem Passwort geschützt." : "Diese PDF ließ sich nicht öffnen.");
  }
}
