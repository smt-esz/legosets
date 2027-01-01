# Kiste: Anleitung für Claude

PWA ohne Build-Schritt: welche Lego-Sets da sind, ein Tipp auf die Kachel öffnet die Bauanleitung bei Lego.
Hauptgerät ist ein iPad im Querformat. Ausgeliefert über GitHub Pages von `main`.

## Regeln
- Das Repo ist öffentlich. Keine Namen, Notizen oder Sicherungsdateien hineinlegen. In `links.json` und `umbauten.json` stehen nur Setnummern, Namen und Adressen.
- Nie Anleitungs-PDFs ins Repo legen (Lego Fair Play). Sie werden auf dem iPad eingelesen und bleiben dort (IndexedDB `kiste-pdf`).
- App-Texte auf Deutsch, direkt, ohne Floskeln, Gedankenstriche und Ausrufezeichen.
- Daten liegen in `localStorage` unter `kiste_v1`. Schlüssel nicht umbenennen, bei Formatänderungen `putzen()` erweitern.
- Vor jedem Commit, der ausgeliefert wird, auch nur für `links.json`: `python3 werkzeug/version.py 1.2.3`. Das setzt Version und Prüfsummen in `sw.js`. Ohne passende Prüfsummen übernimmt kein Gerät das Update. Neue Dateien der App dort in die Liste eintragen.
- Die App lädt nie von allein neu, es gibt nur einen Hinweis mit Knopf.

## Export aus der App einspielen
Die App teilt als Textdatei (AirDrop, auf dem iPad gibt es kein Claude) oder kopiert einen Text: oben der Auftrag an Claude samt Anleitung fürs iPad (`nummernText` in `app.js`), nach der Zeile `KISTE-NUMMERN v1` die Sets. Darin stehen nur Sets, zu denen auf dem iPad noch kein Heft liegt, auch wenn `links.json` schon eine Adresse hat. In eine Datei außerhalb des Repos legen, dann
`python3 werkzeug/links.py block.txt`. Das holt deutsche Namen und PDF-Adressen von lego.com (muss in der Umgebung erlaubt sein).
Fehlt das Heft auf der Lego-Seite, fragt es Brickset nach der Adresse auf dem Lego-Server (so bei 40777 und 30692).
Alte Sets (so 6545 von 1996) hat oft nur `https://lego.brickinstructions.com/lego_instructions/set/NUMMER/x` als einzelne Seitenbilder unter `/instructions/06000/6545/001.jpg`. Daraus eine PDF `6545_Name.pdf` bauen und alle Bauschritte prüfen. Dem Nutzer sagen, dass es ein Scan von einer Fanseite ist. Worldbricks, Manuall und Brick Owl sperren automatische Zugriffe, dort nur den Link nennen.
Danach `python3 werkzeug/umbauten.py block.txt`: listet Umbauten von Fans auf. Der Nutzer will nur kostenlose Anleitungen: jeden Fund mit der Websuche prüfen (auch nach weiteren suchen, MyBricks kennt nicht alle) und nur mit Beleg von Hand in `umbauten.json` eintragen, mit deutschem Titel. Unklares weglassen. Bekannt kostenpflichtig: vieles von Keep On Bricking. Nie Bilder der Umbauten übernehmen, die gehören den Erbauern.
Nummern ohne Treffer dem Nutzer nennen, nichts raten.
Danach die PDFs laden und dem Nutzer im Chat schicken. Dateinamen: Setnummer, Unterstrich, Name bei Lego, also `60461_6557549.pdf`. So erkennt die App das Set auch ohne Update. Ab zwei PDFs immer als ein ZIP.

## Neue Sets in der Suche
`python3 werkzeug/setliste.py` baut `sets.json` aus den Listen von Rebrickable neu. Danach immer `python3 werkzeug/teile.py` (Teilelisten in `teile/`) und `python3 werkzeug/ideen.py` (kleine Modelle, Auswahl und deutsche Namen in `werkzeug/ideen.txt`).

## Testen
`node tests/start.js` prüft Start, Offline und Updates (eigener Server). `python3 -m http.server 8765` im Repo-Ordner, dann `node tests/smoke.js`. Optional ein Ordner für Bildschirmfotos als Argument. `node tests/teile.js` prüft Teile, Ideen und Album (eigener Server). `PDFS=Ordner node tests/schritte.js` prüft „Hier fehlt was“ mit echten Heften.

## Technisches
- „Hier fehlt was“ im Leser: `schritte.js` vergleicht auf dem iPad die Zeichnungen in den Schritten mit der Teileliste hinten im Heft. Geht ohne Zutun auch für neue Sets. Gemessen an elf Sets: bei zehn rund 82 bis 98 % der Teile erkannt, der Rest sind meist Figuren und Teile ohne Mengenangabe. 30692 und 6545 haben keine Liste, dort zeigt das Feld das ganze Set. Oberfläche dazu ist `fehltHelfer` in `teile.js`. Ändert sich die Erkennung, `SCHRITT_FASSUNG` erhöhen.
- Bereiche: Sets in `app.js`, Teile und Ideen in `teile.js`, Album in `album.js`. Sie tragen sich in `bereiche` ein, `zeichnen()` ruft den offenen auf.
- Teile sind frei, wenn ihr Set zerlegt ist. In der Kiste liegt alles gemischt, deshalb gibt es fehlende Teile nur je Teil und Farbe (`daten.weg`), nicht je Set.
- `teile/*.json` steht nicht in der Dateiliste von `sw.js`. Die App holt nur die Fächer der eigenen Sets und legt den Auszug im Zwischenspeicher `teile-kiste` ab. Ändert sich das Format, `TEILE_FASSUNG` in `teile.js` erhöhen. `fach()` muss in Python und JavaScript gleich rechnen.
- Bilder von Rebrickable kommen ohne CORS. In `caches` zählen sie mit mehreren MB je Stück aufs Kontingent, deshalb dort nur die Setbilder ablegen, nie Teilebilder.
- Fotos liegen in IndexedDB `kiste-album` und werden als eigene Datei gesichert (`typ: kiste-album`).
- Die Seite selbst rollt nicht (`html`, `body` fest), nur `#rollen` und die Filter. `html`, `body` und `theme-color` sind Kistengelb wegen des Schleiers von iPadOS 26.
- `kiste_start` in `localStorage` ist nur eine Kurzfassung für den ersten Blick beim Öffnen und darf jederzeit fehlen.
- Startbilder in `start/` macht `node werkzeug/startbilder.js`. iPadOS liest sie nur beim Hinzufügen zum Home-Bildschirm.
- lego.com und der PDF-Server erlauben weder CORS noch iframes. Die App kann PDFs also nicht selbst holen, man sichert sie in „Dateien“ und liest sie ein.
- Eingelesene PDFs findet die App über den Dateinamen: gleicher Name wie in `links.json` oder Setnummer vorn.
- `leser.js` ist der Reader, `pdfjs/` ist pdfjs-dist 6.5.438 (legacy, Apache 2.0), nur umbenannt. Das Display hält die Wake Lock API wach.
- Idee für später: Aufbewahrungsort, falls es mehr als eine Kiste wird.
