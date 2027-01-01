/* Liest aus den Anleitungs-PDFs, welche Teile in welchem Schritt drankommen.
   In den PDFs steht das nirgends als Text. Hinten ist aber eine Liste: Bild, Menge, Elementnummer.
   Die Bilder neben den Schritten sind dieselben Zeichnungen, nur größer. Also Bild für Bild vergleichen.
   Zwei Sorten Seiten: Kasten mit „2x“ unter jedem Teil, oder Hände (4+) ohne Mengen. */
import * as pdfjs from "./pdfjs/pdf.js";
import { Haeppchen } from "./leser.js";

const MASS = 3, N = 28;
const KASTEN = 1.35;            // So viel größer als in der Liste sind die Bilder im Kasten
const HAND = [178, 215, 243], GRUND = [212, 237, 252], LINIE = [131, 164, 214];
const pause = () => new Promise(r => setTimeout(r));

/* Zusammenhängende Flächen in m (0/1), Ergebnis: [{x0,y0,x1,y1,n,marke}] */
function flaechen(m, w, h) {
  const l = new Int32Array(w * h), aus = [], st = [];
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || l[s]) continue;
    const f = { x0: w, y0: h, x1: 0, y1: 0, n: 0, marke: aus.length + 1 };
    st.push(s); l[s] = f.marke;
    while (st.length) {
      const i = st.pop(), x = i % w, y = (i - x) / w;
      f.n++; if (x < f.x0) f.x0 = x; if (x > f.x1) f.x1 = x; if (y < f.y0) f.y0 = y; if (y > f.y1) f.y1 = y;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const X = x + a, Y = y + b, j = Y * w + X;
        if (X >= 0 && Y >= 0 && X < w && Y < h && m[j] && !l[j]) { l[j] = f.marke; st.push(j); }
      }
    }
    aus.push(f);
  }
  return [aus, l];
}
/* Fläche ausschneiden, Löcher füllen, auf 28 x 28 verkleinern */
function merkmal(px, pw, ox, oy, l, lw, f) {
  const w = f.x1 - f.x0 + 1, h = f.y1 - f.y0 + 1, aussen = new Uint8Array(w * h), st = [];
  const innen = (x, y) => l[(y + f.y0) * lw + x + f.x0] === f.marke;
  const rand = (x, y) => { const i = y * w + x; if (!aussen[i] && !innen(x, y)) { aussen[i] = 1; st.push(i); } };
  for (let x = 0; x < w; x++) { rand(x, 0); rand(x, h - 1); }
  for (let y = 0; y < h; y++) { rand(0, y); rand(w - 1, y); }
  while (st.length) { const i = st.pop(), x = i % w, y = (i - x) / w; if (x) rand(x - 1, y); if (x < w - 1) rand(x + 1, y); if (y) rand(x, y - 1); if (y < h - 1) rand(x, y + 1); }
  const v = new Float32Array(N * N * 4);
  for (let Y = 0; Y < N; Y++) for (let X = 0; X < N; X++) {
    const xa = Math.floor(X * w / N), xb = Math.max(xa + 1, Math.ceil((X + 1) * w / N)), ya = Math.floor(Y * h / N), yb = Math.max(ya + 1, Math.ceil((Y + 1) * h / N));
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let y = ya; y < yb && y < h; y++) for (let x = xa; x < xb && x < w; x++) {
      n++;
      if (aussen[y * w + x]) { r += 255; g += 255; b += 255; continue; }
      const i = ((y + f.y0 + oy) * pw + x + f.x0 + ox) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; a += 255;
    }
    const o = (Y * N + X) * 4; v[o] = r / n; v[o + 1] = g / n; v[o + 2] = b / n; v[o + 3] = a / n;
  }
  return { v, w, h };
}
function abstand(a, b, k) {
  let farbe = 0, form = 0;
  for (let i = 0; i < a.v.length; i += 4) { farbe += Math.abs(a.v[i] - b.v[i]) + Math.abs(a.v[i + 1] - b.v[i + 1]) + Math.abs(a.v[i + 2] - b.v[i + 2]); form += Math.abs(a.v[i + 3] - b.v[i + 3]); }
  return (farbe + form) / 255 / (N * N) + .8 * (Math.abs(Math.log(a.w / b.w / k)) + Math.abs(Math.log(a.h / b.h / k)));
}
async function worte(p, v) {
  const aus = [];
  for (const t of (await p.getTextContent()).items) {
    if (!t.str?.trim()) continue;
    const m = pdfjs.Util.transform(v.transform, t.transform), hoch = Math.hypot(m[2], m[3]), breit = t.width * MASS;
    for (const w of t.str.matchAll(/\S+/g)) aus.push({ t: w[0], x: m[4] + breit * w.index / t.str.length, x1: m[4] + breit * (w.index + w[0].length) / t.str.length, y: m[5], h: hoch });
  }
  return aus;
}
async function malen(p, v) {
  const c = document.createElement("canvas");
  c.width = Math.floor(v.width); c.height = Math.floor(v.height);
  const x = c.getContext("2d", { willReadFrequently: true });
  await p.render({ canvasContext: x, canvas: c, viewport: v }).promise;
  const d = x.getImageData(0, 0, c.width, c.height);
  c.width = c.height = 0;
  return d;
}
/* Die Zeichnung, die über einer Mengenangabe steht */
function ueber(d, w) {
  const { data: px, width: W } = d, oben = Math.round(w.y - w.h * .78), x0 = Math.round(w.x), x1 = Math.round(w.x1);
  const oy = Math.max(0, oben - 75 * MASS), ox = Math.max(0, x0 - 25 * MASS), bw = Math.min(W, x0 + 110 * MASS) - ox, bh = oben - 1 - oy;
  if (bw < 10 || bh < 10 || oben >= d.height) return null;
  const h = [[], [], []];
  for (let y = oben; y < Math.min(d.height, Math.round(w.y)); y++) for (let x = Math.max(0, x0 - 10); x < Math.max(1, x0 - 3); x++) for (let c = 0; c < 3; c++) h[c].push(px[(y * W + x) * 4 + c]);
  const bg = h.map(l => l.sort((a, b) => a - b)[l.length >> 1] ?? 255), m = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = ((y + oy) * W + x + ox) * 4; m[y * bw + x] = +(Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]) > 28); }
  const [fl, l] = flaechen(m, bw, bh);
  let best = null, wert = 1e9;
  for (const f of fl) {
    if (f.n < 60 || !f.y0 || ox + f.x0 > x1 + 8 * MASS || ox + f.x1 < x0 - 2 * MASS) continue;
    const tief = bh - f.y1, q = tief + Math.abs(ox + f.x0 - x0) * .3;
    if (tief < 14 * MASS && q < wert) { wert = q; best = f; }
  }
  return best && merkmal(px, W, ox, oy, l, bw, best);
}
/* Lose Teile auf Handflächen oder im Kasten ohne Mengen: alles, was rundherum Handblau hat */
const strecke = (a, b) => { const d = b.map((x, i) => x - a[i]), q = d[0] ** 2 + d[1] ** 2 + d[2] ** 2; return (r, g, B) => { const t = Math.min(1, Math.max(0, ((r - a[0]) * d[0] + (g - a[1]) * d[1] + (B - a[2]) * d[2]) / q)); return (r - a[0] - t * d[0]) ** 2 + (g - a[1] - t * d[1]) ** 2 + (B - a[2] - t * d[2]) ** 2; }; };
const blau = [strecke(GRUND, LINIE), strecke(HAND, LINIE), strecke(GRUND, HAND)];
function lose(d) {
  const { data: px, width: W, height: H } = d, m = new Uint8Array(W * H), hand = i => Math.abs(px[i] - HAND[0]) + Math.abs(px[i + 1] - HAND[1]) + Math.abs(px[i + 2] - HAND[2]) < 14;
  let blauAnteil = 0;
  for (let i = 0; i < W * H; i++) { const a = i * 4, r = px[a], g = px[a + 1], b = px[a + 2]; if (hand(a)) { blauAnteil++; continue; } m[i] = +blau.every(s => s(r, g, b) > 260); }
  if (blauAnteil < 1500) return [];
  const [fl, l] = flaechen(m, W, H), aus = [];
  for (const f of fl) {
    if (f.n < 150 || f.x1 - f.x0 > W * .6) continue;
    let ja = 0, n = 0;
    const schau = (x, y) => { n++; if (x >= 0 && y >= 0 && x < W && y < H && hand((y * W + x) * 4)) ja++; };
    for (let x = f.x0; x <= f.x1; x += 2) { schau(x, f.y0 - 5); schau(x, f.y1 + 5); }
    for (let y = f.y0; y <= f.y1; y += 2) { schau(f.x0 - 5, y); schau(f.x1 + 5, y); }
    if (ja / n > .6) aus.push(merkmal(px, W, 0, 0, l, W, f));
  }
  return aus;
}

/* hefte: [{ id, datei }], schluessel(element) -> "Teil/Farbe" oder null */
export async function zuordnen(hefte, schluessel, weiter = () => {}, stopp = () => false) {
  const aufgaben = [], texte = [], liste = [], aus = {};
  const blick = async ({ doc }, n, t) => { const p = await doc.getPage(n), v = p.getViewport({ scale: MASS }); const r = t ? await worte(p, v) : await malen(p, v); p.cleanup(); return r; };
  try {
    for (const h of hefte) {
      const quelle = new Haeppchen(h.datei, new Uint8Array(await h.datei.slice(0, 65536).arrayBuffer()));
      const a = pdfjs.getDocument({ range: quelle, rangeChunkSize: 262144, disableAutoFetch: true, disableStream: true, wasmUrl: new URL("./pdfjs/", import.meta.url).href });
      aufgaben.push(a); h.doc = await a.promise; aus[h.id] = {};
      for (let n = 1; n <= h.doc.numPages && !stopp(); n++) texte.push({ h, n, w: await blick(h, n, true) });
    }
    const menge = w => /^\d+x$/.test(w.t), element = w => /^\d{5,7}$/.test(w.t);
    const hinten = texte.filter(s => s.w.filter(element).length >= 5 && s.w.some(menge));
    for (const s of hinten) {
      const d = await blick(s.h, s.n), el = s.w.filter(element);
      for (const w of s.w.filter(menge)) {
        const e = el.filter(e => e.y > w.y - 2).sort((a, b) => Math.abs(a.x - w.x) + Math.abs(a.y - w.y) - Math.abs(b.x - w.x) - Math.abs(b.y - w.y))[0], k = e && schluessel(e.t), m = k && ueber(d, w);
        if (m) liste.push({ k, n: parseInt(w.t), m });
      }
    }
    if (!liste.length) return null;
    const schritte = texte.filter(s => !hinten.includes(s)), groessen = new Map();
    for (const s of schritte) for (const w of s.w.filter(menge)) { const g = Math.round(w.h); groessen.set(g, (groessen.get(g) || 0) + 1); }
    // Größere „2x“ meinen ganze Baugruppen, keine Teile
    const klein = [...groessen].sort((a, b) => b[1] - a[1])[0]?.[0], offen = [];
    for (const [i, s] of schritte.entries()) {
      if (stopp()) return null;
      const m = s.w.filter(w => menge(w) && Math.abs(w.h - klein) < 2);
      const d = await blick(s.h, s.n);
      const b = m.length ? m.map(w => [ueber(d, w), parseInt(w.t)]) : lose(d).map(x => [x, 1]);
      for (const [bild, n] of b) if (bild) offen.push({ s, bild, n, k: m.length ? KASTEN : 0 });
      weiter((i + 1) / schritte.length); await pause();
    }
    // Maßstab der Hände: der, bei dem die Bilder insgesamt am besten passen
    const haende = offen.filter(o => !o.k);
    if (haende.length) {
      let bester = 1e9, kk = 1;
      for (let k = .8; k < 3.2; k *= 1.06) { const q = haende.map(o => Math.min(...liste.map(l => abstand(o.bild, l.m, k)))).sort((a, b) => a - b)[haende.length >> 1]; if (q < bester) { bester = q; kk = k; } }
      for (const o of haende) o.k = kk;
    }
    // Sichere Treffer zuerst. Ist ein Teil laut Liste schon vergeben, rückt das nächstbeste nach.
    const rest = liste.map(l => l.n);
    for (const o of offen) o.r = liste.map((l, i) => [abstand(o.bild, l.m, o.k), i]).sort((a, b) => a[0] - b[0]);
    for (const o of [...offen].sort((a, b) => a.r[0][0] - b.r[0][0])) {
      const t = o.r[0][0] < .6 && (o.r.find(([q, i]) => q < .6 && rest[i] >= o.n) || o.r[0]);
      if (t) { rest[t[1]] -= o.n; o.t = t; }
    }
    for (const o of offen) (aus[o.s.h.id][o.s.n] ||= []).push([o.t ? liste[o.t[1]].k : null, o.n]);
    return aus;
  } finally { for (const a of aufgaben) a.destroy(); for (const h of hefte) delete h.doc; }
}
