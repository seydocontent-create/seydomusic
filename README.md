# seydo Website

- `index.html`, `style.css`, `app.js`: die Website
- `contact.js`: Kontaktfenster
- `assets/share.jpg`: Vorschaubild beim Teilen des Links
- `likes.js`: Herzen und Fan-Favoriten
- `api/`: Dienst für Herzen und Besucherzahl (Cloudflare Worker + D1-Datenbank)
- `data/songs.json`: Songs, Streams, Stand (wird automatisch geschrieben)
- `scripts/update.py`: holt Streams und neue Releases von Spotify
- `.github/workflows/site.yml`: läuft zweimal täglich, aktualisiert und veröffentlicht

## Online stellen
1. Auf GitHub ein öffentliches Repository anlegen und diesen Ordner auf den Branch `main` hochladen.
2. Settings → Pages → Source: **GitHub Actions**.
3. Actions → „Website und Streams“ → **Run workflow**. Damit prüfst du auch, ob Spotify den Abruf vom GitHub-Server zulässt.
4. Settings → Pages → Custom domain: `seydomusic.com` eintragen.
5. Bei INWX im Nameserver-Bereich die vorhandenen A-Einträge (185.181.104.242) für `seydomusic.com` und `www` ersetzen:

| Typ | Name | Wert |
|---|---|---|
| A | (leer) | 185.199.108.153 |
| A | (leer) | 185.199.109.153 |
| A | (leer) | 185.199.110.153 |
| A | (leer) | 185.199.111.153 |
| CNAME | www | seydocontent-create.github.io |

6. Sobald GitHub die Domain bestätigt: „Enforce HTTPS“ aktivieren.

## Kontaktformular
Ohne weitere Einrichtung öffnet „Nachricht senden“ das Mailprogramm des Besuchers mit fertiger Mail.
Für Direktversand bei einem Formular-Dienst (z. B. Formspree) ein Formular anlegen und dessen Adresse in `index.html` bei `data-endpoint` eintragen. Den Dienst dann in der Datenschutzerklärung nennen.

## Herzen und Besucher
Änderungen am Dienst veröffentlichen: in `api/` `npx wrangler deploy` ausführen. Die private Besucherseite liegt unter `/besucher#SCHLÜSSEL`, der Schlüssel steht nur lokal in `.private/admin-key`.

## Von Hand aktualisieren
`python3 scripts/update.py` (braucht Google Chrome)

## Telegram
Bot verbinden oder Schlüssel wechseln: `bash api/telegram.sh`. Je 10 Minuten kommen höchstens 5 Besuche und 20 Herzen einzeln, der Rest als Zusammenfassung.
