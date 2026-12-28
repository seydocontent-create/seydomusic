#!/usr/bin/env python3
"""Aktualisiert data/songs.json mit den oeffentlich angezeigten Spotify-Streams.

Braucht nur Python 3 und Google Chrome, keine weiteren Pakete, keinen Login.
Neue Releases werden ueber die Kuenstlerseite automatisch gefunden.
Schlaegt ein Abruf fehl, bleibt der letzte bekannte Wert stehen.
"""
import concurrent.futures as cf
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ARTIST_ID = "6KOjZP6dOpAmHmQq5mSab6"
BASE = "https://open.spotify.com/intl-de"
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "songs.json"
COVERS = ROOT / "assets" / "covers"
ID = r"[A-Za-z0-9]{22}"


def find_chrome():
    candidates = [
        os.environ.get("CHROME_PATH"),
        shutil.which("google-chrome"),
        shutil.which("chromium"),
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    ]
    for c in candidates:
        if c and Path(c).exists():
            return c
    sys.exit("Google Chrome nicht gefunden (CHROME_PATH setzen).")


CHROME = find_chrome()


def page(kind, ident, must_contain, tries=3):
    """Rendert eine oeffentliche Spotify-Seite und gibt das HTML zurueck."""
    for _ in range(tries):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
            try:
                out = subprocess.run(
                    [CHROME, "--headless=new", "--disable-gpu", "--no-first-run",
                     f"--user-data-dir={profile}", "--window-size=1400,3000",
                     "--lang=de", "--virtual-time-budget=20000", "--dump-dom",
                     f"{BASE}/{kind}/{ident}"],
                    capture_output=True, text=True, timeout=75).stdout
            except subprocess.TimeoutExpired:
                continue
        if re.search(must_contain, out):
            return out
    return None


def meta(doc, name):
    return [html.unescape(v) for v in re.findall(
        rf'<meta (?:property|name)="{re.escape(name)}" content="([^"]*)"', doc)]


def last_id(url):
    return url.rstrip("/").split("/")[-1]


def read_track(tid):
    doc = page("track", tid, r'data-testid="playcount"')
    if not doc:
        return None
    try:
        raw = html.unescape(re.search(r'data-testid="playcount"[^>]*>([^<]*)<', doc).group(1))
        artists = [last_id(u) for u in meta(doc, "music:musician")]
        if ARTIST_ID not in artists:
            return None
        digits = re.sub(r"\D", "", raw)
        # Spotify zeigt unter 1.000 Streams nur "< 1.000" an.
        streams = None if ("<" in raw or not digits) else int(digits)
        # og:description: "seydo, sxkxra · Album · Song · 2024"
        names = re.split(r"\s+·\s+", meta(doc, "og:description")[0])[0]
        return {
            "id": tid,
            "title": meta(doc, "og:title")[0],
            "artists": [n.strip() for n in names.split(", ")],
            "released": meta(doc, "music:release_date")[0],
            "duration": int(meta(doc, "music:duration")[0]),
            "streams": streams,
            "image": meta(doc, "og:image")[0],
        }
    except (AttributeError, IndexError, ValueError):
        return None


def album_tracks(aid):
    doc = page("album", aid, r'name="music:song"')
    if not doc or ARTIST_ID not in [last_id(u) for u in meta(doc, "music:musician")]:
        return []
    return [last_id(u) for u in meta(doc, "music:song")]


def fetch_image(url, target):
    if not re.match(r"https://i\.scdn\.co/image/\w+$", url):
        return False
    try:
        with urllib.request.urlopen(url, timeout=30) as r:
            blob = r.read()
    except OSError:
        return False
    if not blob.startswith(b"\xff\xd8"):
        return False
    target.write_bytes(blob)
    return True


def main():
    old = json.loads(DATA.read_text("utf-8")) if DATA.exists() else {}
    songs = {s["id"]: s for s in old.get("songs", [])}
    known_albums = set(old.get("albums", []))
    listeners = old.get("monthlyListeners")
    COVERS.mkdir(parents=True, exist_ok=True)

    ids = set(songs) | {a for a in sys.argv[1:] if re.fullmatch(ID, a)}
    artist = page("artist", ARTIST_ID, r'property="og:title"')
    if artist:
        m = re.search(r"([\d.,]+)\s*monatliche", html.unescape(" ".join(meta(artist, "og:description"))))
        if m:
            listeners = int(re.sub(r"\D", "", m.group(1)))
        ids |= set(re.findall(rf"/track/({ID})", artist))
        for aid in set(re.findall(rf"/album/({ID})", artist)) - known_albums:
            found = album_tracks(aid)
            if found:
                known_albums.add(aid)
                ids |= set(found)

    ok = 0
    with cf.ThreadPoolExecutor(5) as pool:
        for tid, t in zip(sorted(ids), pool.map(read_track, sorted(ids))):
            if not t:
                print(f"  uebersprungen: {tid}")
                continue
            ok += 1
            prev = songs.get(tid, {})
            image = t.pop("image")
            name = f"{last_id(image)}.jpg"
            if (COVERS / name).exists() or fetch_image(image, COVERS / name):
                t["cover"] = f"assets/covers/{name}"
            else:
                t["cover"] = prev.get("cover")
            if t["streams"] is None:
                t["streams"] = prev.get("streams")
            songs[tid] = t

    if ok < max(1, len(ids) // 2):
        sys.exit(f"Nur {ok} von {len(ids)} Songs lesbar. Daten bleiben unveraendert.")

    ordered = sorted(songs.values(), key=lambda s: (s["released"], s["title"]), reverse=True)
    result = {
        # Nur ein vollstaendiger Lauf gilt als neuer Stand.
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds")
        if ok == len(ids) else old.get("updated") or datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "totalStreams": sum(s["streams"] or 0 for s in ordered),
        "monthlyListeners": listeners,
        "albums": sorted(known_albums),
        "songs": ordered,
    }
    tmp = DATA.with_suffix(".tmp")
    tmp.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", "utf-8")
    tmp.replace(DATA)
    print(f"{ok}/{len(ids)} Songs, {result['totalStreams']:,} Streams, {listeners} Hoerer")


if __name__ == "__main__":
    main()
