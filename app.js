"use strict";
/* Kiste: eigene Sets mit Zustand und Link zur Bauanleitung.
   Die eigene Liste liegt nur auf dem Gerät (localStorage, Schlüssel kiste_v1).
   sets.json  = Setliste von Rebrickable, links.json = von Hand geholte PDF-Adressen bei Lego. */
const APP_VERSION = "1.0.0";
const SCHLUESSEL = "kiste_v1";
const BILDER = "kiste-bilder";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const falten = s => String(s).toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const zahl = n => Number(n).toLocaleString("de-DE");
const kurz = nr => nr.replace(/-1$/, "");
const basis = nr => nr.replace(/-\d+$/, "");

/* ---------- Daten ---------- */
let daten = { v: 1, sets: [], gesichert: null, offen: 0 };
let liste = null, links = {};
const ansicht = { zustand: "alle", thema: "", suche: "", sort: "neu" };

function sicherLink(u) {
  try { const x = new URL(String(u).trim()); return x.protocol === "https:" || x.protocol === "http:" ? x.href : ""; } catch { return ""; }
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
    daten = { v: 1, sets: (d.sets || []).map(putzen).filter(Boolean), gesichert: d.gesichert || null, offen: +d.offen || 0 };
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

/* Was beim Antippen passiert: eigener Link, sonst PDF, sonst Auswahl, sonst die Lego-Seite */
function anleitung(s) {
  if (s.link) return { url: s.link };
  const pdf = links[basis(s.nr)]?.pdf || [];
  const hefte = pdf.filter(p => !p.z);
  if (hefte.length === 1) return { url: hefte[0].u };
  if (pdf.length) return { auswahl: true };
  return { url: legoSeite(s.nr), seite: true };
}
function hefteHtml(s) {
  const pdf = links[basis(s.nr)]?.pdf || [];
  let h = 0, z = 0;
  const haupt = pdf.filter(p => !p.z).length;
  const zeile = (u, t, k = "") => `<a class="${k}" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}<span>öffnen</span></a>`;
  return `<div class="hefte">${s.link ? zeile(s.link, "Eigener Link") : ""}${pdf.map(p => p.z ? zeile(p.u, "Zusatzheft " + ++z, "zusatz") : zeile(p.u, haupt > 1 ? "Bauanleitung " + ++h : "Bauanleitung")).join("")}${zeile(legoSeite(s.nr), pdf.length ? "Seite bei Lego" : "Anleitung bei Lego suchen", pdf.length ? "zusatz" : "")}</div>`;
}

/* ---------- Übersicht ---------- */
const ZUSTAND = {
  alle: ["Alle Sets", () => true],
  aufgebaut: ["Aufgebaut", s => s.zustand === "aufgebaut"],
  zerlegt: ["Zerlegt", s => s.zustand === "zerlegt"],
  fehlt: ["Teile fehlen", s => s.fehlt]
};
function passt(s) {
  if (!ansicht.suche) return true;
  const text = falten([name(s), s.name, s.nr, s.thema, s.notiz].join(" "));
  return falten(ansicht.suche).split(/\s+/).every(w => text.includes(w));
}
function zeichnen() {
  const alle = daten.sets;
  const themen = [...new Set(alle.map(s => s.thema))].sort((a, b) => a.localeCompare(b, "de"));
  if (ansicht.thema && !themen.includes(ansicht.thema)) ansicht.thema = "";
  const imZustand = s => ZUSTAND[ansicht.zustand][1](s), imThema = s => !ansicht.thema || s.thema === ansicht.thema;
  const stueck = l => l.reduce((n, s) => n + s.anzahl, 0);

  const n = stueck(alle), teile = alle.reduce((m, s) => m + s.teile * s.anzahl, 0);
  $("summe").textContent = n ? `${zahl(n)} ${n === 1 ? "Set" : "Sets"}, ${zahl(teile)} Teile` : "Noch leer";
  const knopf = (art, wert, text, menge, an) => `<button data-${art}="${esc(wert)}" aria-pressed="${an}">${esc(text)}<span>${zahl(menge)}</span></button>`;
  $("f-zustand").innerHTML = Object.entries(ZUSTAND).map(([k, [t, f]]) => knopf("zustand", k, t, stueck(alle.filter(s => f(s) && imThema(s))), ansicht.zustand === k)).join("");
  $("f-thema").innerHTML = themen.length > 1 ? themen.map(t => knopf("thema", t, t, stueck(alle.filter(s => s.thema === t && imZustand(s))), ansicht.thema === t)).join("") : "";
  $("t-thema").hidden = themen.length < 2;
  $("suche-leer").hidden = !ansicht.suche;

  const ordnung = {
    neu: (a, b) => b.seit - a.seit, name: (a, b) => name(a).localeCompare(name(b), "de", { numeric: true }),
    jahr: (a, b) => b.jahr - a.jahr, teile: (a, b) => b.teile - a.teile
  }[ansicht.sort];
  const sicht = alle.filter(s => imZustand(s) && imThema(s) && passt(s)).sort(ordnung);
  $("titel").textContent = (ansicht.thema || ZUSTAND[ansicht.zustand][0]) + (ansicht.thema && ansicht.zustand !== "alle" ? ", " + ZUSTAND[ansicht.zustand][0].toLowerCase() : "");
  $("karten").innerHTML = sicht.map(karte).join("");

  const leer = $("leer");
  leer.hidden = sicht.length > 0;
  if (!alle.length) leer.innerHTML = `<h3>Welches Set liegt obenauf?</h3><p>Tipp die Nummer ein, die auf dem Karton oder vorn auf der Anleitung steht. Name und Bild kommen von allein.</p><button class="knopf haupt" data-neu>Erstes Set hinzufügen</button>`;
  else if (!sicht.length) leer.innerHTML = `<h3>Nichts gefunden</h3><p>Mit dieser Suche oder diesem Filter ist kein Set in der Kiste.</p><button class="knopf" data-zurueck>Alle Sets zeigen</button>`;
  standZeigen();
}
function karte(s) {
  const a = anleitung(s);
  const ziel = a.auswahl ? `href="#" role="button" data-auswahl` : `href="${esc(a.url)}" target="_blank" rel="noopener noreferrer"`;
  const info = [`<b>${esc(kurz(s.nr))}</b>`, s.jahr || "", s.teile ? zahl(s.teile) + " Teile" : ""].filter(Boolean).join(", ");
  return `<article class="karte ${s.zustand}" data-nr="${esc(s.nr)}">
    <a ${ziel} aria-label="Bauanleitung ${esc(name(s))} öffnen">
      <div class="bild">${s.bild ? `<img src="${esc(bildUrl(s.nr, s.bild, true))}" alt="" loading="lazy" decoding="async">` : "Kein Bild"}</div>
      <h3>${esc(name(s))}</h3>
      <p class="daten">${info}${s.anzahl > 1 ? `, ${s.anzahl} Stück` : ""}</p>
      <div class="fuss"><span class="z">${s.zustand === "aufgebaut" ? "Aufgebaut" : "Zerlegt"}</span>${s.fehlt ? `<span class="f">Teile fehlen</span>` : ""}</div>
    </a>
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
function melden(text, knopf, tun) {
  const m = $("meldung");
  // In einem offenen Blatt muss die Meldung mit hinein, sonst liegt sie dahinter
  (blatt.open ? blatt : document.body).append(m);
  m.innerHTML = `<span>${esc(text)}</span>${knopf ? `<button>${esc(knopf)}</button>` : ""}`;
  if (knopf) m.querySelector("button").onclick = () => { m.hidden = true; tun(); };
  m.hidden = false;
  clearTimeout(meldUhr);
  meldUhr = setTimeout(() => { m.hidden = true; }, knopf ? 8000 : 3500);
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
    <div class="feld"><span>Anleitung</span><div id="e-hefte">${hefteHtml(s)}</div></div>
    <div class="feld"><label for="e-link">Eigener Link zur Anleitung</label><input id="e-link" type="url" inputmode="url" autocapitalize="off" autocorrect="off" value="${esc(s.link)}" placeholder="https://"><p class="klein" id="e-link-info">Hat Vorrang vor allem anderen und öffnet sich beim Antippen der Kachel.</p></div>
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
    $("e-link-info").textContent = ok ? "Gespeichert. Die Kachel öffnet jetzt diesen Link." : "Ohne eigenen Link nimmt die App die Anleitung von Lego.";
    $("e-hefte").innerHTML = hefteHtml(s);
  };
  $("e-link").onchange = () => speichern();
  blatt.querySelector(".zahlrad").onclick = e => { const b = e.target.closest("[data-n]"); if (!b) return; s.anzahl = Math.min(99, Math.max(1, s.anzahl + +b.dataset.n)); $("e-anzahl").textContent = s.anzahl; speichern(); };
  $("e-weg").onclick = () => {
    const platz = daten.sets.indexOf(s);
    daten.sets.splice(platz, 1); speichern(); blatt.close();
    melden(`${name(s)} ist raus.`, "Rückgängig", () => { daten.sets.splice(platz, 0, s); speichern(); zeichnen(); });
  };
}

/* ---------- Sichern und Export ---------- */
function sichernBlatt() {
  const ohne = daten.sets.filter(s => !links[basis(s.nr)]).length;
  blattAuf("Sichern und Export", `
    <div class="block"><h3>Sicherung</h3><p class="klein">Eine Datei mit allen Sets, Zuständen und Notizen. Am besten in „Dateien“ auf iCloud Drive ablegen, dann übersteht sie auch ein neues iPad.</p>
      <div class="reihe"><button class="knopf haupt" id="s-aus">Sicherung speichern</button><button class="knopf" id="s-ein">Sicherung einlesen</button></div></div>
    <div class="block"><h3>Nummern für Claude</h3><p class="klein">${daten.sets.length ? `${daten.sets.length} Nummern${ohne ? `, davon ${ohne} noch ohne direkten Link` : ", alle schon mit direktem Link"}. In den Chat einfügen, dann kommen deutsche Namen und direkte Links mit der nächsten Version.` : "Sobald Sets in der Kiste sind, kannst du hier alle Nummern auf einmal kopieren."}</p>
      <div class="reihe"><button class="knopf" id="s-nummern" ${daten.sets.length ? "" : "disabled"}>Nummern kopieren</button></div></div>
    <p class="klein">Version ${APP_VERSION}. Setdaten und Bilder: Rebrickable. Anleitungen: Lego. Diese App ist privat und wurde von der LEGO Gruppe weder genehmigt noch gesponsert.</p>`);
  $("s-aus").onclick = sichern;
  $("s-ein").onclick = () => $("datei").click();
  $("s-nummern").onclick = nummern;
}
async function sichern() {
  const d = new Date(), zwei = n => String(n).padStart(2, "0");
  const datei = new File([JSON.stringify({ typ: "kiste-sicherung", version: 1, erstellt: d.toISOString(), sets: daten.sets }, null, 1)],
    `kiste-sicherung-${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}.json`, { type: "application/json" });
  const touch = matchMedia("(pointer: coarse)").matches;
  let geteilt = false;
  if (touch && navigator.canShare?.({ files: [datei] })) {
    try { await navigator.share({ files: [datei] }); geteilt = true; }
    catch (e) { if (e.name === "AbortError") return melden("Sicherung abgebrochen."); }
  }
  if (!geteilt) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(datei); a.download = datei.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  daten.gesichert = Date.now(); daten.offen = 0; speichern(false); standZeigen();
  melden("Sicherung erstellt.");
}
$("datei").onchange = async e => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  let neu;
  try {
    const d = JSON.parse(await f.text());
    if (d.typ !== "kiste-sicherung" || !Array.isArray(d.sets)) throw 0;
    neu = [...new Map(d.sets.map(putzen).filter(Boolean).map(s => [s.nr, s])).values()];
  } catch { return melden("Das ist keine Sicherung aus dieser App."); }
  const einlesen = ersetzen => {
    const vorher = daten.sets;
    const inDatei = new Set(neu.map(s => s.nr));
    daten.sets = ersetzen ? neu : [...vorher.filter(s => !inDatei.has(s.nr)), ...neu];
    speichern(); bilderHolen(); blatt.close(); zeichnen();
    melden(`${neu.length} Sets eingelesen.`, "Rückgängig", () => { daten.sets = vorher; speichern(); zeichnen(); });
  };
  if (!daten.sets.length) return einlesen(true);
  blattAuf("Sicherung einlesen", `<p>In der Datei stehen ${neu.length} Sets, in der Kiste liegen gerade ${daten.sets.length}.</p>
    <p>Beim Ergänzen bleibt alles da. Kommt ein Set in beiden vor, gilt der Stand aus der Datei. Beim Ersetzen zählt nur noch die Datei.</p>
    <div class="reihe"><button class="knopf haupt" id="i-dazu">Ergänzen</button><button class="knopf weg" id="i-neu">Ersetzen</button></div>`);
  $("i-dazu").onclick = () => einlesen(false);
  $("i-neu").onclick = () => einlesen(true);
};
async function nummern() {
  const text = "KISTE-NUMMERN v1\n" + daten.sets.map(s => `${s.nr} ${s.name}`).join("\n");
  try { await navigator.clipboard.writeText(text); melden("Kopiert. Jetzt im Chat einfügen."); }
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
  if (t.closest("[data-mehr]")) return bearbeiten(nr);
  if (t.closest("[data-auswahl]")) { e.preventDefault(); const s = daten.sets.find(x => x.nr === nr); return blattAuf(name(s), hefteHtml(s)); }
  if (t.closest("[data-neu]")) return hinzufuegen();
  if (t.closest("[data-zurueck]")) { Object.assign(ansicht, { zustand: "alle", thema: "", suche: "" }); $("suche").value = ""; return zeichnen(); }
  const z = t.closest("[data-zustand]"), th = t.closest("[data-thema]");
  if (z) ansicht.zustand = z.dataset.zustand;
  else if (th) ansicht.thema = ansicht.thema === th.dataset.thema ? "" : th.dataset.thema;
  else return;
  zeichnen(); scrollTo(0, 0);
});
$("neu").onclick = hinzufuegen;
$("sichern-auf").onclick = sichernBlatt;
$("suche").oninput = e => { ansicht.suche = e.target.value.trim(); zeichnen(); };
$("suche-leer").onclick = () => { $("suche").value = ansicht.suche = ""; zeichnen(); $("suche").focus(); };
$("sort").onchange = e => { ansicht.sort = e.target.value; localStorage.setItem("kiste_sort", ansicht.sort); zeichnen(); };
document.addEventListener("error", e => { if (e.target.matches?.(".bild img")) e.target.replaceWith("Kein Bild"); else if (e.target.matches?.(".treffer img")) e.target.replaceWith(document.createElement("i")); else if (e.target.matches?.(".kopfbild img")) e.target.parentNode.remove(); }, true);

/* ---------- Neue Versionen: nie von allein neu laden ---------- */
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
    const zeigen = () => { if (reg.waiting && navigator.serviceWorker.controller) $("update").hidden = false; };
    zeigen();
    reg.addEventListener("updatefound", () => reg.installing?.addEventListener("statechange", zeigen));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
    $("update-laden").onclick = () => {
      navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
      reg.waiting?.postMessage("uebernehmen");
    };
  }).catch(() => {});
}

laden();
const gemerkt = localStorage.getItem("kiste_sort");
if (gemerkt && [...$("sort").options].some(o => o.value === gemerkt)) $("sort").value = ansicht.sort = gemerkt;
zeichnen();
fetch("links.json").then(r => r.ok ? r.json() : {}).then(d => { links = d; if (!blatt.open) zeichnen(); }).catch(() => {});
bilderHolen();
