# Qualitätsbericht Lernkarten Maker

## Graphit-Überarbeitung vom 7. November 2026

Ausgangsstand `835d098`. Die Überarbeitung baut auf der bestehenden Vite-Anwendung, dem Bibliotheksmodell und den vorhandenen Oberflächeneinstellungen auf.

### Oberfläche und Designentscheidungen

| Rolle | Graphit |
| --- | --- |
| Arbeitsfläche | `#101216` |
| Seitenleiste | `#14171C` |
| Fächer, Ordner und Dialoge | `#191D24` |
| Erhöhte Flächen und Menüs | `#1E232B` |
| Ausgewählte Navigation | `#26344A` |
| Primäre Aktionen | `#7895C8` mit dunkler Beschriftung |
| Text und Sekundärtext | `#F0F2F5` und `#A9B1BD` |

- Graphit gilt bereits beim ersten Laden und ist die Voreinstellung für Browser ohne gespeicherte Darstellungswahl. Hell und System bleiben bewusst wählbar. Eine frühere ausdrückliche Auswahl hat Vorrang.
- Die einklappbare Seitenleiste gruppiert Lernraum, Fächer und weitere Bereiche. Aktive Einträge erhalten eine Stahlblaufläche und eine schmale Markierung. Die mobile Navigation hält den Hintergrund beim Öffnen inaktiv und verhindert dessen Scrollen.
- Die Bibliothek zeigt den letzten lernbaren Stapel mit Speicherort, tatsächlichem Lernstand und direktem Einstieg. Der Verlauf bleibt separat erreichbar. Fächerfarben sitzen an Symbolen, Ordner haben eine eigene Form und Lernstapel zeigen gestapelte Karten. Gespeicherte Farben, Hierarchien, Verschieben und Reihenfolgen bleiben nutzbar.
- Die Lernansicht gruppiert Titel, Kartenposition, Fortschritt und Ergebniszähler. Grün und Rot kennzeichnen Bewertungszustände. Die Ergebnisüberschrift erhält nach Abschluss den Fokus. Die vorhandenen Bewegungsabläufe und Tastenkürzel bleiben nutzbar.
- Graphite ergänzt die zehn vorhandenen Kartendesigns und ist die Karten-Voreinstellung ohne gültige gespeicherte Auswahl. Original und bestehende Designs pro Stapel bleiben verfügbar. Die Flächenfarben der bisherigen Designs sind erhalten. Elf zu kontrastarme Rot-Blau-Farbwerte wurden pro Kartenfläche angepasst.
- Anmeldung, Kontomenü, Spendenansicht, Auswahlfelder, Fehlerzustände und Dialoge verwenden die gemeinsamen Oberflächen- und Textfarben. Auf schmalen Geräten stehen die Importfelder untereinander. Die Aktionen im Import, in Einstellungen und bei der Stapelgestaltung bleiben beim Scrollen erreichbar.
- Auf kurzen Smartphone-Displays lassen kleinere Innenabstände mehr Platz für Begriffe und Beispielsätze. Längere Inhalte sind innerhalb der Karte scrollbar.

### Prüfungen

| Prüfung | Ergebnis |
| --- | --- |
| `npm test` | 11 Testsuiten bestanden |
| Kontrastprüfung der App | 172 Farbpaarungen in Graphit und Hell bestanden, mit mindestens 4,5:1 für geprüfte Texte und 3:1 für geprüfte Fokus- und Feldgrenzen |
| Kartendesigns | 22 Kartenflächen mit mindestens 4,5:1 für Haupttext, Begleittext und Rot-Blau-Markierungen geprüft |
| `npm run build` | Produktionsbuild erfolgreich |
| `node --check` | Alle versionierten JavaScript- und MJS-Dateien syntaktisch geprüft |
| `git diff --check` | Erfolgreich |

Die visuellen und funktionalen Prüfungen liefen im Browser bei 1440, 1024, 834, 390 und 320 px. Für die angemeldeten Ansichten wurde die tatsächliche Oberfläche mit isolierten lokalen Testinhalten geöffnet.

- Bibliothek und verschachtelte Ordner über die Suche geöffnet. Einen Stapel per Drag-and-drop verschoben und neu sortiert. Position und Reihenfolge blieben nach Reload erhalten.
- Die Seitenleiste am Laptop ein- und ausgeblendet. Den mobilen Drawer, seinen inaktiven Hintergrund und gesperrtes Hintergrundscrollen geprüft.
- Karten gewendet und die französischen Pluralmarker im Graphit-Design überprüft. N und M ergaben je eine Bewertung. Auf 320 × 568 px blieben die Bewertungsaktionen erreichbar und der geprüfte Beispielsatz vollständig sichtbar.
- Vollbild geöffnet und geschlossen. Einen Stapel mit eigenem Sky-Mint-Design abgeschlossen. Die Ergebnisanzeige meldete 100 Prozent für die gewusste Karte und fokussierte die Überschrift.
- Alle 22 Vorschaubilder in den Einstellungen vorgefunden. Hell und Original gewählt und nach Reload wiedergefunden. Anschliessend zu Graphit gewechselt.
- Ungültige Importzeile erkannt und Erstellung blockiert. Danach einen gültigen Eintrag mit Beispielsatz importiert. Bei 320 px blieb der Dialog ohne horizontalen Überlauf und seine Aktionsleiste sichtbar.
- Anmeldung, leere Bibliothek, Fachformular, Kontomenü und den Spendenzustand bei deaktiviertem Checkout betrachtet. In den geprüften Ansichten erschienen keine Konsolenfehler.

### Offene Prüfgrenzen

- Für Linting und statisches Typechecking gibt es im Repository keine eigenen Skripte. Ausgeführt wurden die vorhandenen Tests, der Build und die JavaScript-Syntaxprüfung.
- Google-Anmeldung wurde visuell geprüft. Ein vollständiger OAuth-Rundlauf, echte Zahlungen und produktive Schreibzugriffe waren nicht Teil des lokalen Tests. Die Anwendung besitzt einen gemeinsamen Google-Einstieg für Anmeldung und Registrierung.
- Die Bildschirmgrössen wurden im Browser emuliert. Tests auf physischer iPhone-Hardware stehen aus.

---

## Früherer Qualitätsbericht vom 5. November 2026

Die anschliessende Produktüberarbeitung vom 6. November 2026 ist in [PRODUCT-QUALITY-REVIEW.md](PRODUCT-QUALITY-REVIEW.md) dokumentiert. Dieser Bericht hält die frühere Prüfung fest.

Stand: 5. November 2026. Ausgangsstand: `a0d5459`.

## Umfang und Architektur

Geprüft wurden die Vite-Anwendung mit `index.html`, `app.js`, `app.css`, Parser, Datenmodell, Präsentations- und Kartendesignmodulen, Supabase-Client und Authentifizierung, Repository samt Migrationen sowie die bestehenden Spenden-Endpunkte. Die Anwendung bleibt bei ihrer vorhandenen Architektur: JavaScript-Module, Supabase Auth und benutzerbezogene JSON-Datensätze, Stripe Checkout und signaturgeprüfte Webhooks. Es wurden keine Bibliotheken ergänzt und keine produktiven Inhalte oder Zahlungsdaten verändert.

## Design und Benutzerführung

- Gemeinsame Tokens für Oberflächen, Texte, Linien, Eingaben, Menüs, Schatten und Rundungen; widersprüchlicher zweiter Tokenblock entfernt.
- Bibliothek mit klarerer Abstufung zwischen farbigen Fächern, Ordnern und Lernstapeln; angeglichene Menüs, Formularfelder, leere Zustände und Dialoge.
- Seitenleiste lässt sich am Desktop ausblenden. Der Zustand bleibt im Browser erhalten. Auf dem Smartphone bleibt die vorhandene Navigation als Drawer nutzbar, inklusive Fokusführung und inaktiver ausgeblendeter Navigation.
- Einheitliche Gestaltung von Anmeldung, Einstellungen, Import und Spendenbereich. Die Hinweise zu globalen Kartendesigns erklären jetzt die Ausnahmen für eigene Stapeldesigns korrekt.
- Lange Lerntitel und Aktionen umbrechen auf kleinen Displays sinnvoll. Eingaben verwenden auf Smartphones 16 px, um unbeabsichtigtes Vergrössern beim Tippen zu vermeiden. Bewertungsaktionen haben klarere mobile Beschriftungen und mindestens 44 px hohe Ziele.
- Original und alle neun weiteren Kartendesigns bleiben vorhanden. Kartenfarben und Rot-Blau-Tokens werden weiterhin vom bestehenden Kartendesignsystem geliefert. Flip- und Swipe-Zeitabläufe, Keyframes und Rotationswerte wurden nicht verändert; die Kartenhöhe ist auf den verfügbaren Bereich begrenzt.

## Lernsteuerung

N bewertet als „Nicht gewusst“, M als „Gewusst“. Beide verwenden die vorhandene Bewertungsfunktion und funktionieren unabhängig von der sichtbaren Kartenseite. Gross- und Kleinschreibung werden unterstützt. Gehaltene Tasten, IME-Eingabe, Strg/Alt/Cmd-Kombinationen, Eingabefelder, Textbereiche und zusätzliche offene Dialoge lösen keine Bewertung aus. Während eines laufenden Kartenwechsels und auf der Ergebnisansicht ist die Bewertung gesperrt.

N/M sind an den Bewertungsbuttons sichtbar und als `aria-keyshortcuts` ausgezeichnet. Auf Touchansichten werden die zusätzlichen Tastaturhinweise ausgeblendet. Leertaste und Pfeile funktionieren auch dann korrekt, wenn zuvor der Schliessen- oder ein Bewertungsbutton fokussiert war. Die native Buttonaktion wird dabei unterbunden. Escape in einem zusätzlichen Dialog beendet die laufende Lerneinheit nicht versehentlich.

## Behobene Stabilitätsfehler

1. **Vollständiges Neuschreiben bei jeder Bewertung:** Gespeichert werden jetzt nur veränderte Datensätze. Die geprüften Tests zeigen, dass eine einzelne geänderte Karte nicht erneut alle Karten überträgt.
2. **Veraltete Tabs konnten fremde Ergänzungen entfernen:** Löschungen betreffen nur zuvor von dieser Instanz geladene und tatsächlich entfernte IDs. Neue Datensätze eines anderen Tabs werden nicht bei einer Bestandsbereinigung gelöscht.
3. **Fehler bei Teilspeicherung:** Erfolgreiche Batches werden nachgehalten. Wiederholen oder ein lokaler Rollback kann bereits geschriebene Datensätze gezielt korrigieren. Es wird weiterhin keine atomare Datenbanktransaktion behauptet.
4. **Unsichtbare Speicherfehler:** Ein dauerhafter Speicherstatus zeigt Fehler an, bietet Wiederholen und versucht bei wiederhergestellter Verbindung erneut zu speichern. Bei ungespeicherten Änderungen wird vor dem Verlassen gewarnt, soweit der Browser dies unterstützt.
5. **Lokaler Stand nach fehlgeschlagener Speicherung:** Ein kontobezogener Wiederherstellungsdatensatz bleibt im Browser erhalten. Nach erneutem Laden entscheidet der Nutzer ausdrücklich zwischen Wiederherstellung und Serverstand. Wiederherstellung erhält zusätzliche Serverdatensätze; lokale Änderungen gewinnen bei gleicher ID. Lokale Löschungen werden dabei nicht automatisch wiederholt. Zurückgerollte Formular- und Organisationsänderungen aktualisieren auch den Wiederherstellungsstand.
6. **Token-Erneuerung lud die Bibliothek neu:** Wiederholte Anmeldeereignisse desselben Nutzers und Token-Erneuerungen erhalten jetzt Workspace und Eingaben. Asynchrone Arbeit wird ausserhalb des Supabase-Auth-Callbacks gestartet.
7. **Verspätete Antworten nach Kontowechsel:** Auth- und Repository-Ladevorgänge sind an Generation und Nutzer gebunden. Ein älterer Ladevorgang kann weder den neuen Workspace anzeigen noch dessen Speicherbesitzer überschreiben. Alte Speicherstatusmeldungen werden nicht auf ein neues Konto übertragen.
8. **Abmelden nach erneutem Login:** Der deaktivierte Zustand des Abmeldebuttons wird zuverlässig aufgehoben.
9. **„Zuletzt gelernt“ nach Reload:** Der Lernzeitpunkt wird am Stapel gespeichert. Die Liste wird aus gespeicherten Stapeln, Sessions und abgeschlossenen Lerneinheiten rekonstruiert. Die eigene Übersicht zeigt bis zu 30 Einträge statt nur der vier Startseiten-Einträge.
10. **Dateiimport überschreibt neuere Eingabe:** Eine verspätet gelesene Textdatei ersetzt keine inzwischen bearbeitete Eingabe und keinen geschlossenen Importdialog.

## Performance

Kartenanzahlen werden pro Bibliotheksrender einmal aus dem Kartenbestand abgeleitet. Das wiederholte Filtern und Sortieren sämtlicher Karten für jede Stapelkachel entfällt bei der Zählung.

Die Kartenverwaltung rendert zunächst 100 Karten und bietet schrittweises Nachladen. Die Suche durchsucht den gesamten Stapel inklusive Beispielsätzen, unabhängig von Grossschreibung und Akzenten. Kartenreihenfolge, Inhalte und Lernfortschritt bleiben dabei unverändert. Auch die Importvorschau zeigt zunächst 100 bearbeitbare Zeilen; sämtliche gültigen Karten bleiben für die Erstellung erhalten. Fehler werden vollständig gezählt, auch wenn nur die ersten 100 Fehler sichtbar sind.

## Erfolgreich automatisiert getestet

`npm test`, `npm run build`, `git diff --check` und `npm audit --omit=dev` wurden nach der Integration erfolgreich ausgeführt. Der Produktionsaudit meldet **0 bekannte Schwachstellen**. Das Projekt hat keine separaten Lint- oder Typecheck-Skripte; es verwendet JavaScript. Der Build und die Tests prüfen die eingebundenen Module.

Die neun Testsuiten decken ab:

- Parser, Unicode, Akzente, Trennzeichen, ungültige Zeilen, Beispielsätze und Stapel mit 50.000 Einträgen.
- Sessionnavigation, Mischen, stabile Karten-IDs, Bewertungen, Bewertungsänderungen, Fortsetzen, Zurücksetzen, Kopieren falscher Karten, Seitentausch und Organisationsmodell.
- Geschlechtererkennung, Kontraste, Originaldesign, alle weiteren Designs und gespeicherte Auswahl.
- N/M, Leertaste, Pfeile, Buttonfokus, Eingabefelder, Dialoge, Modifier, Wiederholungen und Kompositionseingaben.
- Auth-Ereignisse, doppelte Anmeldung, Token-Erneuerung, Logout, Kontowechsel, verspätete Antworten und Fehlerwiederholung.
- Begrenzte Listen, Suche, unveränderte Datensätze und exakte Kartenanzahlen.
- Repository-Batches, unveränderte Speicherungen, einzelne Änderungen, parallele Tabs, Nutzertrennung, Reihenfolge der Anfragen, partielle Fehler, Wiederholung, Cachefehler, Wiederherstellung und überholte Ladevorgänge.
- Bestehende Spendenvalidierung, Beträge, Checkout-Verarbeitung, Signaturen, doppelte Webhooks und Zahlungsstatus. Die absichtlich ungültigen Signaturen und Beträge erzeugen erwartete Warnungen im Testlauf.

## Erfolgreich im Browser geprüft

Die Browserinteraktionen nutzten das tatsächliche App-Markup, CSS und die Module mit isolierten lokalen Testdaten. Die Speicheranbindung dieser Testansicht war ein separater Adapter; die echte Repository-Logik wurde automatisiert getestet. Die Testdateien werden nicht veröffentlicht.

- Bibliothek und Fächer öffnen, einklappbare Desktop-Navigation und mobile Navigation.
- Kartenverwaltung durchsuchen; exakter Treffer auf Karte 9.999 eines Stapels mit 10.000 Karten, obwohl nur 100 Karten gerendert waren.
- Leertaste, N, schnelles doppeltes N, M, Vorderseitenbewertung, Zurücknavigation, Änderung einer Bewertung und Sessionabschluss. Bewertungszähler und Versuchszahl blieben korrekt.
- Zusätzlichen Stapeldialog während des Lernens öffnen, N/M im Namen tippen und mit Escape schliessen; Session und Bewertungen blieben erhalten.
- Ungültiger Import blockiert die Erstellung. Korrigierter Import erstellt Karten mit Umlauten, französischen Akzenten und vollständigem Beispielsatz.
- 250 Importzeilen: zunächst 100 sichtbar, weitere Zeilen nachgeladen, geänderte Eingabe blieb erhalten. 125 Fehler wurden vollständig gezählt und blockierten die Erstellung.
- Absichtlich ausgelöster Speicherfehler beim Fach-Anlegen: Eingaben blieben geöffnet, erneutes Speichern funktionierte.
- Explizite Wiederherstellung eines lokalen Standes; zusätzlicher Lernstapel erschien, Speicherstatus bestätigte den Abschluss.
- Visuelle Prüfung von Desktop-Bibliothek, Smartphone-Kartenverwaltung und Lernmodus sowie Tablet-Einstellungen mit allen 20 Kartenflächen-Vorschauen. Geprüfte Breiten: 320, 390 und 834 px sowie Desktop. In den gemessenen Ansichten kein horizontaler Dokument- oder Dialogüberlauf.
- Mobile Spendenansicht und eindeutiger Zustand bei nicht eingerichteter Zahlungsanbindung.
- Die normalen lokalen Browserläufe zeigten keine Konsolenfehler. Der gezielt ausgelöste Speicherausfall gehört zum Fehlertest.

## Supabase und Sicherheit

Die produktive Datenbank wurde ausschliesslich lesend geprüft. Für `subjects`, `folders`, `sets`, `cards`, `study_sessions` und `study_history` ist RLS aktiviert. Die Policies beschränken Lesen und Schreiben auf `(select auth.uid()) = user_id`, mit `USING` und `WITH CHECK`. Die Rolle `authenticated` besitzt nur SELECT/INSERT/UPDATE/DELETE; `anon` erhielt in den geprüften Bibliothekstabellen keine Rechte.

Der Spendenledger hat RLS und absichtlich keine Browser-Policy: Zugriff ist serverseitig vorgesehen. Der Advisor meldet dies als Information. Eine weitere Advisor-Warnung betrifft deaktivierten Schutz vor geleakten Passwörtern; die aktuelle Oberfläche verwendet Google OAuth, keine Passwörter. Eine spätere Passwortregistrierung sollte diese Einstellung berücksichtigen. [Supabase-Passwortschutz](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

Server-Secrets werden weiterhin nur in serverseitigen Umgebungsvariablen gelesen. Die Frontend-Konfiguration verwendet den öffentlichen Supabase-Schlüssel. OAuth-Parameter werden aus Analytics-URLs entfernt. Keine Schemaänderung, Migration oder Änderung produktiver Berechtigungen war für dieses Upgrade erforderlich.

## Teilweise oder nicht getestet; verbleibende Grenzen

- Vollständiger Google-OAuth-Rundlauf, zwei echte Konten mit produktiven Schreibzugriffen und reale iPhone-/Safari-Hardware wurden nicht ausgeführt. Kontowechsel und Fehlerfälle sind mit kontrollierten asynchronen Testantworten geprüft.
- Drag-and-drop, Verschieben, Sortieren und deren Datenpersistenz sind durch vorhandene Modell-/Repositorytests abgedeckt; frühere Browserprüfungen stehen in `DESIGN-VERIFICATION.md`. Dieser Durchlauf hat keine produktive Neuorganisation vorgenommen und nicht jede Drag-Geste erneut manuell wiederholt.
- Dauerhaftes Löschen produktiver Daten wurde nicht getestet. Lösch- und Resetlogik sind automatisiert abgedeckt; keine Nutzerinhalte wurden entfernt.
- Browsercache und Wiederherstellung setzen verfügbaren Speicher voraus. Blockierter oder voller Browser-Speicher kann keine lokale Sicherung garantieren. Die App ist kein vollständig offlinefähiges Produkt.
- Mehrere Tab-Änderungen an derselben Karte werden weiterhin nach dem letzten erfolgreichen Schreibvorgang gespeichert. Es gibt keine serverseitige Konfliktauflösung oder atomare Transaktion über alle Tabellen. Zusätzliche unbekannte Datensätze werden jetzt geschützt.
- Stripe meldete bei der öffentlichen Bereitschaftsabfrage `configured: false`. Echte oder gehostete Stripe-Testzahlungen wurden nicht ausgeführt. Vor Live-Spenden müssen die in `docs/stripe-donations.md` beschriebenen Vercel-/Stripe-Variablen und Webhook-Einstellungen vollständig eingerichtet und der gehostete Ablauf geprüft werden. Die kostenlose App ist davon unabhängig nutzbar.

## Veröffentlichung

Die Veröffentlichung erfolgt über den bestehenden Git-Workflow auf `origin/main` und Vercel nach erfolgreicher Prüfung. Der abschliessende Deployment-Status wird im Abschlussbericht genannt; dieser Bericht allein behauptet keine erfolgreiche Live-Zahlung.

## Ergänzung: vollständiges Mischen der Lernsession

Überholt seit 1. Januar 2027: «Karten mischen» betrifft nur noch die aktuelle und die kommenden Karten. Beantwortete Karten kommen in derselben Runde nicht nochmals.

„Karten mischen“ bezieht jetzt sämtliche Karten der aktuellen Session ein, auch die sichtbare und bereits bewertete Karten. Fisher-Yates erzeugt eine neue Reihenfolge; bei mindestens zwei Karten erscheint eine andere Karte an erster Stelle. Der gespeicherte Kartenbestand und seine Positionen bleiben unverändert. Der bisherige Rückweg bleibt erreichbar; ab dem Mischpunkt beginnt ein neuer vollständiger Durchlauf.

Bewertungen bleiben an Karten-IDs gebunden. Eine erneute Bewertung derselben Karte korrigiert den bestehenden Sessionstatus und wird nicht als zusätzlicher Versuch gezählt. Der noch ausstehende Mischdurchlauf wird mit der Session gespeichert und beim Fortsetzen wiederhergestellt. Ein vollständiger Bewertungsstand allein beendet den Mischdurchlauf nicht vorzeitig: Das Ergebnis wird erst beim tatsächlichen Abschluss geschrieben, inklusive einer Korrektur auf der letzten Karte.

Zusätzliche automatisierte Regressionstests prüfen vollständige Mischreihenfolgen, wiederholtes Mischen, Verlauf, Fortsetzung, ungültige gespeicherte IDs, einzelne/leere Stapel sowie korrekte Bewertungszähler. `npm test`, `npm run build` und `git diff --check` sind erfolgreich.

Im isolierten Browserlauf mit fünf Karten wurden Mischen nach einem Flip, erneutes Mischen, Zurück/Vorwärts, Reload/Fortsetzen und der komplette Abschluss geprüft. Bereits vorhandene Richtig-/Falsch-Bewertungen blieben zugeordnet. Die letzte falsche Bewertung wurde korrigiert; das gespeicherte Ergebnis zeigte korrekt 5 gewusste Karten, 0 falsche und genau einen Versuch pro Karte. Keine Konsolenfehler. Die Browser-Speicherung verwendete lokale Testdaten; produktive Nutzerfortschritte wurden nicht verändert. Keine Datenbankmigration erforderlich.
