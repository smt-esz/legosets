"use strict";
/* Kiste: eigene Sets mit Zustand und Link zur Bauanleitung.
   Die eigene Liste liegt nur auf dem Gerät (localStorage, Schlüssel kiste_v1).
   Eingelesene Anleitungen liegen ebenfalls nur auf dem Gerät (IndexedDB, kiste-pdf).
   sets.json  = Setliste von Rebrickable, links.json = von Hand geholte PDF-Adressen bei Lego. */
const APP_VERSION = "1.5.0";
const SCHLUESSEL = "kiste_v1";
const BILDER = "kiste-bilder";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const falten = s => String(s).toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const zahl = n => Number(n).toLocaleString("de-DE");
const kurz = nr => nr.replace(/-1$/, "");
const REPO = "smt-esz/legosets";
const basis = nr => nr.replace(/-\d+$/, "");

/* ---------- Daten ---------- */
/* Kurzfassung für den Start: Namen und Anleitungs-Zeichen der eigenen Sets, damit beim Öffnen sofort alles richtig dasteht
   und nichts nachspringt, wenn links.json und die Datenbank ein paar Millisekunden später antworten. */
let daten = { v: 1, sets: [], weg: {}, gesichert: null, offen: 0 };
let liste = null, links = {}, hefte = [], umbauten = {};
function startLaden() {
  try { const s = JSON.parse(localStorage.getItem("kiste_start")); if (s) { links = s.links || {}; hefte = s.hefte || []; umbauten = s.umbauten || {}; } } catch { /* dann eben ohne */ }
}
function startMerken() {
  const l = {}, um = {};
  for (const s of daten.sets) { const b = basis(s.nr); if (links[b]) l[b] = links[b]; if (umbauten[b]) um[b] = umbauten[b]; }
  const neu = JSON.stringify({ links: l, hefte, umbauten: um });
  try { if (localStorage.getItem("kiste_start") !== neu) localStorage.setItem("kiste_start", neu); } catch { /* nur Komfort */ }
}
const ansicht = { bereich: "sets", zustand: "alle", thema: "", suche: "", sort: "neu", jahr: 0 };
/* Teile, Ideen und Album tragen hier ein, wie sie sich zeichnen (teile.js, album.js) */
const bereiche = {};
const SUCHE = { sets: "Name oder Nummer", teile: "Teil oder Farbe", ideen: "Idee suchen", album: "Foto suchen" };
function bereichAuf(b) {
  if (b !== ansicht.bereich) { ansicht.bereich = b; ansicht.suche = $("suche").value = ""; }
  zeichnen(); nachOben();
}

function sicherLink(u) {
  try { const x = new URL(String(u).trim()); return x.protocol === "https:" || x.protocol === "http:" ? x.href : ""; } catch { return ""; }
}
/* Fehlende Teile: { "3001/5": 2 } */
function wegPutzen(w) {
  const aus = {};
  if (w && typeof w === "object") for (const [k, n] of Object.entries(w).slice(0, 5000)) if (/^[\w.-]{1,40}\/-?\d{1,6}$/.test(k) && n > 0) aus[k] = Math.min(9999, Math.round(n)) || 1;
  return aus;
}
/* Alles, was von außen kommt (Speicher, Sicherungsdatei), läuft hier durch. */
function putzen(s) {
  if (!s || typeof s !== "object" || typeof s.nr !== "string" || !s.nr.trim()) return null;
  const t = (x, n) => typeof x === "string" ? x.slice(0, n) : "";
  return {
    nr: s.nr.trim().slice(0, 40), name: t(s.name, 200) || s.nr, eigen: t(s.eigen, 200),
    jahr: +s.jahr || 0, thema: t(s.thema, 80) || "Ohne Thema", teile: +s.teile || 0, bild: +s.bild || 0,
    zustand: s.zustand === "aufgebaut" ? "aufgebaut" : "zerlegt", fehlt: !!s.fehlt, notiz: t(s.notiz, 2000),
    link: sicherLink(s.link || ""), anzahl: Math.min(99, Math.max(1, Math.round(+s.anzahl) || 1)), seit: +s.seit || Date.now()
  };
}
function laden() {
  const roh = localStorage.getItem(SCHLUESSEL);
  if (!roh) return;
  try {
    const d = JSON.parse(roh);
    daten = { v: 1, sets: (d.sets || []).map(putzen).filter(Boolean), weg: wegPutzen(d.weg), gesichert: d.gesichert || null, offen: +d.offen || 0 };
  } catch {
    // Kaputten Stand nicht überschreiben, sondern beiseitelegen
    localStorage.setItem(SCHLUESSEL + "_defekt", roh);
  }
}
function speichern(geaendert = true) {
  if (geaendert) daten.offen++;
  try { localStorage.setItem(SCHLUESSEL, JSON.stringify(daten)); return true; }
  catch { melden("Konnte nicht gespeichert werden. Bitte jetzt sichern."); return false; }
}

const name = s => s.eigen || links[basis(s.nr)]?.name || s.name;
const legoSeite = nr => "https://www.lego.com/de-de/service/building-instructions/" + encodeURIComponent(basis(nr));
const bildUrl = (nr, bild, gross) => bild ? `https://cdn.rebrickable.com/media/thumbs/sets/${encodeURIComponent(nr)}/${bild}.jpg/${gross ? "1000x800p" : "250x250p"}.jpg` : "";

/* ---------- Gespeicherte Anleitungen ----------
   "hefte" hält die Angaben je Heft, "dateien" die PDF selbst. Getrennt, damit die Übersicht nie große Dateien anfasst. */
let dbVersprechen = null;
function db() {
  return dbVersprechen ||= new Promise((ja, nein) => {
    const a = indexedDB.open("kiste-pdf", 1);
    a.onupgradeneeded = () => { a.result.createObjectStore("hefte", { keyPath: "id" }); a.result.createObjectStore("dateien"); };
    a.onsuccess = () => { a.result.onclose = () => { dbVersprechen = null; }; ja(a.result); };
    a.onerror = () => { dbVersprechen = null; nein(a.error); };
  });
}
async function tx(modus, tun) {
  try { return await txEinmal(modus, tun); }
  catch (e) {
    // iPadOS kappt die Verbindung manchmal, wenn die App länger im Hintergrund war. Einmal neu verbinden.
    if (!["InvalidStateError", "UnknownError"].includes(e?.name)) throw e;
    dbVersprechen = null;
    return txEinmal(modus, tun);
  }
}
async function txEinmal(modus, tun) {
  const d = await db();
  return new Promise((ja, nein) => {
    const t = d.transaction(["hefte", "dateien"], modus), a = tun(t.objectStore("hefte"), t.objectStore("dateien"));
    t.oncomplete = () => ja(a?.result);
    t.onerror = t.onabort = () => nein(t.error || a?.error);
  });
}
const hefteLaden = async () => { hefte = await tx("readonly", h => h.getAll()); };
const heftWeg = id => tx("readwrite", (h, f) => { h.delete(id); f.delete(id); });
const mb = b => b >= 1e9 ? (b / 1e9).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " GB" : Math.max(1, Math.round(b / 1e6)) + " MB";
const dateiname = u => { const n = u.split("/").pop(); try { return decodeURIComponent(n); } catch { return n; } };
/* "6424845 (1).pdf" und "6424845 2.pdf" und "10497_6424845.pdf" (Setnummer davor) sind dasselbe Heft wie "6424845.pdf" */
const kern = n => n.toLowerCase().replace(/\.pdf$/, "").replace(/^(\d{3,7})_(?=\d{7}(?!\d)|\1_)/, "").replace(/(\s*\(\d+\)|\s+\d)$/, "").replace(/[^a-z0-9]+/g, "");

/* Alle Hefte eines Sets: bekannte Adressen und gespeicherte Dateien zusammengeführt */
function hefteVon(s) {
  const pdf = links[basis(s.nr)]?.pdf || [], mein = hefte.filter(h => h.nr === s.nr), benutzt = new Set();
  const haupt = pdf.filter(p => !p.z).length;
  let h = 0, z = 0;
  const aus = pdf.map(p => {
    const da = mein.find(m => kern(m.datei) === kern(dateiname(p.u)));
    if (da) benutzt.add(da.id);
    return { titel: p.z ? "Zusatzheft " + ++z : haupt > 1 ? "Bauanleitung " + ++h : "Bauanleitung", zusatz: p.z, url: p.u, heft: da };
  });
  const rest = mein.filter(m => !benutzt.has(m.id));
  return [...aus, ...rest.map((m, i) => ({ titel: pdf.length ? m.datei.replace(/\.pdf$/i, "") : rest.length > 1 ? "Bauanleitung " + (i + 1) : "Bauanleitung", zusatz: false, heft: m }))];
}
/* Zu welchem Set gehört eine Datei? Erst über die bekannten Adressen, dann über eine Setnummer vorn im Namen */
function setZuDatei(name) {
  const k = kern(name);
  const nr = Object.keys(links).find(n => links[n].pdf.some(p => kern(dateiname(p.u)) === k)) || name.match(/^(\d{3,7})(?=[_\s.-])/)?.[1];
  return nr ? daten.sets.find(s => basis(s.nr) === nr) : undefined;
}
async function heftSpeichern(nr, datei) {
  const id = nr + "/" + kern(datei.name), alt = hefte.find(h => h.id === id);
  const heft = { id, nr, datei: datei.name, groesse: datei.size, seite: alt?.seite || 1, seiten: alt?.seiten || 0, seit: Date.now() };
  // Kopie anlegen, damit nichts mehr an der Datei hängt, die man ausgewählt hat
  const kopie = new Blob([await datei.arrayBuffer()], { type: "application/pdf" });
  await tx("readwrite", (h, f) => { h.put(heft); f.put(kopie, id); });
  hefte = [...hefte.filter(h => h.id !== id), heft];
}
let liest = false;
async function einlesen(dateien, zielNr) {
  if (liest || !dateien.length) return;
  liest = true;
  const offen = [], schlecht = [];
  let gut = 0, voll = false;
  try {
    for (const [i, f] of dateien.entries()) {
      melden(`Anleitung ${i + 1} von ${dateien.length} wird gespeichert …`, "", null, 600000);
      const anfang = await f.slice(0, 1024).text().catch(() => "");
      if (!anfang.includes("%PDF-")) { schlecht.push(f.name); continue; }
      // Kennt die App die Datei, gewinnt das richtige Set, auch wenn man gerade bei einem anderen ist
      const nr = setZuDatei(f.name)?.nr || zielNr;
      if (!nr) { offen.push(f); continue; }
      try { await heftSpeichern(nr, f); gut++; }
      catch (e) { console.warn(e); voll = e?.name === "QuotaExceededError"; schlecht.push(f.name); if (voll) break; }
    }
  } finally { liest = false; }
  navigator.storage?.persist?.();
  zeichnen();
  if (offen.length) zuordnen(offen);
  else if (zielNr && daten.sets.some(s => s.nr === zielNr)) hefteBlatt(zielNr);
  else if (blatt.open) sichernBlatt();
  melden(voll ? "Der Speicher auf dem iPad reicht nicht für alle Anleitungen." : schlecht.length ? `${gut} gespeichert. Ging nicht: ${schlecht.join(", ")}` : gut ? `${gut} ${gut === 1 ? "Anleitung" : "Anleitungen"} gespeichert.` : "Bei diesen Dateien fehlt noch das Set.", "", null, 5000);
}
function zuordnen(dateien) {
  const wahl = [...daten.sets].sort((a, b) => name(a).localeCompare(name(b), "de")).map(s => `<option value="${esc(s.nr)}">${esc(name(s))}, ${esc(kurz(s.nr))}</option>`).join("");
  blattAuf("Wozu gehört das?", daten.sets.length ? `<p>Am Dateinamen war kein Set zu erkennen.</p>${dateien.map((f, i) => `<div class="feld"><label for="z-${i}">${esc(f.name)}, ${mb(f.size)}</label><select id="z-${i}"><option value="">Nicht speichern</option>${wahl}</select></div>`).join("")}<div class="reihe"><button class="knopf haupt" id="z-ok">Speichern</button></div>` : `<p>Trag zuerst das Set ein, dann lies die Anleitung ein.</p>`);
  if ($("z-ok")) $("z-ok").onclick = async () => {
    const plan = dateien.map((f, i) => [f, $("z-" + i).value]).filter(p => p[1]);
    $("z-ok").disabled = true;
    let gut = 0;
    for (const [f, nr] of plan) { try { await heftSpeichern(nr, f); gut++; } catch (e) { console.warn(e); } }
    blatt.close();
    melden(gut < plan.length ? "Nicht alles ließ sich speichern. Ist auf dem iPad noch Platz?" : `${gut} ${gut === 1 ? "Anleitung" : "Anleitungen"} gespeichert.`);
  };
}
let pdfZiel = null;
function pdfWaehlen(nr) { pdfZiel = nr; $("pdf").click(); }

async function lesen(id) {
  const h = hefte.find(x => x.id === id), s = h && daten.sets.find(x => x.nr === h.nr);
  if (!h) return;
  let datei, modul;
  try { datei = await tx("readonly", (_, f) => f.get(id)); modul = await import("./leser.js"); }
  catch (e) { console.warn(e); return melden("Der Leser ließ sich nicht starten."); }
  if (!datei) return melden("Die Datei fehlt. Lies die PDF bitte noch mal ein.");
  modul.aufschlagen({
    datei, seite: h.seite, melden, fehlt: s && window.fehltHelfer?.(s, h),
    titel: s ? name(s) + (hefteVon(s).length > 1 ? ", " + hefteVon(s).find(x => x.heft?.id === id)?.titel : "") : h.datei,
    merken: (seite, seiten) => { h.seite = seite; h.seiten = seiten; tx("readwrite", st => st.put(h)).catch(() => {}); }
  });
}
document.addEventListener("leser-zu", () => { const f = blatt.querySelector("[data-hefte]"); if (f) f.innerHTML = hefteHtml(daten.sets.find(s => s.nr === f.dataset.hefte)); });

/* Antippen: genau ein Heft gespeichert, dann gleich aufschlagen. Sonst die Auswahl. */
function antippen(nr) {
  const s = daten.sets.find(x => x.nr === nr), da = hefteVon(s).filter(h => h.heft && !h.zusatz), haupt = hefteVon(s).filter(h => !h.zusatz);
  if (da.length === 1 && haupt.length === 1) return lesen(da[0].heft.id);
  hefteBlatt(nr);
}
function hefteHtml(s) {
  const alle = hefteVon(s), da = alle.filter(h => h.heft), fern = alle.filter(h => !h.heft);
  const zeile = (u, t, k = "") => `<a class="${k}" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}<span>Im Netz ansehen</span></a>`;
  return `${da.length ? `<div class="hefte">${da.map(h => `<div class="heft"><button data-lesen="${esc(h.heft.id)}"><span>${esc(h.titel)}<small>${h.heft.seiten && h.heft.seite > 1 ? `Seite ${h.heft.seite} von ${h.heft.seiten}` : mb(h.heft.groesse)}</small></span><em>${h.heft.seite > 1 ? "Weiterbauen" : "Aufschlagen"}</em></button><button class="heft-weg" data-heft-weg="${esc(h.heft.id)}" aria-label="${esc(h.titel)} vom iPad löschen"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg></button></div>`).join("")}</div>` : ""}
    ${da.length && !fern.some(h => !h.zusatz) ? "" : `<ol class="weg"><li>Anleitung unten antippen, sie öffnet sich bei Lego.</li><li>Dort auf Teilen, dann „In Dateien sichern“.</li><li>Zurück in der Kiste die PDF einlesen.</li></ol>`}
    <div class="hefte">${s.link ? zeile(s.link, "Eigener Link") : ""}${fern.map(h => zeile(h.url, h.titel, h.zusatz ? "zusatz" : "")).join("")}${zeile(legoSeite(s.nr), alle.some(h => h.url) ? "Seite bei Lego" : "Anleitung bei Lego suchen", alle.some(h => h.url) ? "zusatz" : "")}</div>
    <div class="reihe"><button class="knopf ${da.length ? "" : "haupt"}" data-pdf="${esc(s.nr)}">PDF einlesen</button></div>`;
}
function hefteBlatt(nr) {
  const s = daten.sets.find(x => x.nr === nr);
  blattAuf(name(s), `<div class="hefteblatt" data-hefte="${esc(s.nr)}">${hefteHtml(s)}</div>`);
}

/* ---------- Übersicht ---------- */
const ZUSTAND = {
  alle: ["Alle Sets", () => true],
  aufgebaut: ["Aufgebaut", s => s.zustand === "aufgebaut"],
  zerlegt: ["Zerlegt", s => s.zustand === "zerlegt"],
  fehlt: ["Teile fehlen", s => s.fehlt],
  ohne: ["Ohne Anleitung", s => !hefte.some(h => h.nr === s.nr)]
};
function passt(s) {
  if (!ansicht.suche) return true;
  const text = falten([name(s), s.name, s.nr, s.thema, s.notiz].join(" "));
  return falten(ansicht.suche).split(/\s+/).every(w => text.includes(w));
}
/* Nur anfassen, was sich geändert hat. Sonst flackern bei jeder Kleinigkeit alle Bilder. */
const zuletzt = new WeakMap();
function setze(el, html) { if (zuletzt.get(el) !== html) { zuletzt.set(el, html); el.innerHTML = html; } }
function kartenSetzen(sicht) {
  const feld = $("karten"), alt = new Map([...feld.children].map(k => [k.dataset.nr, k]));
  const neu = sicht.map(s => {
    const html = karte(s), da = alt.get(s.nr);
    if (da && zuletzt.get(da) === html) return da;
    const t = document.createElement("template");
    t.innerHTML = html;
    const k = t.content.firstElementChild;
    const bildAlt = da?.querySelector(".bild img"), bildNeu = k.querySelector(".bild img");
    if (bildAlt && bildNeu && bildAlt.src === bildNeu.src) bildNeu.replaceWith(bildAlt);
    zuletzt.set(k, html);
    return k;
  });
  if (neu.length !== feld.children.length || neu.some((k, i) => feld.children[i] !== k)) feld.replaceChildren(...neu);
}
function summeZeigen() {
  const n = daten.sets.reduce((m, s) => m + s.anzahl, 0), teile = daten.sets.reduce((m, s) => m + s.teile * s.anzahl, 0);
  $("summe").textContent = n ? `${zahl(n)} ${n === 1 ? "Set" : "Sets"}, ${zahl(teile)} Teile` : "Noch leer";
}
const nachOben = () => { $("rollen").scrollTop = 0; };
function zeichnen() {
  const b = bereiche[ansicht.bereich] ? ansicht.bereich : "sets", istSets = b === "sets";
  for (const k of $("bereiche").children) k.setAttribute("aria-pressed", k.dataset.bereich === b);
  $("sets-werkzeuge").hidden = $("karten").hidden = !istSets;
  $("werkzeuge").hidden = $("extra").hidden = istSets;
  $("suche").placeholder = SUCHE[b]; $("suche").setAttribute("aria-label", SUCHE[b]);
  $("suche-leer").hidden = !ansicht.suche;
  summeZeigen(); standZeigen();
  if (!istSets) { $("leer").hidden = true; return bereiche[b](); }
  $("t-thema").textContent = "Thema";
  const alle = daten.sets;
  const themen = [...new Set(alle.map(s => s.thema))].sort((a, b) => a.localeCompare(b, "de"));
  if (ansicht.thema && !themen.includes(ansicht.thema)) ansicht.thema = "";
  const imZustand = s => ZUSTAND[ansicht.zustand][1](s), imThema = s => !ansicht.thema || s.thema === ansicht.thema;
  const stueck = l => l.reduce((n, s) => n + s.anzahl, 0);

  const knopf = (art, wert, text, menge, an) => `<button data-${art}="${esc(wert)}" aria-pressed="${an}">${esc(text)}<span>${zahl(menge)}</span></button>`;
  setze($("f-zustand"), Object.entries(ZUSTAND).map(([k, [t, f]]) => knopf("zustand", k, t, stueck(alle.filter(s => f(s) && imThema(s))), ansicht.zustand === k)).join(""));
  setze($("f-thema"), themen.length > 1 ? themen.map(t => knopf("thema", t, t, stueck(alle.filter(s => s.thema === t && imZustand(s))), ansicht.thema === t)).join("") : "");
  $("t-thema").hidden = themen.length < 2;

  const ordnung = {
    neu: (a, b) => b.seit - a.seit, name: (a, b) => name(a).localeCompare(name(b), "de", { numeric: true }),
    jahr: (a, b) => b.jahr - a.jahr, teile: (a, b) => b.teile - a.teile
  }[ansicht.sort];
  const sicht = alle.filter(s => imZustand(s) && imThema(s) && passt(s)).sort(ordnung);
  $("titel").textContent = (ansicht.thema || ZUSTAND[ansicht.zustand][0]) + (ansicht.thema && ansicht.zustand !== "alle" ? ", " + ZUSTAND[ansicht.zustand][0].toLowerCase() : "");
  kartenSetzen(sicht);

  const leer = $("leer");
  leer.hidden = sicht.length > 0;
  if (!alle.length) leer.innerHTML = `<h3>Welches Set liegt obenauf?</h3><p>Tipp die Nummer ein, die auf dem Karton oder vorn auf der Anleitung steht. Name und Bild kommen von allein.</p><button class="knopf haupt" data-neu>Erstes Set hinzufügen</button>`;
  else if (!sicht.length) leer.innerHTML = `<h3>Nichts gefunden</h3><p>Mit dieser Suche oder diesem Filter ist kein Set in der Kiste.</p><button class="knopf" data-zurueck>Alle Sets zeigen</button>`;
  startMerken();
}
function karte(s) {
  const da = hefte.some(h => h.nr === s.nr), um = umbauten[basis(s.nr)]?.length || 0;
  const info = [`<b>${esc(kurz(s.nr))}</b>`, s.jahr || "", s.teile ? zahl(s.teile) + " Teile" : ""].filter(Boolean).join(", ");
  return `<article class="karte ${s.zustand}" data-nr="${esc(s.nr)}">
    <a href="#" role="button" data-auf aria-label="Bauanleitung ${esc(name(s))} öffnen${da ? ", auf dem iPad gespeichert" : ""}">
      <div class="bild">${s.bild ? `<img src="${esc(bildUrl(s.nr, s.bild, true))}" alt="" loading="lazy" decoding="async">` : "Kein Bild"}</div>${da ? `<span class="buch" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/></svg></span>` : ""}
      <h3>${esc(name(s))}</h3>
      <p class="daten">${info}${s.anzahl > 1 ? `, ${s.anzahl} Stück` : ""}</p>
      <div class="fuss"><span class="z">${s.zustand === "aufgebaut" ? "Aufgebaut" : "Zerlegt"}</span>${s.fehlt ? `<span class="f">Teile fehlen</span>` : ""}</div>
    </a>
    ${um ? `<button class="um" data-umbau="${esc(s.nr)}" aria-label="${um} ${um === 1 ? "Umbau" : "Umbauten"} zu ${esc(name(s))}">${um} ${um === 1 ? "Umbau" : "Umbauten"}</button>` : ""}
    <button class="mehr" data-mehr aria-label="${esc(name(s))} bearbeiten"><svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/></svg></button>
  </article>`;
}
function standZeigen() {
  const k = $("sichern-auf"), g = daten.gesichert;
  const tage = g ? Math.floor((Date.now() - g) / 864e5) : null;
  const wann = g === null ? "Noch nie gesichert" : tage === 0 ? "Heute gesichert" : tage === 1 ? "Gestern gesichert" : `Vor ${tage} Tagen gesichert`;
  $("sicher-stand").textContent = daten.sets.length || g ? wann + (g && daten.offen ? `, ${daten.offen} ${daten.offen === 1 ? "Änderung" : "Änderungen"} seitdem` : "") : "Noch nichts zu sichern";
  k.classList.toggle("faellig", daten.sets.length > 0 && daten.offen >= 10);
}

/* ---------- Blatt und Meldung ---------- */
const blatt = $("blatt");
function blattAuf(titel, inhalt, klasse = "") {
  document.body.append($("meldung"));
  blatt.className = klasse;
  blatt.innerHTML = `<div class="b-kopf"><h2 id="blatt-titel">${esc(titel)}</h2><button class="zu" data-zu>Fertig</button></div><div class="b-inhalt">${inhalt}</div>`;
  if (!blatt.open) blatt.showModal();
  blatt.scrollTop = 0;
}
blatt.addEventListener("click", e => { if (e.target === blatt || e.target.closest("[data-zu]")) blatt.close(); });
blatt.addEventListener("close", () => { document.body.append($("meldung")); blatt.innerHTML = ""; zeichnen(); });

let meldUhr;
function melden(text, knopf, tun, dauer) {
  const m = $("meldung");
  // In einem offenen Blatt muss die Meldung mit hinein, sonst liegt sie dahinter
  (document.querySelector("dialog.leser[open]") || (blatt.open ? blatt : document.body)).append(m);
  m.innerHTML = `<span>${esc(text)}</span>${knopf ? `<button>${esc(knopf)}</button>` : ""}`;
  if (knopf) m.querySelector("button").onclick = () => { m.hidden = true; tun(); };
  m.hidden = false;
  clearTimeout(meldUhr);
  meldUhr = setTimeout(() => { m.hidden = true; }, dauer || (knopf ? 8000 : 3500));
}

/* ---------- Hinzufügen ---------- */
let art = "nummer";
async function setlisteLaden() {
  if (liste) return liste;
  const r = await fetch("sets.json");
  if (!r.ok) throw new Error("sets.json " + r.status);
  const d = await r.json();
  liste = d.sets.map(([nr, n, jahr, t, teile, bild]) => ({ nr, name: n, jahr, thema: d.themen[t], teile, bild, such: falten(n) }));
  return liste;
}
function hinzufuegen() {
  blattAuf("Set hinzufügen", `
    <div class="wahl" id="art"><button data-art="nummer">Nach Nummer</button><button data-art="name">Nach Name</button></div>
    <div class="feld gross"><input id="eingabe" aria-label="Setnummer oder Name" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"></div>
    <div class="treffer" id="treffer" aria-live="polite"></div>`, "oben");
  $("art").onclick = e => { const b = e.target.closest("[data-art]"); if (b) artWaehlen(b.dataset.art, true); };
  $("eingabe").oninput = suchen;
  artWaehlen(art, true);
  setlisteLaden().then(suchen, () => { if ($("treffer")) $("treffer").innerHTML = `<p class="klein">Die Setliste ließ sich nicht laden. Prüf die Verbindung und öffne das Fenster noch mal.</p>`; });
}
function artWaehlen(a, leeren) {
  art = a;
  for (const b of $("art").children) b.setAttribute("aria-pressed", b.dataset.art === a);
  const e = $("eingabe");
  e.inputMode = a === "nummer" ? "numeric" : "text";
  e.placeholder = a === "nummer" ? "z. B. 10497" : "z. B. Millennium Falcon";
  if (leeren) e.value = "";
  e.blur(); e.focus();
  suchen();
}
function finden(text) {
  const q = falten(text.trim());
  if (q.length < (art === "nummer" ? 3 : 2)) return [];
  const aus = [];
  if (art === "nummer") {
    for (const s of liste) if (s.nr.toLowerCase().startsWith(q)) aus.push([basis(s.nr) === q || s.nr === q ? 0 : 1, s]);
    return aus.sort((a, b) => a[0] - b[0] || a[1].nr.length - b[1].nr.length || a[1].nr.localeCompare(b[1].nr, "de", { numeric: true })).slice(0, 12).map(x => x[1]);
  }
  const worte = q.split(/\s+/);
  for (const s of liste) if (worte.every(w => s.such.includes(w))) aus.push(s);
  // Schlüsselanhänger und Bücher haben kaum Teile, echte Sets stehen deshalb vorn
  return aus.sort((a, b) => (b.teile > 20) - (a.teile > 20) || (b.such.startsWith(q)) - (a.such.startsWith(q)) || b.jahr - a.jahr).slice(0, 20);
}
function suchen() {
  const feld = $("treffer"), e = $("eingabe");
  if (!feld) return;
  if (!liste) { feld.innerHTML = `<p class="klein">Setliste wird geladen …</p>`; return; }
  const text = e.value.trim(), t = finden(text);
  const da = new Set(daten.sets.map(s => s.nr));
  feld.innerHTML = t.map(s => `<button data-dazu="${esc(s.nr)}" class="${da.has(s.nr) ? "da" : ""}">${s.bild ? `<img src="${esc(bildUrl(s.nr, s.bild))}" alt="">` : "<i></i>"}<span><b>${esc(links[basis(s.nr)]?.name || s.name)}</b><small>${esc(kurz(s.nr))}, ${s.jahr}, ${zahl(s.teile)} Teile, ${esc(s.thema)}</small></span><em>${da.has(s.nr) ? "In der Kiste" : "Hinzufügen"}</em></button>`).join("")
    || (text.length < 3 ? `<p class="klein">${art === "nummer" ? "Die Nummer steht auf dem Karton und vorn auf der Anleitung." : "Die Namen in der Liste sind englisch, also eher „Fire Station“ als „Feuerwache“."}</p>`
      : `<p class="klein">Dazu steht nichts in der Liste. Du kannst das Set trotzdem eintragen.</p><div class="reihe"><button class="knopf" id="hand">„${esc(text)}“ von Hand eintragen</button></div>`);
  if ($("hand")) $("hand").onclick = () => {
    const schonDa = daten.sets.find(s => s.nr === text || s.nr === text + "-1");
    if (schonDa) return bearbeiten(schonDa.nr);
    dazu({ nr: text, name: art === "nummer" ? "Set " + text : text });
    bearbeiten(text);
  };
  feld.onclick = ev => {
    const b = ev.target.closest("[data-dazu]");
    if (!b) return;
    const s = liste.find(x => x.nr === b.dataset.dazu);
    if (da.has(s.nr)) {
      const mein = daten.sets.find(x => x.nr === s.nr);
      return melden("Das Set ist schon in der Kiste.", "Zweites Exemplar", () => { mein.anzahl++; speichern(); melden(`${name(mein)}: jetzt ${mein.anzahl} Stück.`); });
    }
    dazu(s);
    melden(`${name(s)} ist in der Kiste.`, "Rückgängig", () => { daten.sets = daten.sets.filter(x => x.nr !== s.nr); speichern(); suchen(); });
    e.value = ""; e.focus(); suchen();
  };
}
function dazu(s) {
  const neu = putzen({ ...s, zustand: "zerlegt", seit: Date.now() });
  daten.sets.push(neu);
  speichern();
  zeichnen();
  bilderHolen();
  window.teileLaden?.();
  navigator.storage?.persist?.();
}

/* ---------- Bearbeiten ---------- */
function bearbeiten(nr) {
  const s = daten.sets.find(x => x.nr === nr);
  if (!s) return;
  blattAuf(name(s), `
    ${s.bild ? `<div class="kopfbild"><img src="${esc(bildUrl(s.nr, s.bild, true))}" alt=""></div>` : ""}
    <p>${[esc(kurz(s.nr)), s.jahr || "", s.teile ? zahl(s.teile) + " Teile" : "", esc(s.thema)].filter(Boolean).join(", ")}</p>
    <div class="feld"><span>Zustand</span><div class="wahl" id="e-zustand"><button data-z="zerlegt">Zerlegt</button><button data-z="aufgebaut">Aufgebaut</button></div>
      <label class="haken"><input type="checkbox" id="e-fehlt" ${s.fehlt ? "checked" : ""}>Es fehlen Teile</label></div>
    <div class="feld"><label for="e-notiz">Notiz</label><textarea id="e-notiz" placeholder="z. B. welche Teile fehlen">${esc(s.notiz)}</textarea></div>
    <div class="reihe"><button class="knopf" data-teile-von="${esc(s.nr)}">Teile ansehen</button>${umbauten[basis(s.nr)]?.length ? `<button class="knopf" data-umbau="${esc(s.nr)}">Umbauten ansehen</button>` : ""}</div>
    <div class="feld"><span>Anleitung</span><div id="e-hefte" class="hefteblatt" data-hefte="${esc(s.nr)}">${hefteHtml(s)}</div></div>
    <div class="feld"><label for="e-link">Eigener Link zur Anleitung</label><input id="e-link" type="url" inputmode="url" autocapitalize="off" autocorrect="off" value="${esc(s.link)}" placeholder="https://"><p class="klein" id="e-link-info">Falls Lego nichts hat. Steht dann bei den Anleitungen ganz oben.</p></div>
    <div class="feld"><label for="e-name">Name</label><input id="e-name" value="${esc(s.eigen)}" placeholder="${esc(links[basis(s.nr)]?.name || s.name)}"></div>
    <div class="reihe"><div class="zahlrad" role="group" aria-label="Anzahl"><button data-n="-1" aria-label="Weniger">−</button><output id="e-anzahl">${s.anzahl}</output><button data-n="1" aria-label="Mehr">+</button><span>Stück</span></div>
      <button class="knopf weg rechts" id="e-weg">Aus der Kiste nehmen</button></div>`);
  const zeigeZ = () => { for (const b of $("e-zustand").children) b.setAttribute("aria-pressed", b.dataset.z === s.zustand); };
  zeigeZ();
  $("e-zustand").onclick = e => { const b = e.target.closest("[data-z]"); if (b && b.dataset.z !== s.zustand) { s.zustand = b.dataset.z; speichern(); zeigeZ(); } };
  $("e-fehlt").onchange = e => { s.fehlt = e.target.checked; speichern(); };
  // Jede Eingabe wird sofort gespeichert, zählt aber erst beim Verlassen des Feldes als Änderung
  const text = (id, feld) => { $(id).oninput = e => { s[feld] = e.target.value.trim(); speichern(false); }; $(id).onchange = () => speichern(); };
  text("e-notiz", "notiz"); text("e-name", "eigen");
  $("e-link").oninput = e => {
    const roh = e.target.value.trim(), ok = sicherLink(roh);
    if (roh && !ok) { $("e-link-info").textContent = "Das ist noch keine vollständige Adresse. Sie beginnt mit https://"; return; }
    s.link = ok; speichern(false);
    $("e-link-info").textContent = ok ? "Gespeichert." : "Falls Lego nichts hat.";
    $("e-hefte").innerHTML = hefteHtml(s);
  };
  $("e-link").onchange = () => speichern();
  blatt.querySelector(".zahlrad").onclick = e => { const b = e.target.closest("[data-n]"); if (!b) return; s.anzahl = Math.min(99, Math.max(1, s.anzahl + +b.dataset.n)); $("e-anzahl").textContent = s.anzahl; speichern(); };
  $("e-weg").onclick = () => {
    const platz = daten.sets.indexOf(s);
    daten.sets.splice(platz, 1); speichern(); blatt.close();
    // Die Anleitungen gehen erst mit, wenn Rückgängig nicht mehr da ist
    setTimeout(async () => {
      if (daten.sets.some(x => x.nr === s.nr)) return;
      for (const h of hefte.filter(h => h.nr === s.nr)) await heftWeg(h.id).catch(() => {});
      hefte = hefte.filter(h => h.nr !== s.nr);
    }, 9000);
    melden(`${name(s)} ist raus.`, "Rückgängig", () => { daten.sets.splice(platz, 0, s); speichern(); zeichnen(); });
  };
}

/* ---------- Sichern und Export ---------- */
function sichernBlatt() {
  const ohne = ohneHeft().length;
  blattAuf("Sichern und Export", `
    <div class="block"><h3>Sicherung</h3><p class="klein">Eine Datei mit allen Sets, Zuständen und Notizen. Am besten in „Dateien“ auf iCloud Drive ablegen, dann übersteht sie auch ein neues iPad.</p>
      <div class="reihe"><button class="knopf haupt" id="s-aus">Sicherung speichern</button><button class="knopf" id="s-ein">Sicherung einlesen</button></div></div>
    <div class="block"><h3>Album</h3><p class="klein">Die Fotos stecken nicht in der Sicherung oben, das Album sicherst du einzeln. Zurück kommt es über „Sicherung einlesen“.</p>
      <div class="reihe"><button class="knopf" id="s-album">Album sichern</button></div></div>
    <div class="block"><h3>Anleitungen auf dem iPad</h3><p class="klein">${hefte.length ? `${hefte.length} ${hefte.length === 1 ? "Heft" : "Hefte"}, ${mb(hefte.reduce((n, h) => n + h.groesse, 0))}. ` : ""}Du kannst mehrere PDFs auf einmal auswählen. Kennt die App die Datei, sortiert sie sie selbst zum Set. In der Sicherung sind die PDFs nicht drin, lass sie deshalb auch in „Dateien“ liegen.</p>
      <div class="reihe"><button class="knopf" data-pdf="">PDFs einlesen</button></div></div>
    <div class="block"><h3>Nummern für Claude</h3><p class="klein">${ohne ? `${ohne === 1 ? "1 Set hat" : `${ohne} Sets haben`} noch keine Anleitung auf dem iPad. Nur ${ohne === 1 ? "diese Nummer geht" : "diese Nummern gehen"} raus. Mit „Teilen“ schickst du sie als Textdatei per AirDrop auf ein anderes Gerät und gibst sie dort Claude. Ein Auftrag steht schon dabei: Claude sucht die Anleitungen und führt dich Schritt für Schritt, bis sie auf dem iPad sind.` : daten.sets.length ? "Alle Sets haben ihre Anleitung, es gibt nichts zu teilen." : "Sobald Sets ohne Anleitung in der Kiste sind, kannst du hier ihre Nummern teilen."}</p>
      <div class="reihe"><button class="knopf" id="s-teilen" ${ohne ? "" : "disabled"}>Nummern teilen</button><button class="knopf" id="s-nummern" ${ohne ? "" : "disabled"}>Nummern kopieren</button></div></div>
    <div class="block"><h3>App</h3><p class="klein">Version ${APP_VERSION}. <span id="offline-stand">Wird geprüft …</span></p>
      <div class="reihe"><button class="knopf" id="s-version">Nach neuer Version suchen</button></div></div>
    <p class="klein"> Setdaten und Bilder: Rebrickable. Anleitungen: Lego. Diese App ist privat und wurde von der LEGO Gruppe weder genehmigt noch gesponsert.</p>`);
  offlineStand();
  $("s-version").onclick = versionSuchen;
  $("s-aus").onclick = sichern;
  $("s-album").onclick = () => albumSichern().catch(() => melden("Das Album ließ sich nicht packen."));
  $("s-ein").onclick = () => $("datei").click();
  $("s-nummern").onclick = nummern;
  $("s-teilen").onclick = nummernTeilen;
}
const zwei = n => String(n).padStart(2, "0");
const tag = d => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
/* Auf dem iPad das Teilen-Menü mit AirDrop, sonst ein normaler Download. Ergebnis: "geteilt", "geladen" oder "abgebrochen". */
async function ausgeben(datei) {
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [datei] })) {
    try { await navigator.share({ files: [datei] }); return "geteilt"; }
    catch (e) { if (e.name === "AbortError") return "abgebrochen"; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(datei); a.download = datei.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return "geladen";
}
async function sichern() {
  const d = new Date();
  const datei = new File([JSON.stringify({ typ: "kiste-sicherung", version: 1, erstellt: d.toISOString(), sets: daten.sets, weg: daten.weg }, null, 1)],
    `kiste-sicherung-${tag(d)}.json`, { type: "application/json" });
  if (await ausgeben(datei) === "abgebrochen") return melden("Sicherung abgebrochen.");
  daten.gesichert = Date.now(); daten.offen = 0; speichern(false); standZeigen();
  melden("Sicherung erstellt.");
}
$("datei").onchange = async e => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  let neu, neuWeg;
  try {
    const d = JSON.parse(await f.text());
    if (d.typ === "kiste-album") return await albumEinlesen(d);
    if (d.typ !== "kiste-sicherung" || !Array.isArray(d.sets)) throw 0;
    neu = [...new Map(d.sets.map(putzen).filter(Boolean).map(s => [s.nr, s])).values()];
    neuWeg = wegPutzen(d.weg);
  } catch { return melden("Das ist keine Sicherung aus dieser App."); }
  const uebernehmen = ersetzen => {
    const vorher = daten.sets, vorherWeg = daten.weg;
    const inDatei = new Set(neu.map(s => s.nr));
    daten.sets = ersetzen ? neu : [...vorher.filter(s => !inDatei.has(s.nr)), ...neu];
    daten.weg = ersetzen ? neuWeg : { ...vorherWeg, ...neuWeg };
    speichern(); bilderHolen(); window.teileLaden?.(); blatt.close(); zeichnen();
    melden(`${neu.length} Sets eingelesen.`, "Rückgängig", () => { daten.sets = vorher; daten.weg = vorherWeg; speichern(); zeichnen(); });
  };
  if (!daten.sets.length) return uebernehmen(true);
  blattAuf("Sicherung einlesen", `<p>In der Datei stehen ${neu.length} Sets, in der Kiste liegen gerade ${daten.sets.length}.</p>
    <p>Beim Ergänzen bleibt alles da. Kommt ein Set in beiden vor, gilt der Stand aus der Datei. Beim Ersetzen zählt nur noch die Datei.</p>
    <div class="reihe"><button class="knopf haupt" id="i-dazu">Ergänzen</button><button class="knopf weg" id="i-neu">Ersetzen</button></div>`);
  $("i-dazu").onclick = () => uebernehmen(false);
  $("i-neu").onclick = () => uebernehmen(true);
};
$("pdf").onchange = e => { const f = [...e.target.files]; e.target.value = ""; einlesen(f, pdfZiel); };
/* Dieselbe Regel wie der Filter „Ohne Anleitung“ */
const ohneHeft = () => daten.sets.filter(ZUSTAND.ohne[1]);
/* Auftrag für Claude. Muss auch in einem neuen Chat ohne Vorgeschichte verständlich sein.
   Die Setnummern stehen am Ende unter KISTE-NUMMERN, daran liest werkzeug/links.py sie aus. */
const nummernText = offen => `Ich habe eine App für unsere Lego-Sets, die Kiste. Sie läuft auf meinem iPad, dort gibt es kein Claude. ${offen.length === 1 ? "Zu dem Set unten fehlt" : "Zu den Sets unten fehlen"} mir noch die Bauanleitungen.

Bitte mach das:
- Such zu jeder Nummer die offizielle Anleitung bei Lego: https://www.lego.com/de-de/service/building-instructions/SETNUMMER
- Steht dort keine PDF, schau bei Brickset im Reiter „Instructions“, dort stehen oft die Adressen auf dem Lego-Server: https://brickset.com/sets/SETNUMMER-1
- Nimm alle Hefte, die zum Set gehören, in der Fassung für Europa (V29), nicht dasselbe Heft doppelt.
- Gib mir die PDFs hier als Datei, ab zwei Stück als ein ZIP. Kannst du nichts herunterladen, gib mir die direkten Links.
- Benenn jede PDF so: Setnummer, Unterstrich, Dateiname von Lego. Beispiel: 60461_6557549.pdf. Daran erkennt die App das Set.
- Findest du etwas nicht oder passt ein Name nicht zur Nummer, sag es mir und rate nicht.
- Hast du Zugriff auf das Repository ${REPO}, lies dort zuerst die CLAUDE.md und trag die Adressen und Umbauten ein. Die PDFs kommen nie ins Repository.

Führ mich danach Schritt für Schritt durch, bis die Anleitungen auf dem iPad sind. Immer nur ein Schritt, dann warte auf meine Antwort:
- Datei auf diesem Gerät sichern und per AirDrop ans iPad schicken, dort in „Dateien“ ablegen.
- Ist es ein ZIP, in „Dateien“ einmal antippen, dann entsteht ein Ordner mit den PDFs.
- Kiste über das Symbol auf dem Home-Bildschirm öffnen, nicht in Safari.
- „Sichern und Export“, „PDFs einlesen“, alle PDFs auswählen und öffnen. Die App offen lassen, bis sie fertig ist.
- Nachsehen, ob die Sets jetzt ein gelbes Buchsymbol haben und unter „Ohne Anleitung“ nichts mehr davon steht.

KISTE-NUMMERN v1
${offen.map(s => `${s.nr} ${s.name}`).join("\n")}`;
async function nummernTeilen() {
  const offen = ohneHeft();
  if (!offen.length) return melden("Alle Sets haben ihre Anleitung.");
  const wie = await ausgeben(new File([nummernText(offen) + "\n"], `kiste-nummern-${tag(new Date())}.txt`, { type: "text/plain" }));
  if (wie === "geladen") melden("Die Datei mit den Nummern liegt bei den Downloads.");
}
async function nummern() {
  const offen = ohneHeft();
  if (!offen.length) return melden("Alle Sets haben ihre Anleitung.");
  const text = nummernText(offen);
  try { await navigator.clipboard.writeText(text); melden(`${offen.length === 1 ? "1 Nummer" : `${offen.length} Nummern`} kopiert. Jetzt im Chat einfügen.`); }
  catch {
    blattAuf("Nummern kopieren", `<p>Automatisch kopieren ging nicht. Text antippen, alles auswählen, kopieren.</p><div class="feld"><textarea id="n-text" readonly rows="12" aria-label="Nummern"></textarea></div>`);
    $("n-text").value = text; $("n-text").select();
  }
}

/* ---------- Bilder der eigenen Sets auf dem Gerät behalten ---------- */
let holt = false;
async function bilderHolen() {
  if (holt || !("caches" in window) || !navigator.onLine) return;
  holt = true;
  try {
    const c = await caches.open(BILDER);
    for (const s of [...daten.sets]) {
      const u = bildUrl(s.nr, s.bild, true);
      if (!u || await c.match(u)) continue;
      try { await c.put(u, await fetch(u, { mode: "no-cors" })); } catch { /* nächstes Mal */ }
    }
  } catch { /* ohne Zwischenspeicher kommen die Bilder aus dem Netz */ }
  holt = false;
}

/* ---------- Bedienung ---------- */
document.addEventListener("click", e => {
  const t = e.target, nr = t.closest("[data-nr]")?.dataset.nr;
  if (t.closest("a[target=_blank]") && !navigator.onLine) { e.preventDefault(); return melden("Das geht nur mit Internet."); }
  if (t.closest("[data-mehr]")) return bearbeiten(nr);
  if (t.closest("[data-auf]")) { e.preventDefault(); return antippen(nr); }
  const l = t.closest("[data-lesen]"), hw = t.closest("[data-heft-weg]"), pd = t.closest("[data-pdf]");
  if (l) return lesen(l.dataset.lesen);
  if (pd) return pdfWaehlen(pd.dataset.pdf || null);
  if (hw) {
    const id = hw.dataset.heftWeg, h = hefte.find(x => x.id === id), feld = hw.closest("[data-hefte]"), zeigen = () => { feld.innerHTML = hefteHtml(daten.sets.find(s => s.nr === h.nr)); };
    hefte = hefte.filter(x => x !== h); zeigen();
    const uhr = setTimeout(() => heftWeg(id).catch(() => {}), 9000);
    return melden("Anleitung vom iPad gelöscht.", "Rückgängig", () => { clearTimeout(uhr); hefte.push(h); if (feld.isConnected) zeigen(); else zeichnen(); });
  }
  if (t.closest("[data-neu]")) return hinzufuegen();
  if (t.closest("[data-zurueck]")) { Object.assign(ansicht, { zustand: "alle", thema: "", suche: "" }); $("suche").value = ""; return zeichnen(); }
  const z = t.closest("[data-zustand]"), th = t.closest("[data-thema]");
  if (z) ansicht.zustand = z.dataset.zustand;
  else if (th) ansicht.thema = ansicht.thema === th.dataset.thema ? "" : th.dataset.thema;
  else return;
  zeichnen(); nachOben();
});
$("neu").onclick = hinzufuegen;
$("sichern-auf").onclick = sichernBlatt;
$("suche").oninput = e => { ansicht.suche = e.target.value.trim(); zeichnen(); nachOben(); };
$("suche-leer").onclick = () => { $("suche").value = ansicht.suche = ""; zeichnen(); $("suche").focus(); };
$("sort").onchange = e => { ansicht.sort = e.target.value; localStorage.setItem("kiste_sort", ansicht.sort); zeichnen(); };
document.addEventListener("error", e => { if (e.target.matches?.(".bild img")) e.target.replaceWith("Kein Bild"); else if (e.target.matches?.(".treffer img")) e.target.replaceWith(document.createElement("i")); else if (e.target.matches?.(".kopfbild img")) e.target.parentNode.remove(); }, true);

/* ---------- Die App steht fest, nur die Liste rollt ---------- */
for (const typ of ["gesturestart", "gesturechange"]) document.addEventListener(typ, e => e.preventDefault(), { passive: false });
document.addEventListener("dragstart", e => e.preventDefault());
document.addEventListener("contextmenu", e => { if (!e.target.closest("input, textarea, a[target=_blank]")) e.preventDefault(); });
/* Die Tastatur schiebt auf dem iPad die ganze Seite hoch und lässt sie manchmal so stehen.
   Deshalb bekommt das Blatt nur den sichtbaren Platz, und danach rutscht alles zurück. */
const sicht = window.visualViewport;
function platz() {
  if (!sicht || sicht.scale > 1.01) return;
  const tastatur = innerHeight - sicht.height > 120;
  document.documentElement.style.setProperty("--platz", tastatur ? Math.round(sicht.height) + "px" : "100dvh");
  document.documentElement.classList.toggle("tastatur", tastatur);
  if (scrollY || scrollX) scrollTo(0, 0);
  const feld = document.activeElement;
  if (tastatur && blatt.contains(feld) && feld.matches("input, textarea")) feld.scrollIntoView({ block: "nearest" });
}
sicht?.addEventListener("resize", platz);
document.addEventListener("focusout", () => setTimeout(() => { if (scrollY || scrollX) scrollTo(0, 0); }, 60));

/* ---------- Neue Versionen: nie von allein neu laden ---------- */
let anmeldung = null;
function wartetZeigen() { $("update").hidden = !(anmeldung?.waiting && navigator.serviceWorker.controller); }
function uebernehmen() {
  const w = anmeldung?.waiting;
  if (!w) return location.reload();
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
  w.postMessage("uebernehmen");
}
$("update-laden").onclick = uebernehmen;
if ("serviceWorker" in navigator) {
  // Erst wenn die Seite steht, damit das Anmelden den Start nicht bremst
  const los = () => navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
    anmeldung = reg;
    wartetZeigen();
    const beobachten = w => w?.addEventListener("statechange", wartetZeigen);
    beobachten(reg.installing);
    reg.addEventListener("updatefound", () => beobachten(reg.installing));
    let zuletztGefragt = Date.now();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden || Date.now() - zuletztGefragt < 6e5) return;
      zuletztGefragt = Date.now();
      reg.update().catch(() => {});
    });
  }).catch(e => console.warn("Service Worker:", e));
  if (document.readyState === "complete") los(); else addEventListener("load", los);
}
async function versionSuchen() {
  const k = $("s-version");
  if (!anmeldung) return melden("Hier kann die App nicht selbst nachsehen. Lade die Seite neu.");
  k.disabled = true; k.textContent = "Sucht …";
  try {
    const r = await fetch("sw.js", { cache: "no-store", signal: AbortSignal.timeout(12000) });
    const neu = r.ok && /VERSION = "([^"]+)"/.exec(await r.text())?.[1];
    if (!neu) throw new Error("keine Nummer");
    if (neu === APP_VERSION) return melden("Du hast die neueste Version.");
    await anmeldung.update();
    const w = anmeldung.installing || anmeldung.waiting;
    if (!w) throw new Error("noch nicht da");
    await new Promise((ja, nein) => {
      const uhr = setTimeout(nein, 90000);
      const f = () => { if (w.state === "installed") { clearTimeout(uhr); ja(); } else if (w.state === "redundant") { clearTimeout(uhr); nein(new Error("abgebrochen")); } };
      w.addEventListener("statechange", f); f();
    });
    melden(`Version ${neu} ist da.`, "Jetzt laden", uebernehmen);
  } catch {
    melden(navigator.onLine ? "Das hat gerade nicht geklappt. Versuch es in ein paar Minuten noch mal." : "Kein Internet. Die App läuft trotzdem weiter.");
  } finally { if (k.isConnected) { k.disabled = false; k.textContent = "Nach neuer Version suchen"; } }
}
/* Sagt ehrlich, ob die App gerade ohne Netz starten würde */
async function offlineStand() {
  let text = "Noch nicht für offline bereit. Lass die App kurz mit Internet offen.";
  try {
    const c = await caches.open("kiste-" + APP_VERSION);
    if (navigator.serviceWorker?.controller && await c.match("index.html") && await c.match("pdfjs/pdf.worker.js")) text = "Läuft auch ohne Internet.";
  } catch { /* bleibt beim Hinweis */ }
  if ($("offline-stand")) $("offline-stand").textContent = text;
}

/* ---------- Start: erst zeichnen, dann alles andere ---------- */
laden();
startLaden();
const gemerkt = localStorage.getItem("kiste_sort");
if (gemerkt && [...$("sort").options].some(o => o.value === gemerkt)) $("sort").value = ansicht.sort = gemerkt;
zeichnen();
const nachgeladen = () => { if (!blatt.open) zeichnen(); else startMerken(); };
fetch("umbauten.json").then(r => r.ok ? r.json() : Promise.reject(r.status)).then(d => { umbauten = d; nachgeladen(); }).catch(() => {});
fetch("links.json").then(r => r.ok ? r.json() : Promise.reject(r.status)).then(d => { links = d; nachgeladen(); }).catch(() => {});
hefteLaden().then(nachgeladen, () => melden("Die gespeicherten Anleitungen ließen sich nicht laden."));
addEventListener("load", () => setTimeout(() => { bilderHolen(); if (daten.sets.length) navigator.storage?.persist?.(); }, 1500));
addEventListener("online", () => bilderHolen());
