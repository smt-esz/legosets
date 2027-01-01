#!/usr/bin/env python3
"""Baut die Teilelisten in teile/ aus den öffentlichen Listen von Rebrickable neu.

Aufruf: python3 werkzeug/teile.py [Ordner mit schon geladenen .csv.gz]
teile/farben.json  {"farben": {Nummer: [Name, Farbwert]}, "arten": [Name]}
teile/elemente.json  {Teil: {Farbe: [Elementnummer von Lego]}}, damit liest schritte.js die Teileliste hinten in den Heften
teile/0.json bis teile/255.json, das Fach berechnet fach() hier und in teile.js gleich:
  {"p": [[Teil, Farbe, Bild]], "n": {Teil: [Name, Art, Grundform]}, "s": {Setnummer: [Stelle in p, Anzahl, Stelle, Anzahl, ...]}}
Bild ist eine Zahl (parts/elements/ZAHL.jpg), ein Pfad oder 0. Grundform fasst bedruckte und leicht geänderte Teile zusammen.
Minifiguren sind in ihre Teile zerlegt, Aufkleber und Ersatzteile fehlen.
"""
import csv, gzip, io, json, pathlib, re, sys, urllib.request
from collections import Counter, defaultdict

WURZEL = pathlib.Path(__file__).resolve().parent.parent
BASIS = "https://cdn.rebrickable.com/media/downloads/"
CDN = "https://cdn.rebrickable.com/media/parts/"
ARTEN = ["Steine", "Platten", "Fliesen", "Schrägen und Bögen", "Rund", "Fahrzeug und Räder", "Fenster, Türen, Wände", "Technic", "Gelenke und Stangen", "Figuren", "Zubehör", "Tiere und Pflanzen", "Sonstiges"]
ART = {0: [11, 5, 8, 1, 33], 1: [14, 9, 49], 2: [19, 15, 67], 3: [3, 6, 37], 4: [20, 21], 5: [29, 36, 35, 47], 6: [16, 23, 32, 34], 7: [12, 17, 25, 26, 40, 46, 51, 52, 53, 54, 55, 22, 44, 45], 8: [18, 30, 31],
       9: [13, 59, 60, 61, 62, 63, 64, 65, 70, 71, 72, 41], 10: [27, 73, 56, 7, 38, 68, 69, 39], 11: [28, 74, 75, 76]}
ART = {str(k): a for a, l in ART.items() for k in l}
FARBEN = {"Black": "Schwarz", "White": "Weiß", "Red": "Rot", "Blue": "Blau", "Yellow": "Gelb", "Green": "Grün", "Tan": "Beige", "Orange": "Orange", "Brown": "Braun", "Lime": "Hellgrün", "Pink": "Rosa", "Purple": "Lila",
          "Light Gray": "Hellgrau (alt)", "Dark Gray": "Dunkelgrau (alt)", "Light Bluish Gray": "Hellgrau", "Dark Bluish Gray": "Dunkelgrau", "Reddish Brown": "Rotbraun", "Dark Tan": "Dunkelbeige", "Dark Red": "Dunkelrot",
          "Dark Blue": "Dunkelblau", "Dark Green": "Dunkelgrün", "Dark Brown": "Dunkelbraun", "Dark Orange": "Dunkelorange", "Dark Pink": "Dunkelrosa", "Bright Pink": "Zartrosa", "Bright Green": "Leuchtgrün",
          "Bright Light Orange": "Gelborange", "Bright Light Yellow": "Zartgelb", "Bright Light Blue": "Zartblau", "Medium Blue": "Mittelblau", "Medium Azure": "Himmelblau", "Dark Azure": "Azurblau", "Medium Lavender": "Flieder",
          "Lavender": "Lavendel", "Dark Purple": "Dunkellila", "Magenta": "Magenta", "Coral": "Koralle", "Sand Green": "Sandgrün", "Sand Blue": "Sandblau", "Olive Green": "Olivgrün", "Light Aqua": "Hellaqua",
          "Dark Turquoise": "Türkis", "Medium Nougat": "Mittelnougat", "Light Nougat": "Hellnougat", "Nougat": "Nougat", "Light Flesh": "Hellnougat", "Yellowish Green": "Zartgrün", "Neon Yellow": "Neongelb", "Warm Tan": "Warmbeige",
          "Flat Silver": "Silber matt", "Pearl Gold": "Gold", "Pearl Dark Gray": "Anthrazit metallic", "Metallic Gold": "Gold glänzend", "Metallic Silver": "Silber glänzend", "Chrome Silver": "Chrom", "Chrome Gold": "Chromgold",
          "Trans-Clear": "Durchsichtig", "Trans-Black": "Durchsichtig schwarz", "Trans-Red": "Durchsichtig rot", "Trans-Green": "Durchsichtig grün", "Trans-Light Blue": "Durchsichtig hellblau", "Trans-Dark Blue": "Durchsichtig blau",
          "Trans-Yellow": "Durchsichtig gelb", "Trans-Orange": "Durchsichtig orange", "Trans-Neon Orange": "Durchsichtig neonorange", "Trans-Neon Green": "Durchsichtig neongrün", "Trans-Bright Green": "Durchsichtig hellgrün",
          "Trans-Dark Pink": "Durchsichtig rosa", "Trans-Purple": "Durchsichtig lila", "Glow In Dark White": "Nachtleuchtend weiß", "[No Color/Any Color]": "Ohne Farbe", "[Unknown]": "Unbekannt"}
NAMEN = [("Brick Round", "Runder Stein"), ("Plate Round", "Runde Platte"), ("Tile Round", "Runde Fliese"), ("Brick Curved", "Bogenstein"), ("Slope Curved", "Gebogene Schräge"), ("Slope Inverted", "Umgekehrter Dachstein"),
         ("Brick", "Stein"), ("Plate", "Platte"), ("Tile", "Fliese"), ("Slope", "Dachstein"), ("Panel", "Wandteil"), ("Technic Axle", "Technic-Achse"), ("Wheel", "Felge"), ("Tyre", "Reifen"), ("Tire", "Reifen")]


def deutsch(n):
    """Nur glatte Fälle wie „Brick 2 x 4“. Halb übersetzte Namen wären schlechter als englische."""
    for en, de in NAMEN:
        m = re.fullmatch(re.escape(en) + r" ([\d\s x/.°]+)(?: with Groove)?(?: \[[^\]]*\])?", n)
        if m:
            return f"{de} {m[1].strip()}"
    return n


def fach(nr):
    h = 0
    for c in nr:
        h = (h * 31 + ord(c)) % 65521
    return h % 256


def leser(ordner=None):
    def lade(name):
        if ordner:
            roh = (pathlib.Path(ordner) / (name + ".csv.gz")).read_bytes()
        else:
            with urllib.request.urlopen(BASIS + name + ".csv.gz", timeout=90) as r:
                roh = r.read()
        return csv.DictReader(io.StringIO(gzip.decompress(roh).decode("utf-8")))
    return lade


def einlesen(lade):
    """Liefert (Teile je Set als Counter, Bild je Teil und Farbe, Teil -> Name und Art, Teil -> Grundform)."""
    neueste = {}
    for r in lade("inventories"):
        if r["set_num"] not in neueste or int(r["version"]) < neueste[r["set_num"]][0]:
            neueste[r["set_num"]] = (int(r["version"]), r["id"])
    inv = {i: nr for nr, (_, i) in neueste.items()}
    eltern = {}
    for r in lade("part_relationships"):
        if r["rel_type"] in ("P", "M", "A"):
            eltern.setdefault(r["child_part_num"], r["parent_part_num"])

    def grund(p):
        da = set()
        while p in eltern and p not in da:
            da.add(p)
            p = eltern[p]
        return p
    teil = {r["part_num"]: (r["name"], r["part_cat_id"]) for r in lade("parts")}
    roh, bild = defaultdict(Counter), {}
    for r in lade("inventory_parts"):
        nr = inv.get(r["inventory_id"])
        if not nr or r["is_spare"][:1].lower() == "t" or teil.get(r["part_num"], ("", "58"))[1] in ("58", "57"):
            continue
        k = (r["part_num"], r["color_id"])
        roh[nr][k] += int(r["quantity"])
        if r["img_url"] and k not in bild:
            u = r["img_url"].replace(CDN, "")
            m = re.fullmatch(r"elements/(\d+)\.jpg", u)
            bild[k] = int(m[1]) if m else u
    for r in lade("inventory_minifigs"):
        nr = inv.get(r["inventory_id"])
        if nr:
            for k, n in list(roh[r["fig_num"]].items()):
                roh[nr][k] += n * int(r["quantity"])
    return roh, bild, teil, grund


def main():
    lade = leser(sys.argv[1] if len(sys.argv) > 1 else None)
    roh, bild, teil, grund = einlesen(lade)
    sets = [s[0] for s in json.loads((WURZEL / "sets.json").read_text("utf-8"))["sets"]]
    ziel = WURZEL / "teile"
    ziel.mkdir(exist_ok=True)
    faecher = [{"p": [], "n": {}, "s": {}} for _ in range(256)]
    stellen = [{} for _ in range(256)]
    for nr in sets:
        if not roh.get(nr):
            continue
        i = fach(nr)
        f, st, aus = faecher[i], stellen[i], []
        for k, n in roh[nr].items():
            if k not in st:
                st[k] = len(f["p"])
                f["p"].append([k[0], int(k[1]), bild.get(k, 0)])
                g = grund(k[0])
                f["n"].setdefault(k[0], [deutsch(teil[k[0]][0]), ART.get(teil[k[0]][1], 12)] + ([g] if g != k[0] else []))
            aus += [st[k], n]
        f["s"][nr] = aus
    for i, f in enumerate(faecher):
        (ziel / f"{i}.json").write_text(json.dumps(f, ensure_ascii=False, separators=(",", ":")), "utf-8")
    farben = {r["id"]: [FARBEN.get(r["name"], r["name"]), "#" + r["rgb"]] for r in lade("colors")}
    (ziel / "farben.json").write_text(json.dumps({"farben": farben, "arten": ARTEN}, ensure_ascii=False, separators=(",", ":")), "utf-8")
    da = {tuple(x[:2]) for f in faecher for x in f["p"]}
    elemente = defaultdict(lambda: defaultdict(list))
    for r in lade("elements"):
        if (r["part_num"], int(r["color_id"])) in da and r["element_id"].isdigit():
            elemente[r["part_num"]][r["color_id"]].append(int(r["element_id"]))
    (ziel / "elemente.json").write_text(json.dumps(elemente, separators=(",", ":")), "utf-8")
    print(sum(len(f["s"]) for f in faecher), "Sets,", sum(p.stat().st_size for p in ziel.glob("*.json")) // 1024, "KB in", len(faecher), "Fächern")


if __name__ == "__main__":
    main()
