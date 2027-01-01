#!/usr/bin/env python3
"""Holt zu Setnummern den deutschen Namen und die PDF-Adressen von lego.com und trägt sie in links.json ein.

Aufruf: python3 werkzeug/links.py block.txt      (Export aus der App, Nummern nach KISTE-NUMMERN v1)
        python3 werkzeug/links.py 10497 75192    (einzelne Nummern)
Es werden nur Adressen gespeichert, nie die PDFs selbst.
Vorhandene Einträge bleiben stehen, wenn Lego zu einer Nummer nichts mehr liefert.
"""
import html, json, pathlib, re, sys, time, urllib.error, urllib.request

WURZEL = pathlib.Path(__file__).resolve().parent.parent
ZIEL = WURZEL / "links.json"
SEITE = "https://www.lego.com/de-de/service/building-instructions/"


def nummern(args):
    if len(args) == 1 and pathlib.Path(args[0]).is_file():
        zeilen = pathlib.Path(args[0]).read_text(encoding="utf-8").split("KISTE-NUMMERN v1")[-1].splitlines()  # davor steht der Auftrag an Claude
        return [z.split()[0] for z in zeilen if re.match(r"^\d[\w]*(-\d+)?(\s|$)", z)]
    return args


def sauber(text):
    text = re.sub(r"\s*\(\d+/\d+\)$", "", html.unescape(text)).replace("LEGO®", "LEGO")
    return re.sub(r"^LEGO\s+|[®™]", "", text).strip()


def hole(nr):
    req = urllib.request.Request(SEITE + nr, headers={"User-Agent": "Mozilla/5.0", "Accept-Language": "de"})
    with urllib.request.urlopen(req, timeout=40) as r:
        seite = r.read().decode("utf-8", "replace")
    liste = re.search(r'data-test="building-instructions-list".*?</ul>', seite, re.S)
    # Manche Sets haben eine Seite mit Namen, aber keine Anleitung. Der deutsche Name ist trotzdem brauchbar.
    titel = re.search(r'"CS_BuildingInstructionData","name":("(?:[^"\\]|\\.)*")', seite)
    name = sauber(json.loads(titel[1])) if titel else ""
    pdfs = []
    if not liste:
        return {"name": name, "pdf": []} if name else None
    for karte in re.split(r'data-test="bi-card"', liste[0])[1:]:
        url = re.search(r'href="(https://[^"]+\.pdf)"', karte)
        titel = re.search(r"<h3[^>]*>(.*?)</h3>", karte, re.S)
        if not url or url[1] in [p["u"] for p in pdfs]:
            continue
        text = html.unescape(re.sub(r"<[^>]+>", "", titel[1])).strip() if titel else ""
        name = name or sauber(text)
        # Lego markiert Zusatzhefte (Übersetzung, Begleitheft) in den Seitendaten
        zusatz = re.search(r'"isAdditionalInfoBooklet":(true|false)(?:(?!isAdditionalInfoBooklet).)*?' + re.escape(url[1]), seite, re.S)
        pdfs.append({"u": html.unescape(url[1]), "z": bool(zusatz and zusatz[1] == "true")})
    return {"name": name, "pdf": pdfs} if name or pdfs else None


def brickset(nr):
    """Lego führt manche Hefte nicht auf der Seite, obwohl sie auf dem Server liegen. Brickset kennt die Adressen. V29 ist die Fassung für Europa."""
    req = urllib.request.Request(f"https://brickset.com/ajax/sets/instructions?set={nr}-1", headers={"User-Agent": "Mozilla/5.0", "X-Requested-With": "XMLHttpRequest"})
    with urllib.request.urlopen(req, timeout=40) as r:
        seite = r.read().decode("utf-8", "replace")
    funde = dict.fromkeys(re.findall(r"href='(https://www\.lego\.com/cdn/product-assets/product\.bi\.core\.pdf/\d+\.pdf)'>([^<]+)", seite))
    europa = [u for u, n in funde if "V29" in n]
    return [{"u": u, "z": False} for u in europa or [u for u, _ in funde]]


def main():
    daten = json.loads(ZIEL.read_text(encoding="utf-8")) if ZIEL.exists() else {}
    ohne = []
    for voll in dict.fromkeys(nummern(sys.argv[1:])):
        nr = re.sub(r"-\d+$", "", voll)
        try:
            treffer = hole(nr)
        except (urllib.error.URLError, TimeoutError) as e:
            print(nr, "Fehler:", e)
            ohne.append(nr)
            continue
        if treffer and not treffer["pdf"]:
            try:
                treffer["pdf"] = brickset(nr)
            except (urllib.error.URLError, TimeoutError) as e:
                print(nr, "Brickset:", e)
        if treffer and not treffer["pdf"]:
            ohne.append(nr)
            if daten.get(nr, {}).get("pdf"):
                continue
        if treffer:
            daten[nr] = treffer
            print(nr, treffer["name"], "|", len(treffer["pdf"]), "PDF")
        else:
            ohne.append(nr)
        time.sleep(1)
    ZIEL.write_text(json.dumps(dict(sorted(daten.items())), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("Ohne Anleitung:", ", ".join(ohne) or "keine")


if __name__ == "__main__":
    main()
