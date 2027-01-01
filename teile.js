"use strict";
/* Teile und Ideen. Wird nach app.js geladen und nutzt deren Helfer.
   Teilelisten: teile/0.json bis 255.json (Rebrickable). Für die eigenen Sets wandert ein Auszug in den Zwischenspeicher, damit alles offline geht.
   Zerlegte Sets geben ihre Teile frei, aufgebaute binden sie. Als fehlend gemeldete Teile stehen in daten.weg. */
const TEILE_LAGER = "teile-kiste", TEILE_FASSUNG = 1;
let farben = {}, arten = [], ideen = null, teileStand = "neu";
const teileJe = new Map();
const wahl = { lage: "frei", art: -1, farbe: "", set: "", ideen: "alle", gruppe: -1, genau: false };

/* Muss zu fach() in werkzeug/teile.py passen */
function fach(nr) { let h = 0; for (const c of nr) h = (h * 31 + c.codePointAt(0)) % 65521; return h % 256; }
const teilBild = b => b ? `https://cdn.rebrickable.com/media/thumbs/parts/${typeof b === "number" ? `elements/${b}.jpg/250x250p.jpg` : `${b}/250x250p.${b.split(".").pop()}`}` : "";
async function json(pfad) { const r = await fetch(pfad); if (!r.ok) throw new Error(pfad + " " + r.status); return r.json(); }

/* Ergebnis je Set: [[Teil, Farbe, Anzahl, Bild, Name, Art, Grundform]], null heißt: keine Liste vorhanden */
async function teileHolen(nr) {
  if (teileJe.has(nr)) return;
  const lager = "caches" in window ? await caches.open(TEILE_LAGER).catch(() => null) : null;
  const ort = `./teile-auszug/${TEILE_FASSUNG}/${encodeURIComponent(nr)}`;
  const da = await lager?.match(ort);
  if (da) { teileJe.set(nr, await da.json()); return; }
  let t = null;
  for (const n of nr.includes("-") ? [nr] : [nr + "-1", nr]) {
    const f = await json(`teile/${fach(n)}.json`), l = f.s[n];
    if (!l) continue;
    t = [];
    for (let i = 0; i < l.length; i += 2) { const [p, c, b] = f.p[l[i]], [name, art, grund] = f.n[p]; t.push([p, c, l[i + 1], b, name, art, grund || p]); }
    break;
  }
  for (const x of t || []) neueBilder.add(teilBild(x[3]));
  teileJe.set(nr, t);
  await lager?.put(ort, new Response(JSON.stringify(t))).catch(() => {});
}
let teileLauf = null;
function teileLaden() {
  return teileLauf ||= (async () => {
    try {
      if (!arten.length) { const f = await json("teile/farben.json"); farben = f.farben; arten = f.arten; }
      let fehler = 0;
      // Auch Sets mitnehmen, die erst während des Ladens dazukommen
      const dran = new Set();
      for (let s; (s = daten.sets.find(x => !teileJe.has(x.nr) && !dran.has(x.nr)));) { dran.add(s.nr); await teileHolen(s.nr).catch(() => { fehler++; }); }
      teileStand = fehler ? "luecken" : "da";
    } catch { teileStand = "fehler"; }
    teileLauf = null;
    teilBilderHolen(); elementeHolen().catch(() => {});
  })();
}
/* Teilebilder neuer Sets einmal abrufen, dann hält sie der normale Browser-Speicher (die Bilder gelten ein Jahr).
   Nicht in caches ablegen: Bilder ohne CORS zählen dort mit mehreren MB je Stück, dann passt kein Foto mehr ins Album. */
const neueBilder = new Set();
async function teilBilderHolen() {
  const offen = [...neueBilder].filter(Boolean);
  neueBilder.clear();
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let u; navigator.onLine && (u = offen.pop());) await fetch(u, { mode: "no-cors" }).catch(() => {});
  }));
}
const farbName = f => farben[f]?.[0] || "Farbe " + f;
const punkt = f => `<i class="punkt" data-rgb="${esc(farben[f]?.[1] || "#ccc")}"></i>`;
/* Die Sicherheitsregel der Seite verbietet style im HTML, über das CSSOM ist es erlaubt */
const faerben = feld => { for (const p of feld.querySelectorAll("[data-rgb]")) p.style.background = p.dataset.rgb; for (const p of feld.querySelectorAll("[data-prozent]")) p.style.width = p.dataset.prozent + "%"; };

/* Alle Teile zusammengezählt, denn in der Kiste liegt alles gemischt */
function vorrat() {
  const v = new Map();
  for (const s of daten.sets) for (const [p, f, n, bild, na, art, grund] of teileJe.get(s.nr) || []) {
    const k = p + "/" + f;
    let t = v.get(k);
    if (!t) v.set(k, t = { k, p, f, bild, name: na, art, grund, lose: 0, verbaut: 0, sets: [] });
    const m = n * s.anzahl;
    if (s.zustand === "aufgebaut") t.verbaut += m; else t.lose += m;
    t.sets.push([s, m]);
  }
  for (const t of v.values()) { t.weg = Math.min(daten.weg[t.k] || 0, t.lose + t.verbaut); t.frei = Math.max(0, t.lose - t.weg); }
  return v;
}
const teilText = n => `${zahl(n)} ${n === 1 ? "Teil" : "Teile"}`;
const LAGE = { frei: ["Frei", t => t.frei], verbaut: ["Verbaut", t => t.verbaut], weg: ["Fehlen", t => t.weg], alle: ["Alle Teile", t => t.lose + t.verbaut] };
const filterKnopf = (art, wert, text, menge, an) => `<button data-${art}="${esc(wert)}" aria-pressed="${an}">${esc(text)}<span>${zahl(menge)}</span></button>`;
const optionen = (l, an, erste) => `<option value="">${esc(erste)}</option>` + l.map(([w, t]) => `<option value="${esc(w)}" ${String(w) === String(an) ? "selected" : ""}>${esc(t)}</option>`).join("");
function wartet(text) {
  setze($("f-zustand"), ""); setze($("f-thema"), ""); $("t-thema").hidden = true; setze($("werkzeuge"), "");
  setze($("extra"), `<div class="leer"><p>${esc(text)}</p></div>`);
}
/* Listen nachladen und danach neu zeichnen. Ergebnis: true, wenn schon alles da ist */
function teileBereit() {
  const fehlt = !arten.length || daten.sets.some(s => !teileJe.has(s.nr));
  if (fehlt && teileStand !== "fehler" && teileStand !== "luecken") { teileLaden().then(() => { if (ansicht.bereich !== "sets" && !blatt.open) zeichnen(); }); }
  if (!arten.length) { wartet(teileStand === "fehler" ? "Die Teilelisten ließen sich nicht laden. Öffne die App einmal mit Internet." : "Teilelisten werden geladen …"); return false; }
  return !fehlt || teileStand === "luecken";
}
function teileHinweis() {
  const ohne = daten.sets.filter(s => teileJe.has(s.nr) ? !teileJe.get(s.nr) : teileStand === "luecken");
  return ohne.length ? `<p class="klein hinweiszeile">Ohne Teileliste: ${esc(ohne.map(name).join(", "))}.</p>` : "";
}

/* ---------- Bereich Teile ---------- */
function teileZeichnen() {
  $("titel").textContent = "Teile";
  if (!daten.sets.length) { wartet("Sobald Sets in der Kiste sind, stehen hier ihre Teile."); return; }
  if (!teileBereit()) { if (arten.length) wartet("Teilelisten werden geladen …"); return; }
  const v = [...vorrat().values()];
  if (wahl.set && !daten.sets.some(s => s.nr === wahl.set)) wahl.set = "";
  const imSet = new Map(wahl.set ? v.flatMap(t => t.sets.filter(([s]) => s.nr === wahl.set).map(([, n]) => [t.k, n])) : []);
  // Mit gewähltem Set zählen nur die Stücke aus diesem Set
  const menge = (t, lage = wahl.lage) => { const n = LAGE[lage][1](t); return wahl.set ? Math.min(n, imSet.get(t.k) || 0) : n; };
  const worte = falten(ansicht.suche).split(/\s+/).filter(Boolean);
  const gesucht = t => { if (!worte.length) return true; const x = falten([t.name, t.p, farbName(t.f), arten[t.art]].join(" ")); return worte.every(w => x.includes(w)); };
  const imNamen = t => +(worte.length > 0 && worte.every(w => falten(t.name).includes(w)));
  // Grundteile haben deutsche Namen und sollen vor den Sonderteilen stehen
  const deutsch = t => +/^(Runde|Stein|Platte|Fliese|Dachstein|Bogenstein|Gebogene|Umgekehrter|Wandteil|Felge|Reifen|Technic-Achse)/.test(t.name);
  const basisListe = v.filter(t => (!wahl.farbe || String(t.f) === wahl.farbe) && gesucht(t));
  const summe = (l, lage) => l.reduce((n, t) => n + menge(t, lage), 0);
  setze($("f-zustand"), Object.entries(LAGE).map(([k, [t]]) => filterKnopf("lage", k, t, summe(basisListe.filter(t => wahl.art < 0 || t.art === wahl.art), k), wahl.lage === k)).join(""));
  const mengen = arten.map((_, a) => summe(basisListe.filter(t => t.art === a)));
  $("t-thema").hidden = false; $("t-thema").textContent = "Art";
  setze($("f-thema"), arten.map((a, i) => mengen[i] || wahl.art === i ? filterKnopf("teilart", i, a, mengen[i], wahl.art === i) : "").join(""));
  const farbwahl = [...new Set(v.filter(t => menge(t)).map(t => t.f))].map(f => [f, farbName(f)]).sort((a, b) => a[1].localeCompare(b[1], "de"));
  setze($("werkzeuge"), `<select id="w-farbe" aria-label="Farbe">${optionen(farbwahl, wahl.farbe, "Alle Farben")}</select><select id="w-set" aria-label="Aus welchem Set">${optionen([...daten.sets].map(s => [s.nr, name(s)]).sort((a, b) => a[1].localeCompare(b[1], "de")), wahl.set, "Aus allen Sets")}</select>`);
  const l = basisListe.filter(t => menge(t) && (wahl.art < 0 || t.art === wahl.art))
    .sort((a, b) => imNamen(b) - imNamen(a) || a.art - b.art || deutsch(b) - deutsch(a) || a.name.localeCompare(b.name, "de", { numeric: true }) || menge(b) - menge(a));
  const n = summe(l);
  $("titel").textContent = wahl.set ? name(daten.sets.find(s => s.nr === wahl.set)) : { frei: "Freie Teile", verbaut: "Verbaute Teile", weg: "Fehlende Teile", alle: "Alle Teile" }[wahl.lage];
  setze($("extra"), `<p class="klein hinweiszeile">${n ? `${teilText(n)}, ${zahl(l.length)} verschiedene` : ""}</p>${teileHinweis()}${l.length ? `<div class="teile">${l.map(t => `<button class="teil" data-teil="${esc(t.k)}">${t.bild ? `<img src="${esc(teilBild(t.bild))}" alt="" loading="lazy" decoding="async">` : `<span class="ohnebild"></span>`}<b>${zahl(menge(t))}×</b><span class="tname">${esc(t.name)}</span><small>${punkt(t.f)}${esc(farbName(t.f))}</small></button>`).join("")}</div>`
    : `<div class="leer"><h3>${{ frei: "Hier ist gerade nichts frei", weg: "Hier fehlt nichts", verbaut: "Hier ist nichts verbaut", alle: "Nichts gefunden" }[wahl.lage]}</h3><p>${{ frei: "Frei sind nur die Teile aus zerlegten Sets.", weg: "Tipp ein Teil an, wenn es nicht mehr da ist, und trag dort ein, wie viele fehlen.", verbaut: "Verbaut sind die Teile aus allen Sets, die aufgebaut sind.", alle: "Mit dieser Suche oder diesem Filter gibt es kein Teil." }[wahl.lage]}</p></div>`}`);
  faerben($("extra"));
}
function teilBlatt(k) {
  const t = vorrat().get(k);
  if (!t) return;
  blattAuf(t.name, `
    <div class="teilkopf">${t.bild ? `<img src="${esc(teilBild(t.bild))}" alt="">` : ""}<div><p>${punkt(t.f)}${esc(farbName(t.f))}</p><p>Teil ${esc(t.p)}, ${esc(arten[t.art])}</p><p id="t-stand"></p></div></div>
    <div class="feld"><span>Steckt in diesen Sets</span><div class="zeilen">${t.sets.map(([s, n]) => `<div><b>${zahl(n)}×</b><span>${esc(name(s))}</span><em class="${s.zustand}">${s.zustand === "aufgebaut" ? "verbaut" : "frei"}</em></div>`).join("")}</div></div>
    <div class="feld"><span>Davon fehlen</span><div class="reihe"><div class="zahlrad" role="group" aria-label="Fehlende Teile"><button data-w="-1" aria-label="Weniger">−</button><output id="t-weg"></output><button data-w="1" aria-label="Mehr">+</button></div></div><p class="klein">Fehlende Teile zählen nicht mehr als frei.</p></div>`);
  faerben(blatt);
  const zeigen = () => { const j = vorrat().get(k); $("t-weg").textContent = j.weg; $("t-stand").innerHTML = `<b>${zahl(j.frei)}</b> frei, <b>${zahl(j.verbaut)}</b> verbaut`; };
  zeigen();
  blatt.querySelector(".zahlrad").onclick = e => {
    const b = e.target.closest("[data-w]");
    if (!b) return;
    const n = Math.min(t.lose + t.verbaut, Math.max(0, (daten.weg[k] || 0) + +b.dataset.w));
    if (n) daten.weg[k] = n; else delete daten.weg[k];
    speichern(); zeigen();
  };
}

/* ---------- „Hier fehlt was“ im Leser ---------- */
/* Elementnummern von Lego zu Teil und Farbe, rund 2 MB. Nur der Leser braucht sie, also nur ablegen und erst dort auspacken. */
async function elementeHolen() {
  const lager = "caches" in window ? await caches.open(TEILE_LAGER).catch(() => null) : null, ort = `./elemente/${TEILE_FASSUNG}`;
  const da = await lager?.match(ort);
  if (da) return da;
  const r = await fetch("teile/elemente.json");
  if (!r.ok) throw new Error("Elemente " + r.status);
  await lager?.put(ort, r.clone()).catch(() => {});
  return r;
}
const SCHRITT_FASSUNG = 1, schrittJe = new Map();
/* Ergebnis je Set: { Heft: { Seite: [[Schlüssel oder null, Anzahl]] } }, null heißt: das Heft hat keine Teileliste */
async function schritteHolen(s, weiter, stopp) {
  const mein = hefteVon(s).filter(h => h.heft && !h.zusatz).map(h => h.heft), ort = `./schritte/${SCHRITT_FASSUNG}/${encodeURIComponent(s.nr)}/${encodeURIComponent(mein.map(h => h.id).sort().join())}`;
  if (schrittJe.has(ort)) return schrittJe.get(ort);
  const lager = "caches" in window ? await caches.open(TEILE_LAGER).catch(() => null) : null, da = await lager?.match(ort);
  let z;
  if (da) z = await da.json();
  else {
    const el = await (await elementeHolen()).json(), zu = new Map();
    for (const [p, f, , bild] of teileJe.get(s.nr)) { const k = p + "/" + f; for (const e of el[p]?.[f] || []) zu.set(String(e), k); if (typeof bild === "number") zu.set(String(bild), k); }
    const dateien = [];
    for (const h of mein) { const datei = await tx("readonly", (_, f) => f.get(h.id)); if (datei) dateien.push({ id: h.id, datei }); }
    const { zuordnen } = await import("./schritte.js");
    z = await zuordnen(dateien, e => zu.get(e) || null, weiter, stopp);
    if (stopp()) return undefined;
    await lager?.put(ort, new Response(JSON.stringify(z))).catch(() => {});
  }
  schrittJe.set(ort, z);
  return z;
}
function fehltHelfer(s, heft) {
  let lauf = 0, arbeit = null, schritte, sicht = "schritt", seite = 1, feld = null, zu = null, gesetzt = false;
  const soll = new Map();
  const reihenfolge = () => hefteVon(s).filter(h => h.heft && !h.zusatz).map(h => h.heft.id);
  /* Alles, was bis zur aufgeschlagenen Seite dran war, gilt als verbaut. Frühere Hefte zählen ganz. */
  function verbaut() {
    const v = new Map();
    for (const id of reihenfolge()) {
      for (const [n, l] of Object.entries(schritte[id] || {})) if (id !== heft.id || +n <= seite) for (const [k, m] of l) if (k) v.set(k, Math.min(soll.get(k).n, (v.get(k) || 0) + m));
      if (id === heft.id) break;
    }
    return v;
  }
  const kachel = (k, oben) => {
    const t = soll.get(k), weg = daten.weg[k] || 0;
    return `<div class="stein ${weg ? "fehlend" : ""}"><button data-fehlt="${esc(k)}" aria-label="${esc(t.name)}, ${esc(farbName(t.f))} fehlt">${t.bild ? `<img src="${esc(teilBild(t.bild))}" alt="">` : ""}<b>${oben}</b><span>${esc(t.name)}</span><small>${punkt(t.f)}${esc(farbName(t.f))}</small></button>${weg ? `<div class="wegzahl"><span>${zahl(weg)} ${weg > 1 ? "fehlen" : "fehlt"}</span><button data-da="${esc(k)}" aria-label="Ein Stück weniger fehlt">−</button></div>` : ""}</div>`;
  };
  function malen() {
    const gerollt = feld.querySelector(".steine")?.scrollLeft || 0, merk = feld.dataset.stand;
    let kopf, inhalt, unklar = 0;
    if (!schritte) sicht = "alle";
    const v = schritte ? verbaut() : new Map();
    if (sicht === "schritt") {
      // Bei 4+ stehen die Teile links und der Bau rechts, deshalb gilt die letzte Seite mit Teilen
      const seiten = Object.keys(schritte[heft.id] || {}).map(Number).filter(n => n <= seite), n = Math.max(0, ...seiten), je = new Map();
      for (const [k, m] of n ? schritte[heft.id][n] : []) if (k) je.set(k, (je.get(k) || 0) + m); else unklar += m;
      kopf = n ? (n === seite ? "Was fehlt hier?" : `Was fehlt? Teile von Seite ${n}`) : "Noch kein Schritt mit Teilen";
      inhalt = [...je].map(([k, m]) => kachel(k, zahl(m) + "×")).join("");
      if (unklar) inhalt += `<p class="klein">${unklar === 1 ? "Ein Teil" : `${unklar} Teile`} auf dieser Seite erkenne ich nicht sicher. Schau unter „Ganzes Set“.</p>`;
      feld.dataset.stand = "s" + n;
    } else {
      kopf = schritte ? "Was fehlt vom ganzen Set?" : "Für dieses Heft kenne ich die Schritte nicht. Hier ist das ganze Set.";
      inhalt = [...soll].sort((a, b) => (v.get(a[0]) || 0) / a[1].n - (v.get(b[0]) || 0) / b[1].n || a[1].f - b[1].f).map(([k, t]) => kachel(k, schritte ? `${zahl(v.get(k) || 0)} von ${zahl(t.n)}` : zahl(t.n) + "×")).join("");
      feld.dataset.stand = "a";
    }
    const ist = [...v.values()].reduce((a, b) => a + b, 0), ganz = [...soll.values()].reduce((a, t) => a + t.n, 0);
    feld.innerHTML = `<div class="l-kopf"><h3>${esc(kopf)}</h3>${schritte ? `<span>${zahl(ist)} von ${zahl(ganz)} Teilen verbaut</span><button data-sicht="${sicht === "alle" ? "schritt" : "alle"}">${sicht === "alle" ? "Dieser Schritt" : "Ganzes Set"}</button>` : ""}<button data-fertig>Fertig</button></div><div class="steine">${inhalt}</div>`;
    faerben(feld);
    if (feld.dataset.stand === merk) feld.querySelector(".steine").scrollLeft = gerollt;
  }
  const satz = t => { feld.innerHTML = `<div class="l-kopf"><h3>${esc(t)}</h3><button data-fertig>Fertig</button></div>`; };
  function aendern(k, um) {
    // Mehr als im Set stecken, kann beim Bauen nicht fehlen
    const alt = daten.weg[k] || 0, n = um < 0 ? alt - 1 : Math.max(alt, Math.min(soll.get(k).n * s.anzahl, alt + 1));
    if (n > 0) daten.weg[k] = n; else delete daten.weg[k];
    if (n > 0 && !s.fehlt) s.fehlt = gesetzt = true;
    else if (gesetzt && ![...soll.keys()].some(x => daten.weg[x])) s.fehlt = gesetzt = false;
    speichern(); malen();
  }
  const tippen = e => {
    const da = e.target.closest("[data-da]"), f = e.target.closest("[data-fehlt]"), w = e.target.closest("[data-sicht]");
    if (da) aendern(da.dataset.da, -1); else if (f) aendern(f.dataset.fehlt, 1);
    else if (w) { sicht = w.dataset.sicht; malen(); } else if (e.target.closest("[data-fertig]")) zu?.();
  };
  return {
    async zeigen(f, n, schluss) {
      seite = n; if (schluss) zu = schluss;
      if (feld !== f) { feld = f; f.addEventListener("click", tippen); }
      if (schritte !== undefined) return malen();
      if (arbeit) return;
      const meiner = ++lauf, stopp = () => meiner !== lauf;
      satz("Die Teile werden geladen …");
      arbeit = (async () => {
        if (!arten.length) { const x = await json("teile/farben.json"); farben = x.farben; arten = x.arten; }
        await teileHolen(s.nr);
        const t = teileJe.get(s.nr);
        if (!t) return satz("Zu diesem Set gibt es keine Teileliste.");
        for (const [p, c, m, bild, na] of t) { const k = p + "/" + c, x = soll.get(k); if (x) x.n += m; else soll.set(k, { n: m, bild, name: na, f: c }); }
        const z = await schritteHolen(s, p => { if (!stopp()) satz(`Ich lese, welche Teile in welchem Schritt drankommen. ${Math.round(p * 100)} %. Das dauert nur beim ersten Mal.`); }, stopp);
        if (stopp()) return;
        schritte = z; malen();
      })().catch(e => { console.warn("Schritte:", e); if (!stopp()) satz(navigator.onLine ? "Das hat nicht geklappt. Mach das Feld zu und probier es noch mal." : "Beim ersten Mal braucht das Internet."); }).finally(() => { if (meiner === lauf) arbeit = null; });
    },
    zu() { lauf++; arbeit = null; if (schritte === undefined) soll.clear(); }
  };
}

/* ---------- Bereich Ideen ---------- */
/* Zählt, was vom Modell da ist. "genau" verlangt auch die Farbe. */
function abgleich(m, v, genau) {
  const schluessel = (grund, f) => genau ? grund + "/" + f : grund, da = new Map(), fehlt = [];
  let soll = 0, ist = 0;
  for (let i = 0; i < m.t.length; i += 2) {
    const [, f, bild, na, grund] = ideen.p[m.t[i]], n = m.t[i + 1], k = schluessel(grund, f), rest = da.has(k) ? da.get(k) : (genau ? v.genau : v.form).get(k) || 0, nimm = Math.min(n, rest);
    da.set(k, rest - nimm); soll += n; ist += nimm;
    if (nimm < n) fehlt.push([n - nimm, na, f, bild]);
  }
  // Abrunden, damit 100 % wirklich heißt: alles da
  return { soll, ist, fehlt, prozent: Math.floor(ist / soll * 100) };
}
function freieFormen() {
  const form = new Map(), genau = new Map();
  for (const t of vorrat().values()) { form.set(t.grund, (form.get(t.grund) || 0) + t.frei); const k = t.grund + "/" + t.f; genau.set(k, (genau.get(k) || 0) + t.frei); }
  return { form, genau };
}
let ideenLauf = null, ideenFehler = false;
const eigeneUmbauten = () => daten.sets.filter(s => umbauten[basis(s.nr)]?.length);
function ideenZeichnen() {
  $("titel").textContent = "Ideen";
  if (!teileBereit()) { if (arten.length) wartet("Teilelisten werden geladen …"); return; }
  if (!ideen) {
    ideenLauf ||= json("ideen.json").then(d => { ideen = d; ideenFehler = false; }, () => { ideenFehler = true; }).then(() => { ideenLauf = null; if (ansicht.bereich === "ideen" && (ideen || ideenFehler) && !blatt.open) { if (ideen) zeichnen(); else wartet("Die Ideen ließen sich nicht laden. Öffne die App einmal mit Internet."); } });
    return wartet("Ideen werden geladen …");
  }
  const v = freieFormen(), worte = falten(ansicht.suche).split(/\s+/).filter(Boolean);
  const passt = (...x) => { const t = falten(x.join(" ")); return worte.every(w => t.includes(w)); };
  const alle = ideen.m.filter(m => passt(m.n, m.nr, ideen.gruppen[m.g])).map(m => ({ m, a: abgleich(m, v, wahl.genau) }));
  const stufe = { alle: () => true, fast: x => x.a.prozent >= 90, ganz: x => x.a.ist === x.a.soll };
  const um = eigeneUmbauten().filter(s => passt(name(s), s.nr, ...umbauten[basis(s.nr)].map(u => u.t)));
  const inGruppe = x => wahl.gruppe < 0 || x.m.g === wahl.gruppe, istUm = wahl.ideen === "umbau";
  setze($("f-zustand"), filterKnopf("idee", "umbau", "Umbauten eurer Sets", um.reduce((n, s) => n + umbauten[basis(s.nr)].length, 0), istUm)
    + [["alle", "Kleine Modelle"], ["fast", "Fast alles da"], ["ganz", "Alles da"]].map(([k, t]) => filterKnopf("idee", k, t, alle.filter(x => stufe[k](x) && inGruppe(x)).length, wahl.ideen === k)).join(""));
  $("t-thema").hidden = istUm; $("t-thema").textContent = "Gruppe";
  setze($("f-thema"), istUm ? "" : ideen.gruppen.map((g, i) => filterKnopf("gruppe", i, g, alle.filter(x => stufe[wahl.ideen](x) && x.m.g === i).length, wahl.gruppe === i)).join(""));
  setze($("werkzeuge"), `${istUm ? "" : `<select id="w-genau" aria-label="Farbe beachten"><option value="">Farbe egal</option><option value="1" ${wahl.genau ? "selected" : ""}>Farbe muss passen</option></select>`}<button class="knopf haupt" data-aufgabe>Bauaufgabe</button>`);
  if (istUm) {
    $("titel").textContent = "Umbauten eurer Sets";
    return setze($("extra"), `<p class="klein hinweiszeile">Fans haben diese Modelle nur aus den Teilen des jeweiligen Sets gebaut. Die Anleitungen sind kostenlos und liegen im Internet.</p>`
      + (um.length ? `<div class="umbauten">${um.map(s => `<section class="block">${umbauKopf(s)}${umbauListe(s)}</section>`).join("")}</div>` : `<div class="leer"><h3>Noch keine Umbauten</h3><p>Zu euren Sets sind noch keine eingetragen. Claude sucht kostenlose mit, wenn du Nummern teilst.</p></div>`));
  }
  const sicht = alle.filter(x => stufe[wahl.ideen](x) && inGruppe(x)).sort((a, b) => b.a.prozent - a.a.prozent || a.a.fehlt.length - b.a.fehlt.length || a.a.soll - b.a.soll);
  $("titel").textContent = wahl.gruppe < 0 ? "Kleine Modelle" : ideen.gruppen[wahl.gruppe];
  setze($("extra"), `<p class="klein hinweiszeile">Offizielle Anleitungen von Lego, verglichen mit den Teilen, die gerade frei sind.</p>${teileHinweis()}` + (sicht.length ? `<div class="karten">${sicht.map(({ m, a }) => `<button class="karte idee ${a.ist === a.soll ? "aufgebaut" : ""}" data-modell="${esc(m.nr)}"><span class="bild">${m.b ? `<img src="${esc(bildUrl(m.nr, m.b, true))}" alt="" loading="lazy" decoding="async">` : "Kein Bild"}</span><span class="iname">${esc(m.n)}</span><span class="daten">${a.ist === a.soll ? `Alle ${zahl(a.soll)} Teile da` : `${zahl(a.ist)} von ${zahl(a.soll)} Teilen da`}</span><span class="balken"><i data-prozent="${a.prozent}"></i></span></button>`).join("")}</div>`
    : `<div class="leer"><h3>Gerade passt nichts</h3><p>${wahl.genau ? "Mit „Farbe egal“ findest du mehr." : "Zerleg ein Set, dann werden seine Teile frei, oder schau unter „Kleine Modelle“, was nur knapp nicht reicht."}</p></div>`));
  faerben($("extra"));
}
const umbauKopf = s => `<div class="umkopf">${s.bild ? `<img src="${esc(bildUrl(s.nr, s.bild, true))}" alt="" loading="lazy">` : ""}<div><h3>${esc(name(s))}</h3><p class="klein">${s.zustand === "aufgebaut" ? "Ist gerade aufgebaut, müsstest du zuerst zerlegen." : "Ist zerlegt, die Teile sind frei."}</p></div></div>`;
const umbauListe = s => `<div class="hefte">${umbauten[basis(s.nr)].map(u => `<a href="${esc(sicherLink(u.u))}" target="_blank" rel="noopener noreferrer"><span class="utitel">${esc(u.t)}</span><span>von ${esc(u.v)}</span></a>`).join("")}</div>`;
function umbauBlatt(nr) {
  const s = daten.sets.find(x => x.nr === nr);
  blattAuf("Was noch daraus wird", umbauKopf(s) + umbauListe(s) + `<p class="klein">Gebaut nur aus den Teilen dieses Sets. Die Anleitungen sind kostenlos und liegen im Internet.</p>`);
}
function modellBlatt(nr) {
  const m = ideen.m.find(x => x.nr === nr), v = freieFormen(), a = abgleich(m, v, wahl.genau), b = wahl.genau ? null : abgleich(m, v, true);
  const bunt = b ? a.ist - b.ist : 0;
  blattAuf(m.n, `
    ${m.b ? `<div class="kopfbild"><img src="${esc(bildUrl(m.nr, m.b, true))}" alt=""></div>` : ""}
    <p>${a.ist === a.soll ? `Alle ${zahl(a.soll)} Teile sind frei.` : `${zahl(a.ist)} von ${zahl(a.soll)} Teilen sind frei.`}${bunt > 0 ? ` ${bunt === 1 ? "Eins davon hat" : `${zahl(bunt)} davon haben`} eine andere Farbe als in der Anleitung.` : ""}</p>
    <div class="hefte">${m.u.map((u, i) => `<a href="${esc(sicherLink(u))}" target="_blank" rel="noopener noreferrer"><span class="utitel">${m.u.length > 1 ? "Bauanleitung " + (i + 1) : "Bauanleitung"}</span><span>PDF bei Lego</span></a>`).join("")}</div>
    ${a.fehlt.length ? `<div class="feld"><span>Das fehlt noch</span><div class="zeilen">${a.fehlt.map(([n, na, f, bild]) => `<div>${bild ? `<img src="${esc(teilBild(bild))}" alt="" loading="lazy">` : ""}<b>${zahl(n)}×</b><span>${esc(na)}</span><em>${punkt(f)}${esc(farbName(f))}</em></div>`).join("")}</div><p class="klein">Oft geht auch ein ähnliches Teil. Zwei kurze Steine ersetzen zum Beispiel einen langen.</p></div>` : ""}
    <div class="reihe"><button class="knopf" data-foto-neu="${esc(m.n)}">Gebaut, Foto ins Album</button></div>`);
  faerben(blatt);
}
/* Bauaufgaben rechnen mit dem, was gerade frei ist */
function aufgabeBlatt() {
  const je = new Map();
  for (const t of vorrat().values()) if (t.art <= 4 && t.frei) je.set(t.f, (je.get(t.f) || 0) + t.frei);
  const haupt = [...je].filter(x => x[1] >= 15).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const eins = l => l[Math.floor(Math.random() * l.length)];
  const was = eins(["ein Tier, das es nicht gibt", "ein Fahrzeug mit drei Rädern", "ein Haus für eine Figur", "eine Brücke, über die ein Auto passt", "einen Roboter mit langen Armen", "ein Boot mit Kajüte", "einen Turm, höher als deine Hand", "ein Flugzeug mit komischen Flügeln", "etwas zu essen", "ein Monster mit mindestens drei Augen", "ein Möbelstück für eine Figur", "den Anfangsbuchstaben deines Namens", "ein Fahrzeug für den Mond", "ein Geschenk für jemanden aus der Familie", "einen Baum mit etwas Verstecktem drin", "eine Maschine, die etwas erfindet"]);
  const regeln = ["Höchstens 30 Teile.", "Höchstens 50 Teile.", "Mindestens ein Teil muss sich bewegen.", "Du hast zehn Minuten.", "Es muss einen Sturz aus Handhöhe überstehen.", "Zu zweit, immer abwechselnd ein Teil.", "Links und rechts müssen gleich aussehen."];
  const f = haupt.length ? eins(haupt) : null;
  if (f) regeln.push(`Am meisten ${farbName(f[0])}, davon sind ${zahl(f[1])} Steine und Platten frei.`, `Nimm viel ${farbName(f[0])}, davon sind ${zahl(f[1])} Steine und Platten frei.`);
  blattAuf("Bauaufgabe", `<p class="aufgabe">Bau ${esc(was)}.</p><p class="aufgabe zwei">${esc(eins(regeln))}</p><div class="reihe"><button class="knopf" data-aufgabe>Andere Aufgabe</button><button class="knopf haupt" data-foto-neu="">Fertig, Foto ins Album</button></div>`);
}

/* ---------- Bedienung ---------- */
$("bereiche").addEventListener("click", e => { const b = e.target.closest("[data-bereich]"); if (b) bereichAuf(b.dataset.bereich); });
document.addEventListener("click", e => {
  const d = s => e.target.closest(`[data-${s}]`)?.getAttribute("data-" + s) ?? null;
  const teil = d("teil"), modell = d("modell"), um = d("umbau"), foto = d("foto-neu"), ts = d("teile-von");
  if (teil !== null) return teilBlatt(teil);
  if (modell !== null) return modellBlatt(modell);
  if (um !== null) return umbauBlatt(um);
  if (d("aufgabe") !== null) return aufgabeBlatt();
  if (foto !== null) return fotoWaehlen(foto);
  if (ts !== null) { Object.assign(wahl, { lage: "alle", art: -1, farbe: "", set: ts }); blatt.close(); return bereichAuf("teile"); }
  const lage = d("lage"), art = d("teilart"), idee = d("idee"), gruppe = d("gruppe");
  if (lage !== null) wahl.lage = lage;
  else if (art !== null) wahl.art = wahl.art === +art ? -1 : +art;
  else if (idee !== null) { wahl.ideen = idee; if (idee === "umbau") wahl.gruppe = -1; }
  else if (gruppe !== null) wahl.gruppe = wahl.gruppe === +gruppe ? -1 : +gruppe;
  else return;
  zeichnen(); nachOben();
});
$("werkzeuge").addEventListener("change", e => {
  const w = e.target.value;
  if (e.target.id === "w-farbe") wahl.farbe = w;
  else if (e.target.id === "w-set") wahl.set = w;
  else if (e.target.id === "w-genau") wahl.genau = !!w;
  zeichnen(); nachOben();
});
bereiche.teile = teileZeichnen;
bereiche.ideen = ideenZeichnen;
// Im Hintergrund holen, damit alles auch ohne Netz da ist
addEventListener("load", () => setTimeout(teileLaden, 2500));
addEventListener("online", () => { teileStand = "neu"; teileLaden(); });
