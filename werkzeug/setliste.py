#!/usr/bin/env python3
"""Baut sets.json aus den öffentlichen Listen von Rebrickable neu.

Aufruf: python3 werkzeug/setliste.py
Format: {"stand", "themen": [Name], "sets": [[Nummer, Name, Jahr, Themenindex, Teile, Bild]]}
Bild ist die Zahl aus der Bildadresse, 0 heißt: kein Bild.
"""
import csv, datetime, gzip, io, json, pathlib, re, urllib.request

WURZEL = pathlib.Path(__file__).resolve().parent.parent
KURZ = {"LEGO Ideas and CUUSOO": "Ideas", "Educational and Dacta": "Education", "Super Heroes Marvel": "Marvel", "Super Heroes DC": "DC"}
BASIS = "https://cdn.rebrickable.com/media/downloads/"


def lade(name):
    with urllib.request.urlopen(BASIS + name + ".csv.gz", timeout=60) as r:
        return list(csv.DictReader(io.StringIO(gzip.decompress(r.read()).decode("utf-8"))))


themen = {t["id"]: t for t in lade("themes")}


def oberthema(i):
    while themen[i]["parent_id"]:
        i = themen[i]["parent_id"]
    return KURZ.get(themen[i]["name"], themen[i]["name"])


namen, sets = [], []
for s in lade("sets"):
    thema = oberthema(s["theme_id"])
    if thema not in namen:
        namen.append(thema)
    bild = re.search(r"/(\d+)\.jpg$", s["img_url"])
    sets.append([s["set_num"], s["name"], int(s["year"]), namen.index(thema), int(s["num_parts"] or 0), int(bild[1]) if bild else 0])

assert len(sets) > 20000, "Liste unerwartet kurz"
ziel = WURZEL / "sets.json"
ziel.write_text(json.dumps({"stand": datetime.date.today().isoformat(), "themen": namen, "sets": sets}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(len(sets), "Sets,", ziel.stat().st_size // 1024, "KB")
