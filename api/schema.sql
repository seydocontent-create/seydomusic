-- Ein Herz pro Geraet und Song. "device" ist eine Zufallszahl aus dem Browser, erst beim ersten Herz erzeugt.
CREATE TABLE IF NOT EXISTS likes (song TEXT NOT NULL, device TEXT NOT NULL, PRIMARY KEY (song, device)) WITHOUT ROWID;
-- Besucher pro Tag. "seen" und "salts" werden taeglich geleert, uebrig bleibt nur die Anzahl.
CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, n INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS seen (day TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (day, hash)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL);
-- Telegram: verbundener Chat und Bremse (je 10 Minuten hoechstens 5 Besuche und 20 Herzen einzeln, der Rest als Zusammenfassung)
CREATE TABLE IF NOT EXISTS notify (id INTEGER PRIMARY KEY CHECK (id = 1), chat TEXT, sent INTEGER NOT NULL DEFAULT 0, sent_hearts INTEGER NOT NULL DEFAULT 0, visits INTEGER NOT NULL DEFAULT 0, hearts INTEGER NOT NULL DEFAULT 0);
INSERT OR IGNORE INTO notify (id) VALUES (1);
-- Nachrichten aus dem Kontaktformular; id = Pruefsumme des geheimen Links, Loeschung nach 90 Tagen
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, created INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL) WITHOUT ROWID;
