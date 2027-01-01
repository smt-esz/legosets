"use strict";
/* Album: Fotos von eigenen Bauten. Liegt nur auf dem Gerät (IndexedDB kiste-album).
   "bilder" hält Angaben und Vorschau, "gross" das Foto selbst. Getrennt, damit die Übersicht schnell bleibt. */
let album = null, albumDb = null, fotoTitel = "", fotoAdressen = new Map();
function albumAuf() {
  return albumDb ||= new Promise((ja, nein) => {
    const a = indexedDB.open("kiste-album", 1);
    a.onupgradeneeded = () => { a.result.createObjectStore("bilder", { keyPath: "id" }); a.result.createObjectStore("gross"); };
    a.onsuccess = () => { a.result.onclose = () => { albumDb = null; }; ja(a.result); };
    a.onerror = () => { albumDb = null; nein(a.error); };
  });
}
async function albumTx(modus, tun, zweiter) {
  try {
    const d = await albumAuf();
    return await new Promise((ja, nein) => {
      const t = d.transaction(["bilder", "gross"], modus), a = tun(t.objectStore("bilder"), t.objectStore("gross"));
      t.oncomplete = () => ja(a?.result);
      t.onerror = t.onabort = () => nein(t.error || a?.error);
    });
  } catch (e) {
    if (zweiter || !["InvalidStateError", "UnknownError"].includes(e?.name)) throw e;
    albumDb = null;
    return albumTx(modus, tun, true);
  }
}
const albumLaden = async () => { album = (await albumTx("readonly", b => b.getAll())).sort((a, b) => b.datum - a.datum); };
const tagText = d => new Date(d).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
function vorschau(f) {
  if (!fotoAdressen.has(f.id)) fotoAdressen.set(f.id, URL.createObjectURL(f.klein));
  return fotoAdressen.get(f.id);
}
function albumZeichnen() {
  $("titel").textContent = "Album";
  $("t-thema").hidden = true; setze($("f-thema"), "");
  setze($("werkzeuge"), `<button class="knopf haupt" data-foto-neu="">Foto hinzufügen</button>`);
  if (!album) {
    setze($("f-zustand"), ""); setze($("extra"), "");
    albumLaden().catch(() => { album = []; melden("Das Album ließ sich nicht laden."); }).then(() => { if (ansicht.bereich === "album") zeichnen(); });
    return;
  }
  const jahre = [...new Set(album.map(f => new Date(f.datum).getFullYear()))];
  if (ansicht.jahr && !jahre.includes(ansicht.jahr)) ansicht.jahr = 0;
  setze($("f-zustand"), [[0, "Alle Fotos"], ...jahre.map(j => [j, String(j)])].map(([j, t]) => filterKnopf("jahr", j, t, album.filter(f => !j || new Date(f.datum).getFullYear() === j).length, (ansicht.jahr || 0) === j)).join(""));
  const worte = falten(ansicht.suche).split(/\s+/).filter(Boolean);
  const sicht = album.filter(f => (!ansicht.jahr || new Date(f.datum).getFullYear() === ansicht.jahr) && worte.every(w => falten(f.titel + " " + f.notiz).includes(w)));
  setze($("extra"), sicht.length ? `<div class="fotos">${sicht.map(f => `<button data-foto="${esc(f.id)}"><img src="${vorschau(f)}" alt=""><b>${esc(f.titel || "Ohne Titel")}</b><small>${tagText(f.datum)}</small></button>`).join("")}</div>`
    : album.length ? `<div class="leer"><h3>Nichts gefunden</h3><p>Mit dieser Suche ist kein Foto im Album.</p></div>`
      : `<div class="leer"><h3>Was habt ihr zuletzt gebaut?</h3><p>Mach ein Foto, bevor es wieder in der Kiste landet. Es bleibt auf diesem iPad.</p><button class="knopf haupt" data-foto-neu="">Erstes Foto hinzufügen</button></div>`);
}
/* Verkleinern spart Platz, 2000 Punkte reichen für das iPad */
async function verkleinern(datei, kante, guete) {
  const url = URL.createObjectURL(datei);
  try {
    const b = new Image();
    b.src = url;
    await b.decode();
    const m = Math.min(1, kante / Math.max(b.naturalWidth, b.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(b.naturalWidth * m)); c.height = Math.max(1, Math.round(b.naturalHeight * m));
    c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
    const aus = await new Promise(ja => c.toBlob(ja, "image/jpeg", guete));
    c.width = c.height = 0;
    if (!aus) throw new Error("kein Bild");
    return aus;
  } finally { URL.revokeObjectURL(url); }
}
function fotoWaehlen(titel) { fotoTitel = titel; $("foto").click(); }
$("foto").onchange = async e => {
  const dateien = [...e.target.files]; e.target.value = "";
  if (!dateien.length) return;
  let gut = 0, voll = false, letzte = null;
  if (!album) await albumLaden().catch(() => { album = []; });
  for (const [i, d] of dateien.entries()) {
    melden(dateien.length > 1 ? `Foto ${i + 1} von ${dateien.length} wird gespeichert …` : "Foto wird gespeichert …", "", null, 600000);
    try {
      const gross = await verkleinern(d, 2000, .86), klein = await verkleinern(gross, 640, .8);
      const f = { id: crypto.randomUUID(), titel: fotoTitel, notiz: "", datum: d.lastModified || Date.now(), klein };
      await albumTx("readwrite", (b, g) => { b.put(f); g.put(gross, f.id); });
      album.push(f); letzte = f; gut++;
    } catch (x) { console.warn(x); voll = x?.name === "QuotaExceededError"; if (voll) break; }
  }
  album.sort((a, b) => b.datum - a.datum);
  navigator.storage?.persist?.();
  if (blatt.open) blatt.close();
  ansicht.jahr = 0;
  bereichAuf("album");
  melden(voll ? "Der Speicher auf dem iPad ist voll." : gut < dateien.length ? `${gut} von ${dateien.length} Fotos gespeichert.` : gut === 1 ? "Foto ist im Album." : `${gut} Fotos sind im Album.`);
  if (gut === 1 && dateien.length === 1) fotoBlatt(letzte.id);
};
async function fotoBlatt(id) {
  const f = album.find(x => x.id === id);
  if (!f) return;
  const gross = await albumTx("readonly", (_, g) => g.get(id)).catch(() => null);
  const url = URL.createObjectURL(gross || f.klein), d = new Date(f.datum);
  blattAuf(f.titel || "Foto", `
    <div class="grossbild"><img src="${url}" alt=""></div>
    <div class="feld"><label for="a-titel">Was ist das?</label><input id="a-titel" value="${esc(f.titel)}" placeholder="z. B. Mondauto mit Greifarm" maxlength="120"></div>
    <div class="feld"><label for="a-datum">Gebaut am</label><input id="a-datum" type="date" value="${tag(d)}"></div>
    <div class="feld"><label for="a-notiz">Notiz</label><textarea id="a-notiz" maxlength="2000" placeholder="z. B. wer es gebaut hat">${esc(f.notiz)}</textarea></div>
    <div class="reihe"><button class="knopf" id="a-teilen">Foto teilen</button><button class="knopf weg rechts" id="a-weg">Foto löschen</button></div>`, "foto");
  blatt.addEventListener("close", () => URL.revokeObjectURL(url), { once: true });
  const merken = () => albumTx("readwrite", b => { b.put(f); }).catch(() => melden("Konnte nicht gespeichert werden."));
  $("a-titel").oninput = e => { f.titel = e.target.value.trim(); $("blatt-titel").textContent = f.titel || "Foto"; };
  $("a-notiz").oninput = e => { f.notiz = e.target.value.trim(); };
  $("a-datum").onchange = e => { const n = new Date(e.target.value + "T12:00:00").getTime(); if (n) { f.datum = n; album.sort((a, b) => b.datum - a.datum); merken(); } };
  for (const i of ["a-titel", "a-notiz"]) $(i).onchange = merken;
  $("a-teilen").onclick = () => ausgeben(new File([gross || f.klein], (f.titel || "Lego").replace(/[^\p{L}\p{N} -]/gu, "").trim().slice(0, 60) + ".jpg", { type: "image/jpeg" }));
  $("a-weg").onclick = () => {
    album = album.filter(x => x !== f); blatt.close();
    const uhr = setTimeout(() => { albumTx("readwrite", (b, g) => { b.delete(id); g.delete(id); }).catch(() => {}); }, 9000);
    melden("Foto gelöscht.", "Rückgängig", () => { clearTimeout(uhr); album.push(f); album.sort((a, b) => b.datum - a.datum); zeichnen(); });
  };
}

/* ---------- Album sichern ---------- */
const alsText = b => new Promise((ja, nein) => { const r = new FileReader(); r.onload = () => ja(r.result); r.onerror = () => nein(r.error); r.readAsDataURL(b); });
async function albumSichern() {
  if (!album) await albumLaden();
  if (!album.length) return melden("Im Album ist noch kein Foto.");
  melden("Album wird gepackt …", "", null, 600000);
  // In Stücken, damit nie das ganze Album als ein Text im Speicher liegt
  const stuecke = ['{"typ":"kiste-album","version":1,"fotos":['];
  for (const [i, f] of album.entries()) {
    const g = await albumTx("readonly", (_, x) => x.get(f.id));
    stuecke.push(new Blob([(i ? "," : "") + JSON.stringify({ id: f.id, titel: f.titel, notiz: f.notiz, datum: f.datum, bild: await alsText(g || f.klein) })]));
  }
  stuecke.push("]}");
  const datei = new File(stuecke, `kiste-album-${tag(new Date())}.json`, { type: "application/json" });
  // Das Teilen-Menü braucht einen frischen Tipp, das Packen kann zu lange gedauert haben
  melden(`Album ist gepackt, ${mb(datei.size)}.`, "Speichern", async () => { if (await ausgeben(datei) !== "abgebrochen") melden("Album gesichert."); }, 120000);
}
async function albumEinlesen(d) {
  if (!album) await albumLaden();
  let gut = 0;
  for (const x of Array.isArray(d.fotos) ? d.fotos : []) {
    if (typeof x?.bild !== "string" || !x.bild.startsWith("data:image/jpeg;base64,") || typeof x.id !== "string" || album.some(f => f.id === x.id)) continue;
    try {
      const roh = atob(x.bild.slice(23)), z = new Uint8Array(roh.length);
      for (let i = 0; i < roh.length; i++) z[i] = roh.charCodeAt(i);
      const gross = new Blob([z], { type: "image/jpeg" }), klein = await verkleinern(gross, 640, .8);
      const f = { id: x.id.slice(0, 60), titel: String(x.titel ?? "").slice(0, 120), notiz: String(x.notiz ?? "").slice(0, 2000), datum: +x.datum || Date.now(), klein };
      await albumTx("readwrite", (b, g) => { b.put(f); g.put(gross, f.id); });
      album.push(f); gut++;
    } catch (e) { console.warn(e); }
  }
  album.sort((a, b) => b.datum - a.datum);
  blatt.close(); bereichAuf("album");
  melden(gut ? `${gut} ${gut === 1 ? "Foto" : "Fotos"} eingelesen.` : "In der Datei war kein neues Foto.");
}
document.addEventListener("click", e => {
  const f = e.target.closest("[data-foto]"), j = e.target.closest("[data-jahr]");
  if (f) return fotoBlatt(f.dataset.foto);
  if (j) { ansicht.jahr = +j.dataset.jahr; zeichnen(); nachOben(); }
});
bereiche.album = albumZeichnen;
