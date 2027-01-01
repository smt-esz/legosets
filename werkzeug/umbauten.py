#!/usr/bin/env python3
"""Listet Umbauten von Fans zu Setnummern auf, die noch nicht in umbauten.json stehen. Trägt nichts selbst ein.

Aufruf: python3 werkzeug/umbauten.py 40777 60486     oder  block.txt (Export aus der App)
Quelle ist MyBricks, die Anleitungen liegen bei Rebrickable. MyBricks nennt keinen Preis, und Rebrickable sperrt automatische Zugriffe.
Deshalb jeden Fund einzeln mit der Websuche prüfen ("MOC-123456 free building instructions") und nur eintragen, was belegt kostenlos ist.
Eintrag: {"t": deutscher Titel, "u": Link, "v": Erbauer}. Keine Bilder.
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
        print(nr, "prüfen:", titel, "von", von, u)
    print(nr, len(da), "eingetragen")
    time.sleep(.4)
