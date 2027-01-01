#!/usr/bin/env python3
"""Baut ideen.json aus ideen.txt: kleine offizielle Modelle mit Teileliste und PDF-Adresse bei Lego.

Aufruf: python3 werkzeug/ideen.py [Ordner mit schon geladenen .csv.gz]
Format: {"gruppen": [Name], "p": [[Teil, Farbe, Bild, Name, Grundform]], "m": [{nr, n, j, b, g, u: [PDF], t: [Stelle in p, Anzahl, ...]}]}
"""
import json, pathlib, re, sys, time, urllib.request
import teile

W = pathlib.Path(__file__).resolve().parent.parent
ZIEL = W / "ideen.json"


def pdfs(nr):
    """Fassung für Europa (V29), wenn es mehrere gibt."""
    req = urllib.request.Request(f"https://brickset.com/ajax/sets/instructions?set={nr}", headers={"User-Agent": "Mozilla/5.0", "X-Requested-With": "XMLHttpRequest"})
    with urllib.request.urlopen(req, timeout=30) as r:
        l = re.findall(r"href='(https?://[^']+bi\.core\.pdf/[^']+\.pdf)'>([^<]+)", r.read().decode("utf-8", "replace"))
    time.sleep(.3)
    l = [x for x in l if re.search(r"V\.?29", x[1])] or [x for x in l if not re.search(r"V\.?(39|110|140)", x[1])] or l
    return [u.replace("http:", "https:") for u, _ in l][:4]


alt = {m["nr"]: m["u"] for m in json.loads(ZIEL.read_text("utf-8"))["m"]} if ZIEL.exists() else {}
roh, bild, teil, grund = teile.einlesen(teile.leser(sys.argv[1] if len(sys.argv) > 1 else None))
sets = {s[0]: s for s in json.loads((W / "sets.json").read_text("utf-8"))["sets"]}
gruppen, p, stelle, m = [], [], {}, []
for z in (W / "werkzeug/ideen.txt").read_text("utf-8").splitlines():
    if not z or z[0] == "#":
        continue
    nr, name, gruppe = z.split("|")
    nr += "-1"
    u = alt.get(nr) or pdfs(nr)
    if not u or not roh.get(nr) or nr not in sets:
        print("Ohne Anleitung oder Teile:", nr, name)
        continue
    if gruppe not in gruppen:
        gruppen.append(gruppe)
    t = []
    for k, n in roh[nr].items():
        if k not in stelle:
            stelle[k] = len(p)
            p.append([k[0], int(k[1]), bild.get(k, 0), teile.deutsch(teil[k[0]][0]), grund(k[0])])
        t += [stelle[k], n]
    m.append({"nr": nr, "n": name, "j": sets[nr][2], "b": sets[nr][5], "g": gruppen.index(gruppe), "u": u, "t": t})
ZIEL.write_text(json.dumps({"gruppen": gruppen, "p": p, "m": m}, ensure_ascii=False, separators=(",", ":")), "utf-8")
print(len(m), "Modelle,", ZIEL.stat().st_size // 1024, "KB")
