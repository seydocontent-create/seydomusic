-- Ein Herz pro Geraet und Song. "device" ist eine Zufallszahl aus dem Browser, erst beim ersten Herz erzeugt.
CREATE TABLE IF NOT EXISTS likes (song TEXT NOT NULL, device TEXT NOT NULL, PRIMARY KEY (song, device)) WITHOUT ROWID;
-- Besucher pro Tag. "seen" und "salts" werden taeglich geleert, uebrig bleibt nur die Anzahl.
CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, n INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS seen (day TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (day, hash)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL);
