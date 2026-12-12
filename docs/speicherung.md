# Speicherung und Performance · 12. Dezember 2026

Ausgangspunkt ist `ff75061`. Die Regressionstests verwenden künstliche Daten. Die Funktionsdefinition und Zugriffsrechte wurden nach dem Einspielen in Supabase nochmals geprüft.

## Regeln für Änderungen

- `auth-lifecycle.mjs` lädt den Arbeitsbereich einmal. Jeder Bibliotheksabruf gehört zu einer bestimmten Sitzung. Beim Kontowechsel werden ältere Antworten verworfen.
- `repository-core.mjs` verwaltet die Warteschlange und den zuletzt bestätigten Stand. Bei einer einzelnen Bewertung genügen die geänderte Karte und die laufende Runde. Offene Änderungen bleiben bis zur Bestätigung enthalten. Ausgelassene Datensätze in einem Teilstand dürfen nie als Löschungen gelten. Für neue Runden, Abschlüsse und Strukturänderungen gilt der vollständige Vergleich.
- `pending-recovery.mjs` trennt lokale Entwürfe nach Konto und geöffnetem Dokument. Alte Schlüssel bleiben lesbar. Erst nach erfolgreicher Speicherung oder ausdrücklicher Auswahl des Serverstands wird die betreffende Version entfernt. Bei ausgeschöpftem Browserspeicher kann die neueste Fassung nur im geöffneten Tab verfügbar sein. Die Wiederherstellung überspringt lokale Löschungen.
- `organise_library` ändert Ablage und Reihenfolge. Ein lokaler Fachwechsel darf vor dem Speichern der Testdetails keinen neuen Bearbeitungszeitpunkt setzen. Andernfalls erzeugt ein Fehler beim zweiten Schritt einen Scheinkonflikt.
- `library-view.mjs` indiziert Listen nach Objektidentität und Länge. Beim Ersetzen oder Umgruppieren von Einträgen ein neues Array verwenden. Texte und Bewertungen können am bestehenden Objekt aktualisiert werden. Der Index in `exams.mjs` gilt nur für die jeweilige Darstellung.

## Datenbankänderung vom 12. Dezember 2026

Die in Supabase eingespielte [Migration](../supabase/migrations/20261212223954_check_library_revisions.sql) ersetzt ausschliesslich die Funktion `save_library_organisation_rows`. Sie ergänzt den Vergleich von `expected_data` mit den zuletzt gelesenen Rohdaten für bestehende Fächer, Ordner, Tests und Stapel. Bei Abweichungen scheitert der gesamte betroffene Aufruf mit `40001`. Der Client behält den Entwurf. Andere schon bestätigte Aufrufe können erfolgreich gewesen sein.

Die Funktion ist rückwärtskompatibel. Ältere Clients ohne `expected_data` prüfen nur die bisherige Ablage. Alte Tabs daher nach der Veröffentlichung neu laden. Beim Zurücksetzen des Frontends kann die neue Funktion installiert bleiben. Die SQL-Prüfdateien enthalten Testdaten und gehören ausschliesslich in eine isolierte Umgebung.

**Offen** bleiben konkurrierende Änderungen derselben laufenden Lernrunde und gleichzeitige Löschungen über mehrere Tabellen. Die neue Prüfung umfasst keine tabellenübergreifende Transaktion. In den Browsertests werden Anmeldung und Datenbankzugriffe simuliert.

## Reproduzieren

`npm test` und `npm run build` prüfen Modelle, Datenzugriff, Serverfunktionen und Build. Für `npm run test:privacy-db` und `npm run test:sharing-db` verweist `PGLITE_MODULE` auf ein separat vorhandenes PGlite. Die Browserprüfungen verwenden `PLAYWRIGHT_MODULE` mit Chromium und WebKit. Besonders relevant sind `npm run test:account-menu` für zwei Tabs und `npm run test:exams` für den unterbrochenen Fachwechsel.

`node scripts/benchmark-library.mjs` misst lokale Verarbeitung mit einer simulierten Datenbank und einem Speicher im Arbeitsspeicher. Für den Vergleich wurde dasselbe Skript im Ausgangsstand und im überarbeiteten Projekt mit Node 24 ausgeführt. Die Mediane enthalten weder Netzlaufzeiten noch die Darstellung im Browser.

| Messung | Ausgangsstand | Überarbeitet |
| --- | ---: | ---: |
| Antwort in einer Bibliothek mit 20’000 Karten | 10,923 ms | 0,031 ms |
| HTML für 200 Tests mit 1’000 Stapeln | 11,883 ms | 0,992 ms |
| Prüfung der Verschiebeziele bei 1’500 Ordnern | 417,314 ms | 0,415 ms |

Die Testübersicht lieferte denselben HTML-Prüfwert. Die Bewertungsprüfung zählte in beiden Versionen gleich viele Schreibaufrufe. Im separaten Browserdurchlauf lud der angemeldete Arbeitsbereich beim Start zwei statt sieben JavaScript-Dateien.
