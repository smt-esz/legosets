#!/usr/bin/env python3
"""Sucht zu Setnummern Umbauten von Fans und trägt sie in umbauten.json ein. Gespeichert werden nur Titel, Erbauer und Link, keine Bilder.

Aufruf: python3 werkzeug/umbauten.py 40777 60486     oder  block.txt (Export aus der App)
Quelle ist MyBricks, die Anleitungen liegen bei Rebrickable. Vorhandene Titel bleiben stehen, neue danach ins Deutsche übertragen.
"""
import json, pathlib, re, sys, time, urllib.error, urllib.parse, urllib.request
import links

ZIEL = links.WURZEL / "umbauten.json"
daten = json.loads(ZIEL.read_text("utf-8")) if ZIEL.exists() else {}
for voll in dict.fromkeys(links.nummern(sys.argv[1:])):
    nr = re.sub(r"-\d+$", "", voll)
    try:
        with urllib.request.urlopen(urllib.request.Request(f"https://mybricks.net/set/{nr}/", headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as r:
            seite = r.read().decode("utf-8", "replace")
    except (urllib.error.URLError, TimeoutError) as e:
        print(nr, "Fehler:", e)
        continue
    da = daten.get(nr, [])
    for u in dict.fromkeys(re.findall(r'https://rebrickable\.com/mocs/MOC-\d+/[^/"]+/[^/"]+/', seite)):
        if u in [x["u"] for x in da]:
            continue
        von, titel = (urllib.parse.unquote(x) for x in u.rstrip("/").split("/")[-2:])
        titel = re.sub(rf"^{nr}-|-{nr}$", "", titel).replace("-", " ").capitalize()
        da.append({"t": titel, "v": von, "u": u})
        print(nr, "neu:", titel, "von", von)
    if da:
        daten[nr] = da
    print(nr, len(da), "Umbauten")
    time.sleep(.4)
ZIEL.write_text(json.dumps(daten, ensure_ascii=False, indent=1, sort_keys=True) + "\n", "utf-8")
