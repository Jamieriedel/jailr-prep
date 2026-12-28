# WAVR – Roadmap

> **Jetzt dran: Stufe 1 – Rekordbox-Brücke** (seit 06.12.2026). Stufe 0 abgenommen am 06.12.2026.
> Wenn eine Stufe abgenommen ist, diese Zeile ändern und das Datum dazuschreiben.

## Das Zielbild in einem Satz

> **USB-Stick ans iPad, Songs vorbereiten, Set bauen, FLX4 anstecken und das Set in einer Oberfläche im CDJ-Stil direkt aus WAVR spielen. Auf jedem Gerät.**

Jede Stufe unten ist ein Stück dieses Satzes: Stufe 1 = Stick ans iPad, Stufe 2 = vorbereiten und Set bauen, Stufe 3 = zurück auf den Stick, Stufe 4 = mit dem FLX4 spielen.

### Arbeitsplan ohne Gerätetest und Entwicklerkonto (21.12.2026)

Jamies Auftrag: alles fertig machen, was ohne echtes Gerät (iPad, CDJ, FLX4) und ohne Apple-Konto geht. Abgeleitet aus dem Kurs-Check unten. Reihenfolge = Nutzen für Jamie. Jedes Paket ist ein eigener PR mit Tests, gemergt bei grüner CI.

| # | Paket | Ergebnis | Stand |
|---|---|---|---|
| P1 | **Set auf den Stick auch für den CDJ-3000X** | „Set auf den Stick“ schreibt die Playlist zusätzlich in die OneLibrary (`exportLibrary.db`). Eigener SQLite-Schreiber im Kern (Zeilen in Tabelle und alle Indizes einfügen, neue Seiten nur anhängen), gleiches Sicherheitsnetz wie bei der `export.pdb`: Sicherung, Rücklesen, Index-Prüfung, bei Fehler Original zurück. Bricht mit klarer Meldung ab, wenn die Datei etwas enthält, das der Schreiber nicht kennt (Trigger, Auto-Vacuum, WAL, Tabelle ohne rowid). Gegenprobe in den Tests: SQLites eigenes `integrity_check`. | ✅ 21.12.2026 |
| P2 | **Leistung bei 10.000+ Tracks** | Leistungsziel festlegen und messen (synthetische Collection mit 10.000 und 20.000 Tracks): XML laden, Liste zeichnen, scrollen, suchen, sortieren. Engpässe beheben, Messung als Test, damit es nicht wieder langsam wird. | ✅ gemessen 21.12.2026, siehe unten |
| P3 | **Stick-Round-Trip** (Rest von 1.3) | Test: Stick lesen → Cues schreiben → Playlist anhängen → wieder lesen. Kein Cue, kein Grid, keine Playlist geht verloren, beide Libraries bleiben gleich. | ✅ 21.12.2026 (`tests/unit/stick-roundtrip.test.mjs`) |
| P4 | **Verkaufsreife ohne Anwalt** | Seite „Über WAVR“ mit Version, Lizenzen der Fremdteile und Hinweis zu Markennamen. Kaffee-Hinweis hinter einen Schalter (`config.json`), damit er beim Verkauf mit einer Zeile weg ist. | ✅ 21.12.2026: „Rechtliches“ zeigt Datenschutz-Satz, Lizenzen (Schrift, pyrekordbox), Version; Kaffee-Hinweis aus mit `"werbung": false` in `config.json` |
| P5 | **Feinschliff** | Konsolenfehler, Fehlermeldungen in Alltagssprache, Tastatur und Screenreader in den Dialogen, Doku (README, CLAUDE.md, Roadmap) auf Stand. Testversion als `WAVR-<thema>.html` in den Projektdateien. | ✅ 21.12.2026: Rundgang-Test (alle Ansichten und Dialoge, Desktop und Handy) ohne Konsolenfehler, Doku auf Stand, Testversion `WAVR-onelibrary.html` |

**Ergebnis P2 (21.12.2026), gemessen mit `tests/e2e/perf.spec.js` (Chromium, CI-Rechner):**

| | 10.000 Tracks | 20.000 Tracks | Ziel |
|---|---|---|---|
| XML laden bis die Liste steht | 0,4 s | 0,8 s | < 3 s |
| Playlist wechseln | 40 ms | 46 ms | < 100 ms |
| Suchen (Text / `bpm:` + `key:`) | 16 / 18 ms | 15 / 11 ms | < 100 ms |
| Sortieren | 31 ms | 36 ms | < 100 ms |
| Alle markieren | 14 ms | 19 ms | < 100 ms |
| Scrollen, 30 Bilder | 22 ms pro Bild | 26 ms pro Bild | ~16 ms (60 fps) |

Die Liste ist virtuell (42 Zeilen im DOM, egal wie groß die Library). Der Test hält die Grenzen fest (mit Puffer für langsame Rechner).

**Der eigentliche Engpass sind die Analysedaten, nicht die Liste.** Jede Analyse hat ein Klangprofil pro Beat (`bf`, 352 Byte pro Beat), bei einem 6-Minuten-Track etwa 260 KB. Beim Laden holt die App alle Analysen auf einmal aus IndexedDB in den Arbeitsspeicher. Gemessen: 2.000 Analysen laden 0,7 s. Hochgerechnet auf 10.000 analysierte Tracks: etwa 3,5 s und **rund 2,6 GB Arbeitsspeicher**. Am Rechner zäh, am iPad stürzt der Tab ab (Safari erlaubt deutlich weniger). Bei Jamies 661 Tracks sind es ~175 MB, das geht noch.

**Vorschlag (braucht Jamies Okay, größerer Umbau):** Klangprofile getrennt speichern und nur bei Bedarf laden (Track-Detail, Cue-Berechnung, Export), mit kleinem Zwischenspeicher im Arbeitsspeicher. Fertige Cues pro Track und Einstellungsstand zwischenspeichern, damit Liste und Export die Klangprofile nicht für jeden Track brauchen. Dazu gehört ein Test, dass Cues danach bitgleich herauskommen (Golden Files). Passt zur Entscheidung SQLite statt IndexedDB (ADR-004), die mit der iPad-Hülle ohnehin ansteht.

**Bewusst nicht dabei** (braucht Jamie, Geld oder Hardware): iPad-App und TestFlight (Apple-Konto), Prüfung am CDJ und FLX4, Konto-Abgleich live (Supabase-Projekt), Rechtsprüfung, Bezahlweg, App-Icon-Auswahl, Website-PR #3.

### Jamies Auftrag 22.12.2026: vier Modi und Performance am iPhone

Außer der Reihe (Stufe 1 bleibt „Jetzt dran“), weil Jamie es ausdrücklich bestellt hat. Entscheidung in `ARCHITEKTUR.md` (22.12.2026).

| # | Paket | Ergebnis | Stand |
|---|---|---|---|
| M1 | **Vier Modi** | Prep (Tracks + Set-Planer), Performance, Export, Master stehen für sich, die Kopfzeile passt sich an, Export ist eine eigene Seite. | ✅ 22.12.2026 |
| M2 | **Performance am iPhone** | Bühnenansicht am Handy ohne Kopfzeile und Tabs: hochkant ein Deck groß (Deck 1/2 oder wischen), quer beide Decks nebeneinander. Schalter „Anzeige“ blendet die Touch-Bedienung aus und zeigt beide Decks groß, für das Spielen mit Controller. Modus-Menü (☰) in der Deck-Leiste. Eigenes Design. | ✅ 22.12.2026 |
| M3 | **Stick und FLX4 am iPhone** | Gleiche native Hülle wie fürs iPad (Ordnerzugriff, CoreMIDI). Hardware: USB-C-Hub, vermutlich mit eigener Stromversorgung. | wartet auf Apple-Konto |

### Jamies Auftrag 28.12.2026: 80 Songs ins Set, sortiert

| # | Paket | Ergebnis | Stand |
|---|---|---|---|
| S1 | **Alle Tracks statt Dauer** | „Set aus Playlist“ in der Trackliste, im Planer „Alle N Tracks“ oder „Nach Zeit“. | ✅ 28.12.2026 |
| S2 | **Mehrfach-Sortierung** | Ebenen Intensität, Genre, Tonart, BPM, Energie: Rangfolge, Richtung, Schrittweite, vier Vorlagen, Kennzahlen, Rückgängig. | ✅ 28.12.2026 |
| S3 | **Camelot überall** | Anzeige nur noch 1A–12B, mehr Schreibweisen erkannt. | ✅ 28.12.2026 |
| S4 | **Planer bei großen Pools** | 480 min aus 10.000 Tracks: 23,7 s → 2,7 s. Aus 661 Tracks: 14,4 s → 2,9 s. | ✅ 28.12.2026 |
| S5 | **Set als eigene XML** | Überschreibt nicht mehr automatisch die `WAVR.xml`. | ✅ 28.12.2026 |
| S8 | **Cues setzen als Hauptfunktion** | Pads ziehen, nächster Cue nach N Takten, Hier setzen, Entfernen, C/E ohne Loop. Regeln und Rezepte eingeklappt. | ✅ 28.12.2026 |
| S9 | **Erst das Set, dann die Cues** | Aktuelles Set als Liste, Track davor und danach, Übergang anhören. Einzelne Tracks vorbereiten geht wie bisher. | ✅ 28.12.2026 |
| S10 | **WAVR als Mac-App** | Layout für MacBook-Höhen, Fenster ohne Titelleiste, Mac-Tasten, „App installieren“ auf der Startseite, Anleitung für andere (`docs/INSTALLIEREN.md`). | ✅ 28.12.2026, Abnahme am echten MacBook offen |
| S11 | **Neuer Look und eine Navigation** | Schwebende Flächen, Farbstimmung aus dem Cover, Verlauf mit Cues im Set-Planer, eine Leiste mit fünf Zielen, Versionsanzeige und „Neue Version da“. | ✅ 28.12.2026, Abnahme am echten MacBook offen |
| S6 | **Nach Hinzufügedatum** (`DateAdded`) sortieren und filtern | Neue Tracks zuerst. | offen |
| S7 | **Analysedaten auslagern** (P2-Vorschlag oben) | Weniger Arbeitsspeicher bei großen Libraries. | offen, braucht Jamies Okay |

### Ideen aus dem Vergleich mit SPUN (22.12.2026)

Jamie: „übernimm alles, was Sinn ergibt“. SPUN ist eine Box mit Touchscreen hinter dem Controller, die rekordbox-Sticks ohne Laptop spielt. Eine Vorbereitung hat sie nicht.

| Idee | Stand |
|---|---|
| Passende Tonart leuchtet im Deck-Browser grün (gleicher Key, ±1, Parallele; folgt der Tonhöhe ohne Keylock) | ✅ 22.12.2026 |
| Wellenform-Farben zum Auswählen: Klassisch, RGB, Farbenblind (Okabe-Ito Blau/Gelb/Weiß), Einfarbig. Menü „Optionen“ in Performance | ✅ 22.12.2026 |
| Mehr Beat-FX (heute Echo und Hall): Filter-Sweep, Flanger, Roll, Ping-Pong | Vorschlag, eigener PR |
| Kurven für Crossfader (scharf fürs Scratchen) und Kanal-Fader | Vorschlag, klein |
| Zwei Sticks gleichzeitig | erst mit der nativen Hülle sinnvoll |
| 4 Decks, RMX-Drum-Sektion | bewusst nicht: FLX4 hat 2 Kanäle, passt nicht zum Zielbild |

### Kurs-Check 07.12.2026

| Teil des Zielbilds | Stand | Was fehlt |
|---|---|---|
| Stick ans iPad | 🟡 Stick lesen geht in Chrome am Rechner (PDB-Adapter). | Am iPad kann Safari keine Ordner öffnen. Ohne native Hülle (ADR-001) geht es dort nicht. Hülle läuft seit 08.12.2026 im iPad-Simulator (GitHub Actions, kein Mac nötig): Stick lesen, 24,6 MB/s, 10.000 Tracks ok. Am echten iPad noch nicht. |
| Songs vorbereiten | ✅ Stark: Cues mit Regeln und Rezepten, Energie, Highlight-Loops, Demo. | Feinschliff, Abnahme mit Jamies echter Library. |
| Set bauen | ✅ Set-Planer. | Studio-Look (Phase C). |
| Zurück auf den Stick | 🟡 Cues direkt in die ANLZ-Dateien (Beta, 07.12.2026), mit Vorschau, Sicherung, Rücklesen und Zurückspielen. | Prüfung am echten Player. Seit 10.12.2026: Set als Playlist in die `export.pdb` (Beta, CDJ-3000 und älter). Seit 11.12.2026 liest WAVR auch die OneLibrary und prüft, ob beide gleich sind. Fehlt: Playlist auch in die OneLibrary schreiben (CDJ-3000X), neue Tracks auf den Stick kopieren. |
| FLX4 anstecken | 🟡 Anlernen, Vorlage und LED-Rückmeldung in Chrome (Rechner, Android), noch nicht am echten Gerät geprüft. | iPad: kein Web MIDI, nur nativ (CoreMIDI). |
| Spielen im CDJ-Stil | 🟡 Performance-Modus: Engine im Audio-Thread, Keylock, Slip, Quantize, Mixer mit Auto-Gain, Kopfhörer (4 Kanäle oder Split), Beat-FX, Aufnahme → Set Master, „Was passt“. | Am echten FLX4 prüfen (Jog, Kanal 3/4), Stabilität über zwei Stunden (ADR-005). |
| Auf jedem Gerät | 🟡 Das iPad ist der Engpass. Hülle (Spike) baut und läuft im Simulator. | Hülle um die echte App, dann TestFlight (Apple-Konto) für das echte iPad. |

**Fazit:** Die Richtung stimmt, und Prep ist das stärkste Stück. Der kritische Pfad ist aber die **native iPad-Hülle**. Ohne sie gehen am iPad weder Stick noch FLX4 noch ein sauberer Kopfhörer-Ausgang. Zuletzt sind vor allem Teile entstanden, die am Rechner laufen; der größte unbekannte Block ist noch offen. **Nächster Schritt auf dem kritischen Pfad:** Hülle mit Capacitor (MIT) und iOS-Build auf GitHub Actions (macOS-Runner), damit Jamie ohne Mac-Befehle testen kann. Dafür braucht es ein Apple-Entwicklerkonto (Apple Developer Program) für TestFlight. Ein Build für den Simulator geht auch ohne Konto und beweist, dass die Hülle kompiliert.

Die Vision (`VISION.md`) ist groß, und das ist auch richtig so. Gebaut wird trotzdem in Stufen, die jeweils für sich funktionieren und Jamie als DJ sofort etwas bringen. Jede Stufe hat eine **Abnahme**. Erst wenn die erfüllt ist, geht es weiter.

## Realitätscheck

- WAVR ist schon weit (v4: Cues, Set-Planer, Set Master, Klang-Karte, PWA). Das ist das Kapital. Nichts davon wegwerfen.
- Die ganze App steckt in einer 400-KB-Datei. Für Wachstum, Tests und Arbeit mit Claude Code ist das inzwischen das größte Hindernis. Deshalb kommt **Stufe 0 vor jedem neuen Feature**.
- Am iPad stößt der Browser an harte Grenzen: kein Ordnerzugriff auf den USB-Stick, kein MIDI. Der Kern-Anwendungsfall „Stick ins iPad“ braucht also eine native Hülle (siehe `ARCHITEKTUR.md`, ADR-001).
- **WAVR Play** (Decks, Mixer, Controller) ist ein eigenes Großprojekt und tritt gegen rekordbox, Serato und djay an. Es kommt bewusst spät und startet mit einem Spike, nicht mit Code fürs Produkt.
- Das stärkste Alleinstellungsmerkmal, das schnell erreichbar ist: **den rekordbox-Stick am iPad vorbereiten, ohne Computer.** Darauf zielen die Stufen 1 bis 3.

---

## Stufe 0 – Fundament (keine neuen Features)

**Ziel:** Der Code kann wachsen, ohne dass die Stärken verloren gehen: eine Datei am Ende, strenge CSP, offline, nichts wird gesendet.

1. **Sicherheitsnetz zuerst:** End-to-End-Tests mit Playwright für die Hauptwege, gegen den *jetzigen* Code:
   - XML laden → Musikordner → Analyse → XML-Export (Vorschau, Selbstprüfung, Download)
   - USB-Export laden (Mini-Stick als Fixture)
   - Serato-ZIP, Problemliste, Set-Planer-Export, Set Master mit kurzer WAV
2. **Fixtures:** synthetische Audiodateien (Klick-Track mit bekanntem BPM und Grid), kleine rekordbox-XML, Mini-USB-Export. Dazu eine **anonymisierte** echte XML und ein echter Stick-Export von Jamie, ohne Audio. Keine echten Musikdateien ins Repo.
3. **Aufteilen in Module** (Zielstruktur in `ARCHITEKTUR.md`, ADR-002). Abschnitt für Abschnitt, jeweils mit grünen Tests. esbuild bündelt alles zu einem Skript, `build.py` bleibt die letzte Stufe (Inline, CSP-Hash).
4. **Kern ohne DOM:** Formate, Analyse, Cue-Logik und Datenmodell laufen auch in Node. Dafür Unit-Tests (`node --test` oder Vitest).
5. **Plattform-Schicht** (`platform/`) für Dateizugriff, Audio-Ausgabe und später MIDI. Heute gibt es nur eine Web-Umsetzung.
6. **CI:** GitHub Actions für Build und Tests bei jedem Push und PR.

**Stand 06.12.2026: abgenommen.** (Pull Requests #3 bis #11)

| Schritt | Stand |
|---|---|
| 0.1 E2E-Tests | ✅ 8 Testdateien, 11 Golden Files vom Stand v4.0. Seit 0.5 auch die Schreibwege mit Ordnerzugriff (Test-Attrappe). |
| 0.2 Fixtures | ✅ synthetisch (Klick-Tracks, Collection, Mini-Stick, MP3, Set-Aufnahme). ✅ Jamies Collection anonymisiert (rekordbox 7.2.20, 661 Tracks), wird genau wie in v4.0 eingelesen. **Offen:** echter Stick-Export. |
| 0.3 Module | ✅ erster Umzug (Formate, Analyse), esbuild, Worker als eigenes Bündel. Exporte byte-gleich. |
| 0.4 Kern ohne DOM | ✅ Formate, Analyse, Cue-Logik, Quantize in `src/core`, Unit-Tests in Node. **Noch nicht:** Energie, rekordbox-XML (DOMParser), Serato, Set-Planer, Set Master, Datenmodell (kommt mit ADR-003). |
| 0.5 Plattform-Schicht | ✅ `src/platform/web` für Dateien, Audio-Kontext, Teilen. **Noch nicht:** MIDI (Stufe 4), Speicher (ADR-004). |
| 0.6 CI | ✅ GitHub Actions (`.github/workflows/test.yml`): Build, Unit- und E2E-Tests bei jedem Push und PR. |
| Weiterer Umzug | ✅ Serato-Formate, ZIP und Set Master im Kern. Energie und Set-Planer bleiben bewusst in der UI, rekordbox-XML kommt mit Stufe 1 (Entscheidung in `ARCHITEKTUR.md`). |
| **Abnahme** | ✅ 06.12.2026: Jamie hat seinen normalen Ablauf mit der neuen Version gemacht, kein Unterschied. |

**Abnahme:**
- Alle E2E-Tests sind vor und nach dem Umbau grün. Die exportierte XML ist bei gleichem Input inhaltlich gleich.
- Der Build liefert weiterhin eine einzige HTML-Datei mit gültiger CSP und funktioniert offline.
- Jamie hat einmal seinen normalen Ablauf mit echter Library gemacht und keinen Unterschied gemerkt.

---

## Stufe 1 – Rekordbox-Brücke (erste Ausbaustufe laut Vision)

**Ziel:** Eine rekordbox-Library oder ein rekordbox-Stick kommt zuverlässig in WAVR rein und verlustfrei wieder raus. Auch am iPad.

1. **WAVR-Datenmodell** (ADR-003): Track, Datei, Beatgrid, Cue/Loop, Playlist/Ordner, Set, Analyse, Herkunft. Mit Schema-Version und Migrationen.
2. **Import-Adapter** auf dieses Modell:
   - rekordbox XML (gibt es schon, umziehen nach `src/core`; Prüfstein: Jamies echte Collection, die schon genau wie in v4.0 eingelesen wird)
   - `export.pdb` + ANLZ (gibt es schon, härten und alle Tabellen abdecken)
   - **Device Library Plus / OneLibrary** (neuere rekordbox-Versionen legen zusätzlich eine SQLite-Datenbank auf dem Stick ab). Geprüft am 06.12.2026: Jamies Stick hat `exportLibrary.db`, sie ist verschlüsselt. Vorschlag: nicht entschlüsseln, `export.pdb` reicht (Befund und Begründung bei ADR-003). rekordbox-Version: 7.2.20.
3. **Round-Trip-Tests:** importieren → exportieren → vergleichen. Kein Cue, kein Grid, keine Playlist darf verloren gehen.
4. **Library-Speicher** hinter einer Repository-Schnittstelle (ADR-004). Erst weiter IndexedDB, SQLite später ohne Umbau der App.
5. **iPad-Spike** (ADR-001): Capacitor-Hülle um die bestehende Web-App, nativer Ordner-Picker für den USB-Stick mit dauerhafter Berechtigung, Lesen großer Dateien und Audio-Wiedergabe. Ergebnis als Notiz in `ARCHITEKTUR.md`.

| Schritt | Stand |
|---|---|
| 1.1 Datenmodell | ✅ v1 in `src/core/model/` mit Unit-Tests (ADR-003). Die App nutzt es noch nicht, das kommt mit den Adaptern. |
| 1.2 Import-Adapter | ✅ rekordbox-XML: eigener Parser (`src/core/formats/xml.js`) und Adapter (`src/core/adapters/rekordbox-xml.js`), liest Jamies Collection genau wie v4.0. Seit 06.12.2026 liest die App ihre XML darüber (kein `DOMParser` mehr beim Import). ✅ Stick: `src/core/adapters/rekordbox-stick.js` liest `export.pdb` und ANLZ (Grid, Cues, Active Loops) ins Modell. Jamies echter Stick: 479 Tracks, 6 Playlists, 640 Einträge, Prüfung sauber. Seit 06.12.2026 lädt die App den Stick darüber, und die Zuordnung Stick ↔ Collection liegt im Kern (`link.js`). `exportExt.pdb` verschoben (siehe ADR-003). |

| 1.3 Round-Trip | ✅ für XML: echte Collection, synthetische Collection und alle XML-Exporte der App überstehen lesen → schreiben → lesen ohne Verlust (jedes Element, jedes Attribut). ✅ Stick (21.12.2026): lesen → Cues in die ANLZ-Dateien → Playlist in export.pdb und OneLibrary → lesen, nichts geht verloren, beide Libraries bleiben gleich. |
| 1.4 Library-Speicher | ✅ Repository-Schnittstelle (`src/core/library/store.js`), IndexedDB dahinter in der Plattform-Schicht, Vertragstest und E2E „überlebt Neuladen“ (ADR-004). |
| 1.5 iPad-Spike | vorbereitet in `spikes/ipad-capacitor` (Testseite mit dem echten Kern, eigenes Swift-Plugin für Ordnerzugriff, Anleitung). JavaScript-Teil am Desktop geprüft. **Wartet auf Jamie:** bauen und testen am Mac und iPad. |

**Abnahme:**
- Jamies echter Stick wird am iPad geladen. Playlists, Cues und Beatgrids stimmen mit rekordbox überein (Stichprobe von 20 Tracks). Ratings nur mit Collection-XML, weil rekordbox 7 sie nicht in die `export.pdb` schreibt (Befund bei ADR-003).
- Round-Trip mit Jamies echter XML: null Verluste.
- Der Desktop-Ablauf im Browser funktioniert unverändert.

### Nebenlinie: neue Oberfläche (Richtung „Studio“)

Auf Jamies Wunsch läuft parallel zu Stufe 1 ein Umbau des Aussehens (06.12.2026). Nur Optik und Bedienung, keine neuen Funktionen.

- **Entscheidung 06.12.2026:** Aus drei klickbaren Entwürfen (A „Studio“, B „Bühne“, C „Konsole“) hat Jamie **A „Studio“** gewählt: Graphit, fast ohne Farbe, Farbe nur für Musik (Cues, Key, Energie). Seitenleiste mit Library, Track, Set, Master, dichte Liste mit großen Touch-Zeilen, Track-Detail mit großer Wellenform und Cue-Pads, Set-Planer mit Energiekurve über der Timeline.
- **Phase A** Entwürfe ✅
- **Phase B** Tokens und Grundlayout: ✅ Screenshot-Tests als Sicherheitsnetz (nur lokal). ✅ Farben auf Graphit, Cue-Farben aus `constants.js`, Schrift- und Abstandsskala (`--fs-*`, `--s1`…`--s6`, `--touch`), Canvas-Farben aus `src/ui/theme.js`. ✅ Seitenleiste links mit Tracks, Set-Planer, Set Master (am Handy als Leiste unter der Kopfzeile), Kopfzeile dadurch frei, Tabellenzeilen 54 px, Spalte „Verlauf“ unter 1300 px ausgeblendet. ✅ Meldungen in einer festen Statuszeile unten statt schwebender Toasts: verdecken nichts, die letzte bleibt stehen, Fehler bleiben rot, „Verlauf“ zeigt die letzten 30. Damit ist Phase B fertig.
- **Phase C** Ansicht für Ansicht: Library, Track-Detail, Set-Planer, Set Master. Ein PR pro Ansicht, Screenshot-Tests und E2E grün.
  - ✅ Library: Playlist-Titel groß mit Infozeile (Tracks, Dauer, wie viele analysiert), Werkzeuge darunter in einer Zeile, Spaltenköpfe und Seitenleisten-Überschriften klein in Versalien, Key-Chips voll in der Camelot-Farbe mit dunkler Schrift.
  - ✅ Track-Detail: Titel groß, BPM, Key, Energie und Gain als große Zahlen mit kleiner Beschriftung, Cue-Pads größer und voll in der Cue-Farbe (aus = nur Rand), gewählter Pad mit hellem Ring, Wellenform 140 px hoch.
  - ✅ Set-Planer (08.12.2026): Set-Name groß mit Infozeile und Aktionen oben wie bei der Library, Einstellungen als Werkzeugzeile darunter, Trennlinie, Abschnitte „Energiekurve“ und „Reihenfolge“ in Versalien, Zeilen 54 px, volle Breite.
  - ✅ Set Master (08.12.2026): Titel in der Größe der anderen Ansichten, Abschnitte „Lücken“ und „Optionen“ als kleine Versalien mit Trennlinie, volle Breite. Damit ist Phase C fertig.
- App-Icon: Entwürfe mit Higgsfield erzeugt, Jamie wählt. Vorher kommerzielle Rechte des Abos klären (`LIZENZEN.md`).

### Vorgezogen aus Stufe 2: Cues über Anker und Abstände

Auf Jamies Wunsch vorgezogen (07.12.2026): Statt fertige Cue-Zeiten zu raten, findet die App **Anker** (Groove-Start, erster Drop, Breakdown, zweiter Drop, Outro-Start, letzter Downbeat, eigener Anker), und jeder Cue hängt per **Regel** an einem Anker oder an einem anderen Cue, mit Abstand in Beats („G = H − 32 Beats“). Wird ein Anker verschoben, ziehen die Cues mit. Ein von Hand verschobener Cue ist „fest“ und folgt keiner Regel mehr.

- ✅ Schritt 1: Kern in `src/core/cues/anchors.js` mit Unit-Tests. Ohne Regeln kommt exakt die Automatik heraus, Golden Files unverändert.
- ✅ Schritt 2: Bedienung im Anpassen-Bereich (Anker, Abstand −64 … +64 Beats, An Regel hängen, Anker schieben oder auf die Abspielposition setzen), Anker als kleine Marken unter der Wellenform. Rezepte Automatik, Lang (32 Takte), Standard (16), Kurz (8), Open Format (8 Beats), auch für alle markierten Tracks auf einmal.
- ✅ Schritt 3: Highlight-Loops auf den freien Slots **C und E** (Entscheidung Jamie 07.12.2026): als Hot-Cue-Loop im XML (Type 4 mit End, Num 2 und 4), in Serato als gespeicherte Loops. Leer, bis du sie setzt (Pad beim Abspielen antippen, Regel oder Rezept). Die Rezepte legen C auf den ersten und E auf den zweiten Drop, Länge 16 Beats, einstellbar 4 bis 32.
- ✅ Schritt 4: **Standard-Rezept** in den Einstellungen (gilt für alle Tracks ohne eigene Regeln, Cues bleiben pro Track freiwillig) und **eigene Rezepte** („Als Rezept speichern“, bis 20, löschen in den Einstellungen). Statt pro Playlist: Ein Track steckt oft in mehreren Playlists, ein Standard pro Playlist wäre dann mehrdeutig. Für eine ganze Playlist: alle markieren, Rezept wählen, Häkchen „für alle markierten“.

### Nebenlinie: Verkaufsreife (seit 07.12.2026)

Jamie will eine App, die sich verkaufen lässt, und steuert vom Handy (kein git). Entscheidung dazu in `ARCHITEKTUR.md` (geschlossene App, GPL-Projekte nur als Inspiration).

- ✅ **Demo-Library:** „Demo ausprobieren“ auf dem Startbildschirm erzeugt sechs Tracks im Gerät und analysiert sie. Für den ersten Eindruck und als Testweg für Jamie am iPad.
- ✅ **Controller anlernen (vorgezogen aus Stufe 4, Schritt 2):** Einstellungen → Controller. Web MIDI in Chrome (Rechner, Android). FLX4-Vorlage als Entwurf nach Pioneers MIDI-Liste, jeder Knopf wird beim Drücken als „geprüft“ markiert; alles andere lernt man an (auch FLX6, GRV6 und jeder andere Controller). Heute schon: Browser wählt Tracks, Laden hört vor, Play, Cue, Pads = Hot Cues A–H. Mixer, Jog und Tempo warten auf den Deck-Modus. **Offen:** Jamie prüft die Vorlage am echten FLX4, iPad (nur nativ).
- ✅ **LED-Rückmeldung (08.12.2026):** Im Deck-Modus leuchten am Controller Play (läuft), Cue (steht am Cue-Punkt), Sync, Kopfhörer-Cue und die Pads, auf denen ein Hot Cue liegt. Die App schickt dafür dieselbe Note zurück, die die Taste sendet (so steht es in Pioneers MIDI-Liste), nur bei Änderungen. Ein Mapping kann eine andere LED-Note oder keine angeben (`led`). Am echten FLX4 noch ungeprüft.
- ✅ **Deck-Modus v1 (vorgezogen aus Stufe 4):** Ansicht „Decks“ im Stil moderner Club-Player, eigenes Design. Zwei mitlaufende Waveforms in drei Bändern mit Beat-Raster und Cues, je Deck Restzeit, BPM, Tempo, Beat-Anzeige, Übersicht zum Springen, Pads A–H, CUE wie am Club-Player, Play, Sync mit Phase, Beat Jump, Auto-Loop, Tempo-Bereich; Mixer mit EQ, Filter, Kanal-Fadern, Crossfader; Browser mit Laden auf Deck 1/2. Der Controller steuert alles, auch Jog (Pitch Bend, stehend: Suchen). **Noch nicht:** Keylock (Tempo ändert die Tonhöhe), Vorhören über Kopfhörer, Hot Cues im Deck setzen, Aufnahme.
- ✅ **Performance-Modus (ADR-007):** Deck-Engine sample-genau im AudioWorklet (eigenes WSOLA-Keylock, Loops, Slip, Quantize-Sprünge, Scratch), Mixer mit Auto-Gain, Kill-EQ, Filter, Limiter, Kopfhörer-Vorhören (4 Kanäle oder Split), Beat-FX (Echo, Hall), Hot Cue auf leeres Pad oder Shift+Pad setzen, „Was passt“ im Browser, Verlauf, Mix-Aufnahme als WAV + CUE direkt in Set Master, Bildschirm bleibt an.
- Test-Version als Link (privates Artifact), damit Jamie jeden Stand ohne Befehle prüfen kann. Downloads und Service Worker gehen dort nicht, Exporte also nur in der echten App.
- ✅ Phase C fertig (08.12.2026): Set-Planer und Set Master im Studio-Look.
- Kaffee-/hinoko-Hinweis raus, sobald die App Geld kostet: `"werbung": false` in `src/config.json` (seit 21.12.2026).
- Vor dem Verkauf, nur mit Anwalt: Formate und Marken (rekordbox, Serato, Pioneer), Higgsfield-Rechte, AGB. Danach Bezahlweg (Anbieter, der die EU-Umsatzsteuer übernimmt) und Lizenzschlüssel, offline geprüft.
- WAVR Play: Deck-Modus für iPad am Controller (FLX4, FLX6, GRV6), Ideen aus OpenDeck DJ, Open DJ, Mixxx, aber eigener Code. Belegung aus Pioneers veröffentlichten MIDI-Listen plus eigenem Mitschnitt. Die RX3-Dateien, die Jamie hochgeladen hat (Mac-Starter, `midi-host`, QEMU), enthalten keine Belegung: `midi-host` reicht MIDI nur durch, die Logik steckt in Pioneers Firmware. Sie kommen nicht ins Repo.

---

## Stufe 2 – Library und Prep ausbauen

**Ziel:** WAVR wird der Ort, an dem die Sammlung gepflegt und Sets vorbereitet werden, nicht nur ein Werkzeug pro Sitzung.

- Dauerhafte Library über Sitzungen hinweg, auch mit 10.000+ Tracks flüssig (Leistungsziel festlegen und messen).
- Tags, Farben, Stimmung, Notizen, Smart Playlists, Duplikaterkennung, schnelle Suche und Filter.
- Set-Planer wird zur Set-Verwaltung: Notizen pro Übergang, Bewertung von Kombinationen, Energiekurve, Versionen eines Sets.
- Empfehlungen für passende Tracks (Key, BPM, Energie, Klang-Karte).
- Abgleich zwischen Geräten über das vorhandene Supabase-Konto (Opt-in, EU-Region). Konfliktregeln vorher festlegen. Musikdateien werden nie synchronisiert.

**Stand 08.12.2026:**
- ✅ **Library pflegen:** Farbe (die acht rekordbox-Farben, geht als `Colour` mit in die XML), Tags und Notiz pro Track im Track-Detail, auch für alle markierten Tracks auf einmal. Gespeichert in `t.manual` (`col`, `tags`, `note`), damit auch in Sicherung und Konto-Abgleich.
- ✅ **Suchsprache** im Suchfeld (`src/core/library/query.js`): Wörter, `"genaue Folge"`, `-wort`, `#tag`, `bpm:120-126`, `key:8A,9A`, `energie:3-5`, `farbe:rot`, `ist:doppelt|analysiert|offen|notiz|tags|farbe`. Unverständliches wird angezeigt statt still nichts zu finden.
- ✅ **Smart Playlists:** jede Suche lässt sich speichern („Als Smart Playlist“), sie steht in der Seitenleiste und füllt sich von selbst. Bis 30, in den Einstellungen gespeichert (also auch in der Sicherung).
- ✅ **Duplikate:** gleicher Titel und Artist (ohne „Original Mix“, „feat.“, Groß/Klein, Akzente), Remixe bleiben getrennt. Knopf „Duplikate (n)“ in der Leiste.
- ✅ **Set-Verwaltung:** Jeder Übergang im Set-Planer hat Daumen hoch/runter und eine Notiz. Beides gilt für die Kombination A→B in jedem Set: „passt gut“ hebt den Score (der Vorschlag nimmt die Kombination lieber), „passt nicht“ senkt ihn deutlich und zeigt eine Warnung. Speichern unter einem vorhandenen Namen hebt den alten Stand als Version auf (bis 5, unter „Mehr Optionen“ wieder ladbar).
- Offen: Leistungsziel für 10.000+ Tracks messen, Abgleich zwischen Geräten.

**Abnahme:** Jamie bereitet ein echtes Set komplett in WAVR vor und spielt es mit seinem bisherigen Setup.

---

## Stufe 3 – Zurück auf den Stick

**Ziel:** Vorbereitete Daten landen direkt auf einem rekordbox-kompatiblen Stick, ohne rekordbox am Computer.

- Cues, Loops, Grids und Playlists schreiben. Für ANLZ gibt es schon einen Teil (Active Loop). `export.pdb` und OneLibrary zu **schreiben** ist das riskanteste Stück des ganzen Projekts und startet als Forschungs-Spike.
- Immer: Backup des `PIONEER`-Ordners, in eine Kopie schreiben, Rücklesen und vergleichen, erst dann ersetzen.
- Test auf echter Hardware (Jamies Player) vor jeder Freigabe. Liste der getesteten Geräte und Firmware-Stände pflegen.

**Stand 07.12.2026:** Erster Teil gebaut: **Cues direkt auf den Stick** (Beta). `src/core/formats/anlz-cues.js` schreibt nur die Cue-Listen (PCOB in der DAT, PCO2 in der EXT), alles andere bleibt bitgleich. Gleiche Regeln wie der XML-Export, gemessen an den Cues, die wirklich auf dem Stick stehen. Sicherung unter `WAVR/Stick-Sicherung/<Zeit>/PIONEER/…`, Rücklesen mit Prüfung, bei Fehler kommt das Original zurück, „Sicherung zurückspielen“ im selben Dialog. Getestet mit dem Test-Stick (Unit und E2E), **nicht an echter Hardware**. Offen laut Doku: Bedeutung der Reihenfolge-Felder der Memory-Liste und des Farbcodes; ob Player mit Device Library Plus die ANLZ-Cues nehmen.

**Stand 08.12.2026 – Spike Playlists in `export.pdb`:** `src/core/formats/pdb-write.js` hängt Playlists an eine vorhandene `export.pdb` an, noch ohne Knopf in der App. Neue Zeilen kommen auf neue Seiten; an Jamies echtem Stick ändern sich nur die Kopfseite und die neuen Seiten, alle alten Seiten bleiben bitgleich. Rücklesen mit dem eigenen Leser (`checkPlaylists`): alte Tracks, Playlists und Einträge unverändert, neue Playlists in der richtigen Reihenfolge. Nebenbei gefunden und behoben: Der Leser hat auf Seiten mit mehr als 255 Zeilen die letzte Zeile verloren (an Jamies Stick 2 von 642 Playlist-Einträgen).
Offen, bevor das in die App kommt: (1) Test am echten Player: Erscheint die Playlist, spielt sie, bleibt rekordbox beim nächsten Export heil? (2) Welcher Player? Laut rbxport-Doku (09.12.2026) liest der CDJ-3000 und ältere `export.pdb`, der CDJ-3000X vermutlich nur die verschlüsselte `exportLibrary.db` (OneLibrary), die WAVR nicht anfasst. Dort sähe man die Playlist nicht. Für den CDJ-3000X müsste Jamie die Entscheidung „OneLibrary nicht entschlüsseln“ ändern. (3) ~~In die App~~ erledigt am 10.12.2026, siehe unten.

**Stand 10.12.2026 – „Set auf den Stick“ (Beta):** Im Set-Planer unter Exportieren → „Auf den Stick“. Das Set wird als neue Playlist (oberste Ebene, Name des Sets, bei Gleichstand „(2)“) an die `export.pdb` gehängt. Zuordnung Set-Track → Stick-Track im Kern (`matchSetToStick` in `src/core/adapters/link.js`): gleicher Pfad auf dem Stick, sonst gleicher Dateiname, sonst Titel und Artist, Länge ±2 s, nur eindeutige Treffer; was fehlt, zeigt die Vorschau. Gleiches Sicherheitsnetz wie bei den Cues: Datei seit der Vorschau unverändert, Sicherung unter `WAVR/Stick-Sicherung/<Zeit>/PIONEER/rekordbox/export.pdb`, Rücklesen bytegleich plus `checkPlaylists`, bei Fehler kommt das Original zurück, „Sicherung zurückspielen“ wie bei den Cues. E2E-Test mit Test-Stick. **Nicht an echter Hardware geprüft**, (1) und (2) oben bleiben offen.

**Stand 11.12.2026 – beide Libraries, Schritt 1 (nur lesen):** Jamie: Das Setup muss für alte und neue Datenbanken gehen. WAVR öffnet jetzt auch die verschlüsselte OneLibrary (`exportLibrary.db`) und meldet beim Laden eines Sticks, ob beide Libraries übereinstimmen. An Jamies Stick: beide gleich (479 Tracks, 6 Playlists, 642 Einträge). Nächster Schritt: „Set auf den Stick“ schreibt in beide. Offen: rechtliche Prüfung vor dem Verkauf (ARCHITEKTUR 11.12.2026).

**Stand 21.12.2026 – „Set auf den Stick“ schreibt in beide Libraries (Beta):** Liegt auf dem Stick auch die OneLibrary, kommt die Playlist zusätzlich dort hinein (CDJ-3000X und neuere). Eigener SQLite-Schreiber (`sqlite-write.js`), Entscheidung in `ARCHITEKTUR.md`. Sicherung beider Dateien, Rücklesen, bei Fehler beide Originale zurück. Kann WAVR die Datei nicht sicher beschreiben, sagt die Vorschau das und schreibt nur die `export.pdb`. **Nicht an echter Hardware geprüft.**

**Getestete Geräte** (bitte ergänzen, mit Firmware-Stand):

| Gerät | Firmware | Ergebnis |
|---|---|---|
| – | – | noch kein Gerät geprüft |

**Abnahme:** Ein Stick, nur am iPad vorbereitet, läuft auf echter Hardware. Backup und Wiederherstellung sind getestet.

---

## Stufe 4 – WAVR Play (Spike zuerst)

**Ziel:** Entscheiden, *wie* die Performance-Umgebung gebaut wird, bevor Produktcode entsteht.

1. **Audio-Engine-Spike** (ADR-005). Kandidaten:
   - Web Audio (läuft schon für „Übergänge anhören“), Grenzen bei Latenz, Vorhören über Kopfhörer und mehreren Ausgängen
   - nativ in Swift mit AVAudioEngine (stark am iPad, nur Apple)
   - Rust-Kern (plattformübergreifend, deutlich mehr Aufwand)

   Messen: Latenz, zwei Stunden Stabilität, Kopfhörer-Cue über Audiointerface, Keylock-Qualität. Für Keylock wird eine Time-Stretch-Bibliothek nötig, und die Lizenz entscheidet mit (siehe `LIZENZEN.md`).
2. **MIDI-Spike** mit dem DDJ-FLX4: am iPad nur nativ (CoreMIDI), im Chrome am Desktop über Web MIDI. ✅ Desktop-Teil vorgezogen (07.12.2026): Mapping als Daten, Anlernen, `src/core/control/midi.js`.
3. Danach ein MVP: zwei Decks, Waveform, Sync, Hot Cues, Loops, EQ und Filter, Crossfader, FLX4-Mapping.

**Abnahme Spike:** schriftliche Entscheidung in `ARCHITEKTUR.md` mit Messwerten.
**Abnahme MVP:** Jamie spielt 60 Minuten ohne Aussetzer mit FLX4 am iPad.

---

## Stufe 5 – Connect und Ausbau

- Weitere Controller über eine Mapping-Schicht, Audiointerfaces, Set-Aufnahme (Set Master gibt es schon).
- Pro DJ Link (nur über offene Dokumentation, siehe `LIZENZEN.md`).
- Desktop-App, Android, Windows.
- **Idee: WAVR Jam (Jamie, 07.12.2026).** Wer auflegt, startet einen Jam, andere hören live mit, wie bei Spotify Jam. Noch nicht gebaut, erst zu klären:
  - **Regel 2:** Ton verlässt das Gerät. Braucht eine eigene, ausdrückliche Ausnahme wie die Konto-API (ADR), nur auf Knopfdruck, sichtbar solange er läuft.
  - **Technik:** WebRTC direkt von Gerät zu Gerät reicht für wenige Zuhörer, braucht aber trotzdem einen kleinen Vermittlungs-Server (Signaling, oft TURN). Für viele Zuhörer braucht es einen Streaming-Server, also laufende Kosten.
  - **Recht:** Spotify darf das, weil Spotify die Musik lizenziert hat und jeder Zuhörer seine eigene Kopie abspielt. Bei WAVR würde der DJ fremde Musik senden und WAVR wäre der Verteiler. Öffentlich (offener Link, Fremde) ist das GEMA- und urheberrechtspflichtig. Vertretbar ist höchstens ein privater Kreis mit Einladung und Obergrenze, keine Aufnahme, kein öffentliches Verzeichnis. Vor dem Bau anwaltlich prüfen lassen.
  - **Kleinere Vorstufen ohne Ton:** „Was läuft gerade“ live für Freunde (nur Titel, kein Audio). Oder nach dem Set die Aufnahme aus Set Master bei einem lizenzierten Dienst wie Mixcloud hochladen.

---

## Entscheidungspunkte

| Wann | Frage | Wo festhalten |
|---|---|---|
| Ende Stufe 0 | Bleibt JS mit JSDoc, oder führen wir TypeScript ein? | ADR-002 |
| Stufe 1 | Capacitor-Hülle oder native iPad-App? | ADR-001 |
| Stufe 1/2 | IndexedDB behalten oder auf SQLite wechseln? | ADR-004 |
| Vor Stufe 4 | Welche Audio-Engine? | ADR-005 |
| Vor WAVR Jam | Darf Ton das Gerät verlassen (Ausnahme zu Regel 2), wie viele Zuhörer, welcher Server, rechtlich privat genug? | ADR, `LIZENZEN.md` |
| Vor kommerziellem Start | Lizenzen, Marken, Geschäftsmodell rechtlich prüfen lassen | `LIZENZEN.md` |
