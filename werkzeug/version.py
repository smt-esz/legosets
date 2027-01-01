#!/usr/bin/env python3
"""Setzt die Version und die Prüfsummen für den Service Worker. Als letzter Schritt vor jedem Commit, der ausgeliefert wird.

Aufruf: python3 werkzeug/version.py 1.2.0     setzt die Version in app.js und sw.js
        python3 werkzeug/version.py --pruefen  meldet, ob alles zusammenpasst
"""
import hashlib, json, pathlib, re, sys

W = pathlib.Path(__file__).resolve().parent.parent
DATEIEN = ["index.html", "style.css", "app.js", "leser.js", "teile.js", "schritte.js", "album.js", "links.json", "umbauten.json", "ideen.json", "teile/farben.json", "sets.json", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png",
           "schrift-bricolage.woff2", "schrift-plexmono-500.woff2", "schrift-plexmono-700.woff2",
           "pdfjs/pdf.js", "pdfjs/pdf.worker.js", "pdfjs/openjpeg.wasm", "pdfjs/jbig2.wasm", "pdfjs/qcms_bg.wasm"]
MUSTER = r'VERSION = "([^"]+)"'


def summen():
    return {n: hashlib.sha256((W / n).read_bytes()).hexdigest()[:16] for n in DATEIEN}


app, sw = (W / "app.js").read_text("utf-8"), (W / "sw.js").read_text("utf-8")
if sys.argv[1:] == ["--pruefen"]:
    da = json.loads(re.search(r"DATEIEN = (\{.*?\});", sw, re.S)[1])
    falsch = [n for n, s in summen().items() if da.get(n) != s]
    if re.search(MUSTER, app)[1] != re.search(MUSTER, sw)[1]:
        falsch.append("Version in app.js und sw.js")
    print("Passt nicht: " + ", ".join(falsch) if falsch else "Version und Prüfsummen passen")
    sys.exit(bool(falsch))

neu = sys.argv[1]
assert re.fullmatch(r"\d+\.\d+\.\d+", neu), "Version wie 1.2.0 angeben"
(W / "app.js").write_text(re.sub(MUSTER, f'VERSION = "{neu}"', app, count=1), "utf-8")
sw = re.sub(MUSTER, f'VERSION = "{neu}"', sw, count=1)
sw = re.sub(r"DATEIEN = \{.*?\};", lambda _: "DATEIEN = " + json.dumps(summen(), indent=2) + ";", sw, count=1, flags=re.S)
(W / "sw.js").write_text(sw, "utf-8")
print("Version", neu)
