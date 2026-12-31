# WAVR – Architektur und Entscheidungen

Jede größere technische Entscheidung steht hier als ADR (Architecture Decision Record): Kontext, Entscheidung, Folgen. Status: **offen**, **vorläufig** oder **entschieden**. Wer etwas ändert, ergänzt das ADR mit Datum, statt es zu löschen.

---

## ADR-001 – Kein Rewrite: Web-Kern bleibt, für das iPad kommt eine native Hülle

**Status:** vorläufig (Dezember 2026). Endgültig nach dem iPad-Spike in Stufe 1.

**Kontext**
- WAVR ist eine ausgereifte Web-App: Analyse in Workern, rekordbox-XML/PDB/ANLZ, Serato, Set Master, PWA. Neu schreiben würde Monate kosten und wenig bringen.
- Die Vision verlangt iPad und USB-Stick, MIDI-Controller, niedrige Latenz und Offline-Betrieb.
- Harte Grenzen im Browser (geprüft Dezember 2026, laut caniuse und WebKit-Bugtracker):
  - Safari unter iOS/iPadOS: kein `showDirectoryPicker`, `<input webkitdirectory>` funktioniert nicht. Einen ganzen Stick oder Musikordner kann man also nicht öffnen.
  - Safari (alle Plattformen): kein Web MIDI. Auf iOS nutzen alle Browser WebKit, Chrome am iPad hilft deshalb nicht.
  - Chrome und Edge am Desktop sowie Chrome unter Android können beides.

**Entscheidung**
1. Die gesamte Fachlogik bleibt TypeScript- bzw. JavaScript-Code und wird in Stufe 0 zu einem DOM-freien Kern (`src/core`).
2. Am Desktop und unter Android läuft WAVR weiter als Web-App/PWA.
3. Für das iPad wird die Web-App in eine **Capacitor-Hülle** gepackt. Native Plugins liefern nur, was der Browser nicht kann: Ordner/Stick wählen (mit dauerhafter Berechtigung), Dateien lesen und schreiben, später MIDI und Audio.
4. Für WAVR Play kann die Audio-Engine nativ werden (ADR-005). Die App spricht sie über die Plattform-Schicht an.

**Folgen**
- Ein Codebestand für Prep und Library auf allen Geräten.
- Die Plattform-Schicht (`src/platform`) ist Pflicht. Die App ruft nie direkt `showDirectoryPicker`, Web MIDI oder `AudioContext` auf, sondern immer die Schicht.
- Zu prüfen im Spike: Speicher- und Leistungsgrenzen der WebView bei 10.000+ Tracks, Dekodieren großer Dateien, Zugriff auf externe Laufwerke über die Dateien-App, Hintergrundverhalten.
- **Spike vorbereitet (06.12.2026):** `spikes/ipad-capacitor`.
  - Testseite mit Stick-Adapter, Datenmodell und Speicher aus dem Kern.
  - Eigenes Swift-Plugin, nur Apple-APIs: `UIDocumentPicker` für Ordner und Security-Scoped Bookmarks für den dauerhaften Zugriff.
  - Gemessen werden: Stick lesen, Lesetempo über die Capacitor-Brücke (Base64), Dekodieren und Abspielen, 10.000 Tracks in IndexedDB, Zugriff nach Neustart und nach Ab- und Anstecken.
  - Am Desktop mit Plugin-Attrappe geprüft. Ergebnis vom iPad steht noch aus.
- **Erster Teil bestanden (08.12.2026), im iPad-Simulator per GitHub Actions** (Workflow „iPad-Hülle“, macOS-Runner, ohne Apple-Konto): Capacitor 9.1.1 (SwiftUI-Vorlage, Swift Package Manager, Node 24) baut mit unserem Plugin, die Brücke trägt, der Kern läuft in der WebView (WebKit). Messwerte iPad Air 11" (M2), Simulator auf dem Runner:
  - Test-Stick lesen: 3 Tracks, 2 Playlists, 6 ANLZ-Dateien, 0 Fehler, 554 ms.
  - Lesen über die Brücke (Base64, 4-MB-Stücke): 24,6 MB/s. Das liegt über der Schwelle von 20 MB/s, `convertFileSrc` ist vorerst nicht nötig.
  - WAV 10 MB: lesen 284 ms, dekodieren 724 ms.
  - 10.000 Tracks: bauen 208 ms, IndexedDB schreiben 863 ms, lesen 105 ms.
  - **Noch offen, nur am echten iPad prüfbar:** Stick über die Dateien-App wählen, Zugriff nach Neustart und nach Ab- und Anstecken, Tempo mit echtem USB-Stick, Ton. Der Simulator liest den Test-Stick aus den Dokumenten der App (Plugin-Methode `useAppFolder`, nur für den Test).
  - **Folgerung:** Die Capacitor-Hülle bleibt der Weg (Plan B nicht nötig, soweit der Simulator das zeigen kann). Nächster Schritt: Hülle um die echte App (`dist/`) mit einer Plattform-Schicht `src/platform/capacitor`, ebenfalls im Simulator getestet.
- Wenn der Spike scheitert (Leistung oder Dateizugriff), ist der Plan B eine native SwiftUI-App, die den Kern über eine JS-Engine oder per Neuimplementierung in Swift nutzt. Das wird dann neu entschieden.

---

## ADR-002 – Modulstruktur und Build (Stufe 0)

**Status:** vorläufig, Build-Teil umgesetzt (06.12.2026)

**Entscheidung**
- Quellcode in ES-Modulen. **esbuild** bündelt sie zu genau einem Skript, `build.py` bleibt die letzte Stufe: Inline einsetzen, Schrift einbetten, CSP-Hash. Ergebnis wie heute: eine HTML-Datei.
- Workers werden ebenfalls gebündelt und weiter als Blob gestartet (`worker-src blob: 'self'` ist schon in der CSP).
- Sprache: JavaScript mit JSDoc-Typen und `// @ts-check`. Ob später echtes TypeScript kommt, wird am Ende von Stufe 0 entschieden. esbuild kann beides.
- Keine Laufzeit-Abhängigkeiten ohne Eintrag in `LIZENZEN.md`. Werkzeuge für Entwicklung und Tests (esbuild, Playwright, Vitest) landen nicht in der App.

**Zielstruktur**

```
src/
  core/                 # kein DOM, läuft in Browser, Worker, Node und Capacitor
    model/              # Track, Cue, Beatgrid, Playlist, Set, Analysis + Schema-Version
    formats/
      rekordbox-xml/    # lesen + schreiben
      rekordbox-pdb/    # export.pdb lesen (später schreiben)
      rekordbox-anlz/   # ANLZ lesen + Active-Loop-Flag schreiben
      onelibrary/       # Device Library Plus (Stufe 1)
      serato/           # Crates, database V2, Markers2 (ID3 GEOB)
      id3/ wav/ cue-sheet/ m3u8/ zip/
    analysis/           # bekommt Float32Array, kennt kein AudioContext
    cues/ structure/ energy/ quantize/
    setplan/            # Score, Energiekurve, Übergänge
    master/             # Set Master: Lautheit, True Peak, Echo-Fill, Limiter
    library/            # Repository-Schnittstelle (ADR-004)
  platform/
    index.js            # Schnittstelle: files, audio, share (midi, storage folgen)
    web/                # heutige Umsetzung (File System Access, Web Audio, Web Share)
    capacitor/          # ab Stufe 1
  ui/                   # Rendern, Modals, Events, Player, Set-Planer-Ansicht
  workers/              # analysis.worker.js, master.worker.js
  app.html              # Vorlage mit <!--CSP--> und Skript-Platzhalter
tests/
  unit/                 # core, in Node
  e2e/                  # Playwright gegen dist/
  fixtures/             # synthetisches Audio, XML, Mini-USB-Export (kein echtes Audio)
```

**Reihenfolge beim Umzug:** von unten nach oben. Erst reine Funktionen (utils, keys, Formate), dann Analyse, dann State und Storage, zuletzt UI. Nach jedem Schritt laufen alle Tests.

**Stand 06.12.2026 (Stufe 0.3, erster Umzug):**
- `src/src.html` ist aufgeteilt in `src/app.html` (HTML/CSS mit Platzhalter `__APP_JS__`), `src/core/**` und `src/ui/app.js`. Bündeln: `src/bundle.mjs` (esbuild, IIFE), `build.py` bleibt die letzte Stufe.
- Umgezogen nach `src/core` (Code unverändert, nur `export` davor): `util`, `constants`, `keys`, `formats/rekordbox-pdb` (export.pdb + ANLZ lesen), `formats/aiff`, `formats/id3` (APIC), `analysis/dsp`, `analysis/grid`, `analysis/kick`, `analysis/analyze`.
- Einzige Änderung an der Logik: `analyzePcm(t, buf, {maxMin})` bekommt die Einstellung als Parameter statt aus dem globalen `S`.
- **Worker neu gelöst:** Früher hat der Worker das Seitenskript bis zur Marke `/* ANALYSIS-END */` aus `document.scripts` kopiert. Das geht mit einem Bündler nicht mehr (Kommentare fallen weg, Reihenfolge ändert sich). Jetzt ist `src/workers/analysis.worker.js` ein eigenes Bündel, das als Text in die App kommt und wie bisher als Blob startet. Der Worker enthält nur noch die Analyse (13 KB statt der halben App).
- esbuild bündelt mit `minifyWhitespace`, aber **ohne** Umbenennen (`minifyIdentifiers: false`), weil Set Master Funktionen per `toString()` in seinen Worker legt. `target: esnext`, damit nichts umgeschrieben wird. Ergebnis: 418 KB statt 425 KB.
- Beleg: alle E2E-Tests und Golden Files sind vor und nach dem Umzug byte-gleich grün; zusätzlich prüft der Test, dass die Analyse wirklich in Web Workern läuft.
- **Noch in `src/ui/app.js`:** State und Speicher, rekordbox-XML lesen/schreiben (hängt an `DOMParser`), Cue-Logik und Struktur (hängen an `S` und `t.manual`), Energie, Serato-Formate, Set-Planer, Set Master (`SMCORE`), Teilen, Konto, Ansichten, Events. Nächste Schritte in dieser Reihenfolge: Cue-Logik/Struktur/Energie/Quantize → Serato/ZIP/WAV/CUE-Formate → Set-Planer-Score und `SMCORE` → rekordbox-XML (braucht einen eigenen kleinen XML-Leser oder bleibt beim DOMParser, Entscheidung in Stufe 1 mit ADR-003) → State/Storage → Plattform-Schicht → UI.

**Stand 06.12.2026 (Stufe 0.4, Kern ohne DOM):**
- Umgezogen nach `src/core/cues/` (Code unverändert, nur `export` und Imports): `cues.js` (Struktur, Phrasen, A/B/D/F/G/H, Emergency Loop), `quantize.js` (Grid-Prüfung und Korrektur für den Export), `plan.js` (Cue-Zeiten, Slot-Belegung, `validate`, `needsConfirm`).
- Die Einstellungen `S` liegen jetzt in `src/core/settings.js` als Live-Bindung (`export let S`, `setSettings()`). Die App lädt und speichert sie weiter in `localStorage`, der Kern liest nur. Das ist ein Zwischenschritt: sauberer wäre, die Werte als Parameter zu übergeben. Das kommt, wenn das Datenmodell steht (ADR-003), sonst müsste jede Funktion der Cue-Logik umgeschrieben werden.
- Unit-Tests in Node (`tests/unit/`, `node --test`, keine neue Abhängigkeit): Formate, Analyse, Quantize, Cues. Die Cue-Zeiten in Node sind dieselben wie im Browser-Export (Golden File). Ein Test sorgt dafür, dass `src/core` ohne Browser-Objekte auskommt.
- **Noch nicht im Kern:** Energie-Bewertung (hängt an der Track-Liste im State), rekordbox-XML lesen/schreiben (`DOMParser`/`XMLSerializer`), Serato-Formate, ZIP/WAV/CUE, Set-Planer-Score, `SMCORE`. Reihenfolge wie oben.

**Stand 06.12.2026 (Stufe 0.5, Plattform-Schicht):**
- `src/platform/index.js` ist die Schnittstelle, `src/platform/web/` die einzige Umsetzung: `files.js` (Ordner- und Speichern-Dialog, Zugriffsrechte, Lesen/Schreiben, Ordner durchgehen, Download), `audio.js` (AudioContext, OfflineAudioContext), `share.js` (Teilen über das System).
- **Vertrag für Handles:** Ordner und Dateien haben die Form der File System Access API, aber nur ein festgelegter Teil davon (steht in `src/platform/index.js`). Eigene Wrapper-Objekte hätten jede Stelle der App geändert, ohne heute etwas zu bringen. Eine native Hülle (Capacitor) liefert später Objekte mit genau diesem Teil.
- `src/ui/app.js` ruft keine Dateidialoge, `createWritable`, Zugriffsrechte, `AudioContext` oder `navigator.share` mehr direkt auf. Ein Unit-Test wacht darüber.
- **Neu getestet** (vor dem Umbau geschrieben, gegen den alten Code grün): feste XML-Datei überschreiben mit Rücklesen, Serato-Cues in MP3 (Kopie und Original, Ton bitgenau), Active Loops (Sicherung, Abbruch bei geänderter Datei, Ein/Aus). Dafür setzt `tests/e2e/fake-fs.js` den Handle-Vertrag auf einem Temp-Ordner um.
- **Noch nicht in der Schicht:** MIDI (gibt es in der App noch nicht, kommt mit Stufe 4), Speicher (IndexedDB/`localStorage`, kommt mit ADR-004), Drag & Drop von Ordnern (`getAsFileSystemHandle`, hängt am Event), Blob-URLs für Worker und Wiedergabe.

**Stand 06.12.2026 (weiterer Umzug: Formate):**
- Nach `src/core` umgezogen (Code unverändert): `bytes.js` (Bytes zusammenfügen, Big-Endian, UTF-16BE, Base64), `formats/zip.js` (ZIP ohne Kompression, CRC-32), `formats/serato.js` (Crate, `database V2`, Cues als „Serato Markers2“ in MP3), `cuesOn` nach `cues/plan.js`.
- Einzige Änderung an einer Schnittstelle: `dbBytes(tracks, pathOf)` bekommt die Pfad-Funktion als Parameter, statt den State zu lesen.
- Unit-Tests in Node: ZIP mit CRC-Prüfwert, Crate und Datenbank, Markers2 in einer Mini-MP3 (Ton bitgenau, andere ID3-Frames bleiben, zweimal schreiben ergibt dieselben Bytes). Die E2E-Golden-Files für Serato sind unverändert.
- **Noch in `src/ui/app.js`:** Energie (hängt an der Track-Liste), rekordbox-XML (DOMParser), Set-Planer-Score, Set Master (`SMCORE` ist schon in sich geschlossen und könnte als Nächstes umziehen), State/Storage, UI.

**Stand 06.12.2026 (Set Master):**
- `SMCORE` liegt unverändert in `src/core/master/setmaster.js`, der Worker-Rahmen in `src/workers/master.worker.js`. Der Worker ist jetzt ein eigenes esbuild-Bündel wie der Analyse-Worker. Der `toString()`-Trick ist weg, Namen dürften also beim Bündeln wieder gekürzt werden (`minifyIdentifiers` bleibt trotzdem aus, damit Fehlermeldungen lesbar bleiben).
- Preis: Die App enthält den Set-Master-Kern zweimal (im Hauptskript, weil die Track-Tabelle `integrated()` nutzt, und im Worker-Text). Das HTML wächst von 418 auf 435 KB. Falls das stört: die Lautheit pro Track auch im Worker rechnen lassen.
- Beleg: Ein Unit-Test rendert die Fixture-Aufnahme in Node und bekommt **Byte für Byte** dieselbe WAV wie Chrome (Golden File). Die Set-Master-Rechnung hängt also nicht am Browser.
- **Noch in `src/ui/app.js`:** Energie, rekordbox-XML (DOMParser), Set-Planer-Score, CUE-Datei lesen/schreiben für Set Master, State/Storage, UI.

**Entscheidung 06.12.2026 (mit Jamie): Umzug in Stufe 0 endet hier.**
- **Energie und Set-Planer bleiben vorerst in `src/ui/app.js`.** (Für den Set-Planer seit 28.12.2026 überholt, siehe Entscheidungen.) Beide hängen eng an der Oberfläche (Track-Liste, Auswahl, Drag & Drop) und sind durch die E2E-Tests und Golden Files abgesichert. Ein Umzug kostet viel und bringt heute wenig. Er kommt, wenn eine Stufe die Logik außerhalb der UI braucht (z. B. Set-Verwaltung in Stufe 2 oder die iPad-Hülle).
- **rekordbox-XML zieht mit Stufe 1 um,** zusammen mit dem Datenmodell (ADR-003) und den Import-Adaptern. Prüfstein ist Jamies echte Collection (`tests/fixtures/real/`, Golden File vom Stand v4.0).
- Bis dahin gilt weiter: Neue Logik kommt gleich in `src/core` (mit Unit-Tests), nicht in `app.js`.

---

## ADR-003 – WAVR-Datenmodell

**Status:** entschieden am 06.12.2026, Version 1 in `src/core/model/index.js`

**Grundsätze**
- Ein eigenes, versioniertes Modell. rekordbox, Serato und später andere Formate sind Adapter dafür.
- **Herkunft merken:** Zu jedem Wert ist bekannt, woher er kommt (rekordbox, Analyse von WAVR, Eingabe von Jamie). So ist klar, was beim Export überschrieben werden darf.
- Zeiten immer in Sekunden **rekordbox-Zeit** (inklusive MP3-Encoder-Delay). Die Umrechnung passiert nur an den Rändern (Wiedergabe, Analyse).
- Stabile IDs pro Track, unabhängig vom Dateipfad. Pfade wechseln zwischen Computer, Stick und iPad.
- Schema-Version mit Migrationen und Tests für jede Migration.

**Entscheidung v1 (06.12.2026):**
- **Reines JSON**, keine Klassen, keine Maps. So geht es ohne Umwandlung nach IndexedDB, in die Sicherungsdatei und später nach SQLite. Typen stehen als JSDoc im Modul, kein TypeScript (kein neuer Build-Schritt).
- **Library** = `schema`, `source`, `tracks` (nach WAVR-ID), `order`, `playlists` (Baum aus Ordnern und Playlists), `sets`, `extra`.
- **Track:** Titel, Artist, Album, Genre, Kommentar, Tonart (wie in der Quelle), BPM, Länge, Rating (Sterne 0–5), `files` (eine Datei pro Ort: Collection, Stick, Gerät), `grid` (Tempo-Abschnitte mit Taktart), `cues`, `analysis`, `refs` (TrackID der Collection, ID in der `export.pdb`).
- **Cue:** Hot Cue (Slot 0–7 = A–H) oder Memory Cue, Loop wenn `end` gesetzt, Farbe als RGB, `active` nur für Active Loops vom Stick.
- **Herkunft** (`rekordbox` / `jailr` / `user`) steht an jedem Cue, am Rating und am Grid. Feiner (pro Titel, pro Genre) nicht: diese Felder schreibt WAVR nie.
- **`extra`** an Library, Track, Cue und Playlist-Knoten nimmt alles auf, was das Modell nicht kennt (in Jamies Collection z. B. Composer, Grouping, Label, Remixer, Mix, PlayCount, DateAdded). Adapter schreiben es unverändert zurück. Das ist die Grundlage für den verlustfreien Round-Trip.
- **IDs:** Die WAVR-ID vergibt der Adapter beim ersten Import. Wie sie über mehrere Importe stabil bleibt (Abgleich über `refs` und Datei), wird mit den Adaptern entschieden.
- **Migration:** `migrate()` geht Schema für Schema vor, lehnt neuere Versionen ab, ändert das Original nicht. Heute gibt es nur v1.
- **`check()`** findet, was beim Export Schaden anrichten würde: doppelter Slot, Loop-Ende vor dem Start, Cue hinter dem Ende, Grid nicht aufsteigend, Playlist mit unbekanntem Track, ungültige Herkunft. Adapter rufen es vor jedem Schreiben auf.
- **rekordbox-XML-Adapter (06.12.2026):** eigener Parser statt `DOMParser`, damit er in Worker, Node und der iPad-Hülle gleich läuft. Er lehnt DOCTYPE und eigene Entities ab, wie bisher die App.
  - Zahlen schreibt rekordbox mit festen Nachkommastellen: BPM mit 2, Zeiten mit 3. Der Adapter schreibt sie genauso. Weicht eine Datei davon ab, bleibt der Originaltext in `extra` und wird unverändert zurückgeschrieben, solange sich der Wert nicht ändert.
  - Cue-Typen 1–3 (Fade-In, Fade-Out, Load) und unbekannte Kindelemente bleiben ebenfalls in `extra`.
  - WAVR-ID vorerst `rb:` + TrackID.
  - Playlist-Einträge ohne Track in der Collection fallen beim Lesen weg. Sie werden als Hinweis gemeldet, wie bisher in der App.
  - **Die App liest damit (06.12.2026).** Jeder Track behält seinen Modell-Track in `t.src`. Der XML-Export baut daraus das TRACK-Element, das er bisher aus dem DOM kopiert hat. Die Export-Logik mit allen Sicherheitsnetzen ist unverändert.
  - Einziger sichtbarer Unterschied: Leerraum im TRACK-Element kommt nicht mehr aus der geladenen Datei. Ein Track ohne Grid und Cues steht jetzt als `<TRACK …/>` da, genau wie rekordbox selbst ihn schreibt. Der Inhalt ist geprüft gleich.
  - Der Export selbst (DOM, `XMLSerializer`) zieht später auf `writeRekordboxXml` um.
- Noch **nicht** im Modell: Tags (kommen mit `exportExt.pdb`), Analyse-Felder einzeln (bleibt vorerst das Objekt der heutigen Analyse mit `version`).

**Kern-Entitäten (ursprünglicher Entwurf):** Track, TrackFile (Pfad pro Gerät/Quelle, Größe, Hash), Beatgrid (Tempo-Abschnitte), Cue (Typ, Slot, Start, Ende, Farbe, Name, Herkunft), Analysis (Version, Energie, LUFS, Struktur, Fingerabdruck), Playlist/Ordner, Set (Reihenfolge, Übergangs-Notizen, Bewertung), Tag.


**Befund am echten Stick (06.12.2026, rekordbox 7.2.20):**
- `export.pdb` (444 KB, Seitengröße 4096, 20 Tabellen): 479 Tracks (476 MP3, 2 WAV, 1 AIFF), 6 Playlists, 640 Einträge. Der Parser der App liest alles. Alle 479 Tracks werden eindeutig und mit gleicher Länge der Collection zugeordnet (Test `real-stick`, läuft nur lokal).
- **Rating und Farbe stehen in der `export.pdb` bei allen Tracks auf 0**, obwohl 201 dieser Tracks in der Collection ein Rating haben. Die Nachbarfelder (Jahr, Bittiefe, die feste 41 bei 0x56) liegen genau wie dokumentiert, es ist also kein Lesefehler. rekordbox 7 legt das Rating auf dem Stick offenbar nur noch in `exportLibrary.db` ab. Folge für die Abnahme von Stufe 1: „Ratings stimmen“ geht über die `export.pdb` nicht. Ratings kommen aus der Collection-XML, wenn sie geladen ist.
- **`exportLibrary.db` (Device Library Plus / OneLibrary) ist verschlüsselt** (kein SQLite-Kopf). Zum Entschlüsseln bräuchte es einen Schlüssel aus der rekordbox-Software. **Vorschlag (06.12.2026, aufgehoben am 11.12.2026, siehe „Kleine Entscheidungen“):** nicht entschlüsseln (Regel 5, keine Teile von AlphaTheta-Software). Solange rekordbox `export.pdb` mitschreibt, reicht die. Risiko: Schreibt eine spätere rekordbox-Version nur noch OneLibrary, fehlt WAVR der Stick-Zugang ohne Computer. Das beobachten wir bei jedem rekordbox-Update.
- `exportExt.pdb` (72 KB) enthält auf Jamies Stick nur die Standard-Liste der „My Tags“ von rekordbox (Genre, Components, Situation …). Die Tabelle, die Tags den Tracks zuordnet, ist leer. **Entscheidung:** vorerst nicht lesen. Ein Parser ohne echte Zuordnungen wäre geraten. Sobald Jamie Tracks taggt und einen Stick exportiert, wird er nach echten Daten gebaut.
- **Stick-Adapter (06.12.2026):** `readRekordboxStick` liest Tracks, Playlists, Grid (aus PQTZ, wie die App) und Cues (PCO2 aus der `.EXT`, sonst PCOB). Active Loops erkennt er am PCPT-Status 4. Die WAVR-ID ist vorerst `stick:` + ID aus der `export.pdb`.
- **Stick in der App (06.12.2026):** `loadUsb` liest über den Stick-Adapter. Die Wellenform-Vorschau (PWAV) gibt der Adapter getrennt zurück, sie gehört nicht ins Modell. Zwei Sonderfälle merkt sich der Adapter in `extra`, damit die App sie sieht wie vorher: ein Loop ohne gültiges Ende und eine Cue-Nummer über H.
- **Stick ↔ Collection (06.12.2026):** Die Zuordnungsregeln aus `attachLib` stehen unverändert in `src/core/adapters/link.js`, die App ruft sie von dort. Die Reihenfolge ist:
  1. gleicher Dateiname
  2. gleicher Anfang des Dateinamens (mind. 12 Zeichen, gleiche Endung)
  3. gleicher Titel und Artist

  Die Länge muss auf ±2 s passen, bei mehreren Kandidaten entscheidet die Größe. Wollen zwei Stick-Tracks denselben Collection-Track, bekommt ihn keiner.
- **Gleiche WAVR-ID:** `adoptCollectionIds` gibt verknüpften Stick-Tracks im Modell die ID des Collection-Tracks und führt die `refs` zusammen. Mit Jamies echtem Stick: 479 von 479.
  - Die App selbst arbeitet intern weiter mit den Stick-IDs und `outId`, weil Sets und Ansichten daran hängen. Das ändert sich erst, wenn die App direkt mit dem Modell arbeitet.
---

## ADR-004 – Lokale Datenhaltung

**Status:** Schnittstelle umgesetzt am 06.12.2026. Ob SQLite kommt, ist weiter offen.

**Entscheidung bisher:** Zuerst eine **Repository-Schnittstelle** (`core/library`) vor den bestehenden IndexedDB-Code setzen. Ob später SQLite kommt (im Web über WASM, in Capacitor nativ), entscheiden echte Messungen mit 10.000+ Tracks. Die App darf nicht wissen, welche Datenbank darunter liegt.

**Umsetzung (06.12.2026):**
- Die Schnittstelle steht in `src/core/library/store.js` und hat nur drei Funktionen: `all(bereich)`, `get(bereich, schlüssel)`, `put(bereich, schlüssel, wert)`. Ein Wert `null` löscht den Eintrag.
- Werte sind Kopien. Fehler im Speicher werfen nicht, die App läuft dann ohne Speicher weiter, wie bisher.
- Umsetzungen:
  - `memoryStore()` im Kern, für Tests und Node
  - `openStore()` in `src/platform/web/storage.js` für IndexedDB. Datenbank `jailr-prep`, Version 3, Bereiche unverändert, also keine Migration im Browser.
- Der Vertragstest liegt in `tests/unit/store.test.mjs`. Eine SQLite-Umsetzung in der iPad-Hülle muss denselben Test bestehen.
- Die App greift nicht mehr direkt auf `indexedDB` zu, der Schutz-Test der Plattform-Schicht prüft das.
- Ein E2E-Test hält fest, dass Analysen und Bestätigungen ein Neuladen überleben.
- Bewusst klein gehalten: Die Bereiche sind die von v4.0, das Datenmodell aus ADR-003 wird noch nicht gespeichert. Das kommt, wenn die App intern mit dem Modell arbeitet.

Abgleich zwischen Geräten: das bestehende Supabase-Schema (`server/schema.sql`, EU-Region, Row Level Security) wird erweitert. Synchronisiert werden nur Metadaten, nie Audio.

---

## ADR-005 – Audio-Engine für WAVR Play

**Status:** offen, Spike in Stufe 4

| Option | Stärken | Schwächen |
|---|---|---|
| Web Audio (AudioWorklet) | gibt es schon, läuft überall | Latenz, Kopfhörer-Cue und mehrere Ausgänge eingeschränkt, am iPad unklar |
| Swift + AVAudioEngine | beste iPad-Leistung, Audiointerfaces, CoreMIDI | nur Apple, zweite Sprache |
| Rust-Kern (z. B. cpal) | eine Engine für alle Plattformen | viel Aufwand, Bindings für jede Plattform |

**Messkriterien:** Latenz Eingabe→Ton, Stabilität über 2 Stunden, Kopfhörer-Cue über ein 4-Kanal-Interface, Keylock-Qualität und Lizenz der Time-Stretch-Bibliothek, CPU-Last bei zwei Decks mit Effekten.

---

## ADR-006 – Hardware-Abstraktion

**Status:** Grundlage gebaut (07.12.2026), Rest offen (Stufe 4)

**Umgesetzt:** `src/core/control/midi.js` (ohne DOM): Nachrichten lesen, Aktionen (`d1.play`, `d2.hc3`, `xf`, `browse` …), Arten `btn`, `abs`, `abs14` (CC n + CC n+32), `rel` (1/127), `rel64` (um 64), Übersetzer, Anlernen mit Erraten der Art, Prüfung beim Laden (`okMapping`). Web MIDI nur über `src/platform/web/midi.js`, ohne SysEx. Die Belegung liegt in `localStorage` (`jailr-ctrl`), nicht in der Sicherung. Ein Mapping gehört zum Gerät, nicht zur Library.

Controller werden über **Mappings als Daten** angebunden (JSON: MIDI-Nachricht → WAVR-Aktion, plus LED-Rückmeldung). Der DDJ-FLX4 ist das erste Mapping. Die App kennt nur Aktionen wie `deck1.play` oder `deck2.hotcue.3`, nie MIDI-Bytes.

**Bekannt zum DDJ-FLX4 (Dezember 2026):**
- Laut Pioneer klassenkompatibel (kein Treiber). Am iPad und iPhone offiziell per USB-C nutzbar, der Ton kommt dann aus dem Controller. Ein Gerät, das Controller und Audio am iPad schafft, ist also kein Hexenwerk.
- Aus dem RX3-Prototyp (rbpi4b, siehe `LIZENZEN.md`), dort am Gerät gemessen: USB-Audio mit 4 Kanälen im Format S24_3LE, zwei Stereo-Paare (Master und Kopfhörer, kein Booth). Toggles kommen teils als CC statt als Note. Der Jog liefert 720 Schritte pro Umdrehung. Die LED-Noten sind nicht veröffentlicht.
- Am iPad gibt es kein Web MIDI. MIDI läuft dort nativ über CoreMIDI in der Capacitor-Hülle (ADR-001). Am Desktop im Chrome geht Web MIDI.
- Praxis-Hinweis aus Foren: Das iPad muss an der Daten-Buchse des FLX4 hängen, nicht an der Strom-Buchse.

**Ziel-Look:** angelehnt an den Arbeitsablauf von CDJ und XDJ (Waveform oben, Browser, Hot-Cue-Pads, Beat Jump), aber **eigenes Design**. Pioneers Oberfläche wird nicht nachgebaut, und es gibt keine Screenshots oder Grafiken daraus im Projekt.

---

## ADR-007 – Von Grund auf: was wir für eine All-in-one-Lösung anders machen (Vorschlag, 07.12.2026)

**Frage von Jamie:** Was würden wir anders bauen, wenn wir heute von null anfangen und WAVR als All-in-one-Lösung (Prep, Set, Play, Aufnahme, Mastering) denken?

**Antwort, kurz:** Den Kern würden wir genauso bauen (reine Module ohne DOM, eigenes Datenmodell, Plattform-Schicht). Anders wären vor allem vier Dinge. Zwei setzen wir sofort um, zwei sind Vorschläge.

1. **Audio gehört in den Audio-Thread (umgesetzt).** v1 hat jede Aktion als neue `AudioBufferSource` mit `playbackRate` gebaut. Das klingt bei Tempo-Änderung wie eine Kassette, Loops und Sprünge hängen am Main-Thread und können knacken. Jetzt läuft die Engine sample-genau in einem AudioWorklet (`src/workers/deck.worklet.js`). Die Rechnung (`src/core/play/engine.js`: Keylock mit eigenem WSOLA, Loops, Slip, Sprünge mit 2 ms Überblendung, Phase-erhaltender Quantize-Sprung, Scratch) ist reiner Kern ohne DOM und in Node getestet. Dieselbe Schnittstelle (Nachrichten `load`, `on`, `jump`, `rate`, `loop`, …) kann später eine native Engine (iOS: AVAudioEngine/Audio Unit) liefern, die Oberfläche bleibt gleich.
2. **Performance ist ein eigener Modus, kein Anhang an Prep (umgesetzt).** Mixer mit Auto-Gain aus der Analyse (Ziel −9 LUFS, ±12 dB), Trim, 3-Band-EQ mit Kill, Filter, Crossfader, Limiter auf der Summe. Kopfhörer-Vorhören: 4 Kanäle, wenn das Audiogerät sie meldet (FLX4: Master 1/2, Kopfhörer 3/4), sonst Split (links Master, rechts Kopfhörer) oder aus. Beat-FX (Echo im Takt, Hall). Mix-Aufnahme mit Trackliste als WAV + CUE, die direkt in Set Master geht. Browser mit „Was passt“ (Key, Tempo, Energie). Bildschirm bleibt an, solange ein Deck läuft. Alles mit Prep verbunden: ein Pad, das leer ist, setzt den Hot Cue direkt in die Vorbereitung.
3. **Native Hülle zuerst (Vorschlag, wartet auf Jamie).** Für „auf jedem Gerät“ ist das iPad der Engpass: Ordner/Stick, MIDI und mehrkanaliges Audio gehen dort nur nativ. Von null würden wir die Hülle (Capacitor, MIT) vom ersten Tag an mitbauen, statt sie ans Ende zu stellen. Braucht ein Apple-Developer-Konto und einen macOS-Build in der CI.
4. **Daten zuerst im eigenen Modell, rekordbox nur als Adapter (läuft seit ADR-003).** Cues, Regeln, Verlauf und Aufnahmen gehören WAVR. rekordbox und Serato sind Export-Ziele. Neu dazu kommen sollte ein Verlauf („gespielt am“) pro Track, damit Set-Planer und „Was passt“ wissen, was schon lief. Heute nur pro Sitzung.

**Was wir nicht ändern:** kein Rewrite der Prep-Teile, kein Framework, keine Netzwerkzugriffe. Die Library bleibt heilig: Hot Cues aus dem Deck-Modus landen wie jede Handkorrektur in `t.manual` (mit Rückgängig) und gehen nur über Vorschau und Export auf Stick oder XML.

**CSP:** Ein AudioWorklet lädt sein Modul per URL. Die Seite hat nur ein gehashtes Skript, deshalb steht in `script-src` jetzt zusätzlich `'strict-dynamic'`: Skripte, die das vertraute Skript selbst lädt (hier die Blob-URL des Worklets), sind erlaubt, alles andere bleibt gesperrt. `connect-src 'none'` bleibt.

**Grenzen heute:** Kopfhörer am FLX4 über 4 Kanäle nur, wenn Chrome das Gerät mit 4 Kanälen meldet (am Mac meist ja, am iPad nicht). Scratch über den Jog ist ein erster Wurf, bis wir die echten Jog-Werte des FLX4 gemessen haben. Keylock-Qualität ist gut für ±8 %, darüber hörbar.

---

## Kleine Entscheidungen (Stufe 0)

Kurz notiert, damit man später weiß, warum etwas so ist. Neue Einträge unten anhängen.

- **06.12.2026 – Fixtures werden erzeugt, nicht eingecheckt.** `tests/fixtures/make-fixtures.mjs` baut Klick-Tracks, Collection-XML, Mini-Stick, MP3 und Set-Aufnahme deterministisch (eigener Zufallsgenerator mit festem Seed). Im Repo liegt nur der Generator (wenige KB statt 85 MB Audio). Ändert sich `spec.mjs`, müssen die Golden Files neu erzeugt werden.
- **06.12.2026 – Mini-Stick selbst geschrieben.** Der PDB/ANLZ-Writer in `tests/fixtures/lib/pioneer.mjs` folgt der offenen Doku von Deep Symmetry, kein fremder Code. Er kann nur das, was die Tests brauchen (eine Seite pro Tabelle, ≤ 16 Zeilen). Für das Schreiben auf echte Sticks (Stufe 3) ist er **nicht** gedacht.
- **06.12.2026 – Echte Daten.** Jamies Collection kommt anonymisiert nach `tests/fixtures/real/` (Skript `anonymize-xml.mjs`). Ein echter Stick-Export enthält Titel und Pfade im Klartext und bleibt deshalb in `tests/fixtures/private/` (nicht im Repo).
- **06.12.2026 – E2E-Tests ohne System-Dateidialoge.** Die Tests schalten `showSaveFilePicker`/`showDirectoryPicker` ab. Die App nimmt dann `<input>` und Download, genau wie in Safari/Firefox. Die Schreibwege mit Ordnerzugriff testet `write-access.spec.js` über die Test-Attrappe `fake-fs.js` (seit 0.5).
- **06.12.2026 – Unit-Tests mit `node --test` statt Vitest.** Node bringt den Testläufer mit, keine weitere Abhängigkeit, keine Lizenzfrage. Reicht für reine Funktionen. Falls später TypeScript kommt, kann man umsteigen.
- **06.12.2026 – Einstellungen als geteilter Zustand im Kern.** `src/core/settings.js` statt Parameter überall, siehe Stand 0.4 bei ADR-002.
- **06.12.2026 – Build braucht jetzt Node.** `python3 src/build.py` ruft esbuild auf (`npm install` einmalig). Wer kein Node hat: `JAILR_NO_BUNDLE=1` mit einem fertigen `build/app.js`.
- **06.12.2026 – Test-Attrappe für den Ordnerzugriff auf der Ebene der Browser-API.** `fake-fs.js` ersetzt `showDirectoryPicker`/`showSaveFilePicker` und legt die Dateien in einen Temp-Ordner. So läuft im Test genau der Code, der auch in Chrome läuft, inklusive Plattform-Schicht.
- **06.12.2026 – Cue-Status in der Stick-Fixture.** Der Fixture-Writer hat bisher bei jedem Cue Status 4 (Active Loop) geschrieben, jetzt 1. Die App liest den Status nur für Active Loops, die Golden Files bleiben gleich. Welche Werte rekordbox wirklich schreibt (und ob „aus“ 0 oder 1 sein sollte; die App schreibt 0), wird am echten Stick geprüft.
- **06.12.2026 – CI auf Ubuntu 24.04, fest.** Die Golden Files hängen an der Chromium-Version (von Playwright gepinnt) und an ffmpeg (MP3-Fixture). Der Runner ist deshalb fest `ubuntu-24.04`, nicht `ubuntu-latest`. Wechselt das Image, kann eine Golden File abweichen: Ursache prüfen, nur bei gewollter Änderung neu schreiben. In CI legt der Test keine fehlenden Golden Files an.
- **06.12.2026 – Jamies echte Collection.** rekordbox 7.2.20, 661 Tracks: 627 MP3, 19 WAV, 1 AIFF, 14 SoundCloud (Typ „Unbekanntes Format“, Pfad `file://localhostsoundcloud:…`). 183 Tracks haben ein Beatgrid mit Tempowechseln, 12 keins. 2.077 Cues, davon 1.623 schon von WAVR. Alle Pfade liegen unter `/Users`, nichts auf externen Platten. Die anonymisierte Fassung liegt in `tests/fixtures/real/`, das Original nur lokal in `tests/fixtures/private/`. Die Golden File `real-collection.json` kommt vom Stand v4.0 (main) und hält fest, wie jedes Grid und jeder Cue eingelesen wird.
- **06.12.2026 – Golden Files vom Stand v4.0.** `tests/e2e/golden/` enthält die Exporte des unveränderten Codes. Nach dem Umbau müssen sie Byte für Byte gleich sein. `@playwright/test` ist fest gepinnt, weil die Analyse vom Resampling der Chromium-Version abhängt.
- **07.12.2026 – Cue-Regeln liegen bei den eigenen Eingaben.** Regeln und Anker-Korrekturen stehen in `t.manual` neben den Handkorrekturen: `rule = {Slot: {a: Anker oder Slot, o: Beats}}`, `anc = {Anker: Takt}`. Damit wandern sie ohne neue Datenbank-Version mit in Sicherung, Konto-Abgleich und Undo. Reihenfolge beim Auflösen: Handkorrektur (fest) vor Regel vor Automatik. Passt eine Regel nicht (Anker fehlt, außerhalb des Tracks, Kreis), gilt für diesen Slot die Automatik und die App sagt es; gekürzt wird nie still. Die Prüfung vor dem Export (`validate`) bleibt unverändert und sperrt falsche Reihenfolgen. Abstände immer in Beats, weil DJs in beiden Einheiten denken und Beats die feinere sind.
- **07.12.2026 – Highlights heißen intern H1 und H2.** In `t.manual` ist `E` schon die eigene Energie-Bewertung, deshalb tragen die Slots C und E intern die Namen `H1`/`H2` (Anzeige über `LBL`), die Loop-Länge steht in `H1B`/`H2B` (Beats, Standard 16). Ohne Highlight bleibt der Export Byte für Byte wie vorher.
- **07.12.2026 – Standard-Rezept global, nicht pro Playlist.** `S.recipe` (Einstellungen) gilt für jeden Track ohne eigenes `rule`. Am Track heißt `rule = {}` „ausdrücklich Automatik“. Eigene Rezepte stehen in `S.recipes` (geprüft mit `okRecipes`) und reisen mit Sicherung und Konto-Abgleich. Ein Track übernimmt Regeln als Kopie: Wird ein Rezept später gelöscht oder geändert, bleiben die Cues der Tracks, die es schon haben, wie sie sind.
- **07.12.2026 – Geschlossene App, GPL nur als Inspiration.** Ziel ist eine App, die sich verkaufen lässt. Deshalb kommt kein Code aus GPL-Projekten (OpenDeck DJ / FreeDJ-3000, Open DJ, OpenDJDecks, Mixxx) in WAVR, auch keine Controller-Mappings daraus. Erlaubt mit Lizenzhinweis: MIT, Apache, MPL pro Datei (z. B. Bungee für Keylock, rekordcrate). Vorläufig von Claude festgelegt, weil Jamie „verkaufbar“ als Ziel nannte; Jamie kann es kippen (Alternative: Play als GPL-Open-Source, siehe Antwort vom 07.12.2026).
- **07.12.2026 – Demo-Library im Kern.** `src/core/demo/demo.js` erzeugt Tracks deterministisch (eigener Zufallsgenerator, 22,05 kHz mono, rund 6 MB pro Track) und eine Collection-XML im rekordbox-Format. Die App lädt das über denselben Weg wie eine echte XML (`loadXml`, `addFiles`). Keine fremden Samples, also keine Lizenzfrage.
- **07.12.2026 – Regel 5 gelockert, auf Jamies Ansage („scheiß auf Regel 5“).** Erlaubt ist jetzt: Pioneers Software und Geräte als Messgerät benutzen (zum Beispiel den RX3-Prototyp laufen lassen und mitschneiden, welche MIDI- und LED-Nachrichten fließen), Produktnamen beschreibend nennen („Vorlage für DDJ-FLX4“), den Arbeitsablauf von CDJs als Vorbild nehmen. Weiter verboten, weil das Urheber- und Markenrecht ist und keine Projektregel: Firmware, Code oder Grafiken von Pioneer/AlphaTheta in der App oder im Repo, ihre Logos, eine 1:1 kopierte Oberfläche. Grund: Die App soll verkauft werden, und genau das wäre der Hebel für eine Abmahnung oder einen Rauswurf aus dem App Store.
- **07.12.2026 – Controller-Belegung pro Gerät.** Gespeichert in `localStorage`, nicht in IndexedDB und nicht in der Sicherungsdatei. Eine FLX4-Vorlage ist Entwurf (`ok:false`), bis der Knopf am echten Gerät angekommen ist. Solange der Controller-Dialog offen ist, löst der Controller in der App nichts aus.
- **07.12.2026 – Deck-Modus v1 in Web Audio, eigenes Modul.** `src/ui/decks.js` ist das erste Stück Oberfläche außerhalb von `app.js`. Es bekommt die Helfer der App über `initDecks()` und greift nicht selbst auf `state` zu. Die Rechnung (Beat-Position, Sync, Phase, Beat Jump, Loop, Uhr, Waveform in drei Bändern) liegt in `src/core/play/deck.js` mit Unit-Tests. Audio: je Deck eine `AudioBufferSource` mit `playbackRate`, also **ohne Keylock**. Kette: Trim → EQ (Low-Shelf 90 Hz, Peak 1 kHz, High-Shelf 9 kHz, links bis −30 dB) → Filter (Tief- oder Hochpass um die Mitte) → Kanal-Fader → Crossfader. Das ist ein Prototyp für Bedienung und Look. Die Engine-Entscheidung (ADR-005) bleibt offen, Keylock braucht eine Time-Stretch-Bibliothek (Kandidat Bungee, MPL-2.0).
- **07.12.2026 – Look der Decks.** Angelehnt an den Arbeitsablauf moderner Club-Player (Waveforms beider Decks übereinander oben, große Restzeit und BPM, Pads in Cue-Farben, runde CUE- und Play-Tasten), aber in WAVRs eigenen Farben, Schrift und Formen. Keine Pioneer-Grafiken, kein 1:1-Layout (Regel 5). Waveform-Farben: Bass blau, Mitten orange, Höhen weiß.
- **07.12.2026 – Performance-Modus auf AudioWorklet (ADR-007).** Engine im Audio-Thread, `script-src` mit `'strict-dynamic'`. Einstellungen des Deck-Modus (Zoom, Sprungweite, Quantize, Auto-Gain, Kopfhörer, FX) in `localStorage` `jailr-decks`, pro Gerät. Aufnahmen bleiben im Speicher, bis man sie speichert oder in Set Master öffnet.
- **07.12.2026 – Selbsterklärend statt Erklärwände (Jamie: „aus Sicht eines dummen Menschen“).** Kein Tutorial und keine Set-Master-Einführung öffnen sich mehr von selbst. Die Startseite zeigt drei Wege (USB-Stick, rekordbox-Library, Demo) mit je einem Satz, was passiert. Ein Tab ohne Tracks weist nicht mehr mit einem Hinweis ab, sondern bietet dieselben drei Wege an und öffnet danach den gewünschten Tab. Knöpfe ohne Funktion (Analysieren, Export ohne Library) sind ausgeblendet statt grau.
- **07.12.2026 – Cues auf den Stick: nur ANLZ, nicht `export.pdb`.** Die Player lesen Cues aus den Analyse-Dateien, nicht aus der Datenbank. Deshalb ändert WAVR für Stufe 3 zuerst nur die Abschnitte PCOB (DAT) und PCO2 (EXT) und lässt `export.pdb` und `exportLibrary.db` unberührt. Unveränderte Einträge werden als Bytes kopiert, neue übernehmen die unbekannten Bytes von einem vorhandenen Eintrag derselben Datei. In der DAT kommen Hot Cues D–H nur dazu, wenn die DAT schon solche hat (ältere Player lesen dort nur A–C). Ein Stick ohne den Stick-Ordner selbst (nur `PIONEER` gewählt) wird abgelehnt, weil sonst keine Sicherung möglich ist. Beta, bis ein echter Player die Cues zeigt.
- **08.12.2026 – Playlists in `export.pdb` nur anhängen, nie umschreiben (Spike).** Neue Zeilen der Tabellen 7 (Playlist-Baum) und 8 (Einträge) kommen auf neue Datenseiten am Ende der jeweiligen Kette, zuerst auf die freie Seite, die rekordbox schon vorgesehen hat (`empty_candidate`, `next` der letzten Seite zeigt dort schon hin). Bestehende Seiten, auch die Indexseiten, bleiben unverändert; im Kopf ändern sich `next_unused_page`, die Sequenznummer und pro Tabelle `last_page`/`empty_candidate`. Seitenaufbau wie bei rekordbox gemessen: Zeilenzahl als 13 + 11 Bit ab 0x18, Flags 0x24, Offsets in Gruppen zu 16 vom Seitenende. Löschen oder Ändern vorhandener Playlists gibt es bewusst nicht. Die Zeilenzahl liest auch der Leser jetzt aus den 13 Bit (vorher Byte 0x18 bzw. 0x22, falsch ab 256 Zeilen).
- **08.12.2026 – LED-Rückmeldung als Daten.** Welche LED zu welcher Aktion gehört, steht im Mapping: standardmäßig die Eingangsnote der Taste, sonst `led` (`'n:Kanal:Note'` oder `false`). Der Kern (`ledTargets`, `ledDiff` in `src/core/control/midi.js`) übersetzt einen Zustand „Aktion → an/aus“ in MIDI-Bytes und schickt nur Änderungen; nach dem Verbinden oder Anstecken einmal alles. Den Zustand liefert der Deck-Modus (`deckLeds`), außerhalb sind alle LEDs aus. Kein SysEx, keine Firmware-Befehle.
- **10.12.2026 – Freie Projekte nutzen (Jamie: Weg A).** WAVR bleibt eine geschlossene App. Code aus MIT-, BSD- oder Apache-Projekten darf rein, mit Lizenzhinweis in `LIZENZEN.md` und im Code; GPL-Code nie, GPL-Doku als Nachschlagewerk schon. Vor jeder Übernahme prüfen wir, ob das Projekt selbst sauber ist (kein abgeschriebener GPL-Code). Erste Übernahme: aus fragmede/rekordbox-pdb (MIT) zwei echte rekordbox-Exporte als Testdaten und zwei Schreibregeln: neue Seiten bekommen die höchste Schreib-Generation ihrer Tabelle + 1 (nicht die Sequenznummer), und bei einer bisher leeren Tabelle zeigt die Indexseite danach auf die erste Datenseite. Neue Seiten kommen ab `next_unused_page` (manche Dateien sind größer, als dieser Wert sagt).
- **21.12.2026 – OneLibrary schreiben: eigener kleiner SQLite-Schreiber, keine Bibliothek.** „Set auf den Stick“ schreibt die Playlist jetzt in beide Libraries (Schritt 2 vom 11.12.2026).
  - **Wie:** `src/core/formats/sqlite-write.js` fügt Zeilen in vorhandene Tabellen ein, mit allen Indizes (auch den automatischen vom Primärschlüssel), nach sqlite.org/fileformat2.html. Neue Seiten nur am Dateiende, keine Freiliste, nichts wird umsortiert. Geteilt wird nur eine Seite, die voll ist. Geänderte Seiten bekommen beim Verschlüsseln neue IVs, unveränderte bleiben bytegleich.
  - **Warum keine SQLite-Bibliothek (sql.js/wa-sqlite):** WebAssembly bräuchte `'wasm-unsafe-eval'` in der CSP und ~1 MB mehr, und sie würde die ganze Datei neu schreiben. Wir brauchen nur „Zeilen anhängen“, das ist klein und vollständig testbar.
  - **Grenzen, sonst Abbruch vor dem Schreiben:** WAL, Auto-Vacuum, Tabellen ohne rowid, Trigger, Indizes mit Ausdruck oder WHERE, fremde Sortierregeln, Zeilen mit Überlaufseiten. Die Vorschau sagt dann, dass die Playlist nur in die `export.pdb` kommt. Das echte rekordbox-Schema kennen wir nur aus der Doku (pyrekordbox), deshalb diese Vorsicht.
  - **Prüfung:** vorab im Speicher (alte Tracks/Playlists/Einträge gleich, neue Playlist genau wie geplant, jeder Index gegen die Tabelle), dann Sicherung beider Dateien, Schreiben, bytegleich zurücklesen, entschlüsseln, noch mal prüfen. Scheitert eine Datei, kommen beide Originale zurück. In den Tests ist SQLite selbst (`pragma integrity_check`, Python) die unabhängige Gegenprobe.
  - **Offen:** am echten CDJ-3000X prüfen (Jamie).
- **11.12.2026 – Beide Stick-Libraries, OneLibrary wird geöffnet (Jamie: „Setup, das für alle neuen und alten Datenbanksysteme geht“).** rekordbox 7 schreibt auf den Stick zwei Libraries: `export.pdb` (CDJ-3000 und älter) und `exportLibrary.db` (OneLibrary/Device Library Plus, CDJ-3000X und neuer). Ändert WAVR nur eine, sieht je nach Player die Hälfte der DJs nichts, und die Libraries laufen auseinander. Deshalb öffnet WAVR jetzt auch die OneLibrary. Die frühere Entscheidung „nicht entschlüsseln“ ist damit aufgehoben.
  - **Wie:** SQLCipher 4 mit WebCrypto selbst gebaut (`src/core/formats/sqlcipher.js`, nach der öffentlichen Formatbeschreibung), eigener SQLite-Leser (`sqlite-read.js`, nach sqlite.org), Auswertung und Abgleich in `onelibrary.js`. Keine neue Abhängigkeit, kein WebAssembly, CSP unverändert. Entschlüsseln und mit denselben IVs wieder verschlüsseln ergibt an Jamies Stick bytegleich die Originaldatei.
  - **Passwort:** fester Wert, den rekordbox für jede OneLibrary nutzt. Übernommen aus pyrekordbox (MIT), im Code nur verschleiert (das ist kein Schutz, nur kein Klartext zum Suchen). Kein Code und keine Daten aus rekordbox selbst.
  - **Rechtlich:** WAVR nutzt das Passwort nur, damit der DJ seine eigenen Daten mit seinen Geräten nutzen kann (Kompatibilität). Vor dem Verkauf soll das einmal ein Anwalt prüfen (offen, Jamie).
  - **Schritt 1 (11.12.2026): nur lesen.** Beim Laden eines Sticks liest WAVR beide Libraries und meldet, ob sie übereinstimmen (Tracks über den Pfad, Playlists mit Ordnerpfad und Reihenfolge). Nichts wird verändert. **Schritt 2:** „Set auf den Stick“ schreibt in beide; scheitert eine, kommen beide Originale zurück. Für das Schreiben ist noch zu klären, wie (eigener Schreiber nur für Anhängen oder eine SQLite-Bibliothek), dazu kommt ein eigener Eintrag.
- **10.12.2026 – „Set auf den Stick“: anhängen, nie ersetzen.** Der Knopf im Set-Planer legt immer eine **neue** Playlist auf oberster Ebene an; eine vorhandene gleichen Namens wird nicht überschrieben, der neue Name bekommt „(2)“, „(3)“ … Tracks, die nicht auf dem Stick liegen, fehlen in der Playlist (WAVR kopiert noch keine Musik auf den Stick). Die Zuordnung ist streng (Pfad, Dateiname, Titel + Artist, Länge ±2 s, nur eindeutig), lieber ein fehlender Track als ein falscher. Die Sicherung liegt im selben Ordner wie die der Cues, damit „Sicherung zurückspielen“ beides kann.
- **09.12.2026 – Abgleich mit rbxport (Jamie: „orientier dich an rbxport“).** rbxport (GPL, nur als Doku gelesen, kein Code übernommen) schreibt Sticks ohne rekordbox und hat das am CDJ-3000 geprüft. Was das für uns heißt:
  - Bestätigt: Indexseite bleibt vorn (sonst meldet rekordbox „Device library is corrupted“), die letzte Datenseite zeigt auf die freie Seite (`empty_candidate`), Playlist-Baum hat fünf Wörter vor dem Namen, `sort_order` zählt pro Ordner dicht ab 0, Einträge dicht ab 1.
  - Angepasst in `pdb-write.js`: Strings wie rekordbox (ASCII unter 126 Zeichen kurz, längeres ASCII in der langen Form `0x40`, sonst UTF-16), 8 Byte Reserve pro Seite, Schreib-Vermerk (0x20/0x22 und zweites Maskenwort) zeigt nur auf die zuletzt geschriebene Zeile. Ein falscher Vermerk hat bei rbxport rekordbox 6.8.6 abstürzen lassen.
  - **Welche Datei liest der Player?** CDJ-3000 (und ältere wie CDJ-2000NXS2, XDJ-1000) lesen `export.pdb` plus ANLZ. Der CDJ-3000X liest vermutlich nur `exportLibrary.db` (OneLibrary): In seiner Firmware fanden sie keinen `export.pdb`-Leser (bei ihnen als Hypothese markiert). rekordbox zeigt beide Bibliotheken im Gerätefenster getrennt. Eine Playlist nur in `export.pdb` erscheint also am CDJ-3000, nicht am CDJ-3000X, und in rekordbox nur unter „Device Library“.
  - OneLibrary ist SQLCipher 4 mit einem festen Schlüssel, den rekordbox-Werkzeuge öffentlich nennen. Die Entscheidung „nicht entschlüsseln“ (ADR-003) hat Jamie am 11.12.2026 geändert, siehe Eintrag oben.
  - rekordbox' Sync Manager ersetzt eine von ihm synchronisierte Playlist beim nächsten Sync durch die Fassung aus der Library. Eigene, neue Playlists von WAVR stehen nicht in seinem Sync-Protokoll; ob rekordbox sie bei einem späteren Export stehen lässt, ist ungeprüft.
- **07.12.2026 – Die App heißt jetzt WAVR (Jamie: „Benenne die App komplett in WAVR um“).** Alles Sichtbare heißt WAVR: Titel, Logo, Texte, PWA-Name, Dateinamen der Exporte (`WAVR.xml`, `WAVR_Serato_…zip`, `WAVR Sicherung … .json`, `WAVR Mix … .wav`), Ordner `WAVR` in rekordbox und auf dem Stick, `_WAVR Serato` für Serato-Kopien, `PRODUCT Name="WAVR"` im XML. **Bewusst nicht umbenannt**, damit nichts verloren geht: IndexedDB `jailr-prep`, alle `localStorage`-Schlüssel `jailr-*`, die Herkunft `'jailr'` im Datenmodell, die Tabelle `jailr_items` im Konto-Server, Umgebungsvariablen `JAILR_*`, Test-Fixtures. Diese Namen sieht niemand, und ein Umbenennen würde Handkorrekturen und Einstellungen wegwerfen. **Alte Namen werden weiter gelesen:** Sicherungen mit `app:"JAILR Prep"`, geteilte Sets `"JAILR Set"`, Stick-Sicherungen in `JAILR Prep/Stick-Sicherung`, ein Ordner `_JAILR Serato` wird beim Musik-Scan weiter übersprungen, eine XML mit Ordner `JAILR Prep` gilt weiter als eigene. Offen und nur durch Jamie änderbar: Repo-Name `jailr-prep` und der Pfad `jamieriedel.com/JAILR-Prep/` (der Service Worker registriert sich schon auf `/WAVR/` und `/JAILR-Prep/`). Vor dem Verkauf: Markenrecherche für „WAVR“ (DPMA/EUIPO), der Name ist kurz und es könnte ihn in der Audio-Welt schon geben.
- **08.12.2026 – Library pflegen: eigene Felder in `t.manual`, Suche im Kern.** Farbe, Tags und Notiz liegen wie alle eigenen Eingaben in `t.manual` (`col` 0–7, `tags` bis 20, `note` bis 1000 Zeichen) und werden in `okManual` geprüft, damit sie Sicherung und Konto-Abgleich überstehen. Die Suchsprache und die Duplikat-Erkennung sind reiner Kern (`src/core/library/query.js`, Unit-Tests), die App übersetzt ihren Track nur in ein einfaches Objekt. Smart Playlists sind gespeicherte Suchzeilen (`S.smart`), keine eigene Datenstruktur: So bleiben sie lesbar, und eine neue Suchfunktion wirkt sofort auch in allen Smart Playlists. Die Farbe geht als `Colour` (rekordbox-Werte) in die XML; ob rekordbox sie beim Import übernimmt, ist am echten rekordbox noch zu prüfen. Tags und Notiz bleiben in WAVR (rekordbox' „My Tag“ steht nicht im XML).
- **08.12.2026 – Set-Verwaltung: Kombinationen gehören zur Library, Versionen zum Set.** Bewertung und Notiz eines Übergangs hängen am Paar A→B (Schlüssel aus Dateiname und Größe wie bei Sets), nicht an einem Set, weil eine Erfahrung wie „die zwei beißen sich“ überall gilt. Sie liegen in den Einstellungen (`S.pairs`, geprüft in `okPairs`), damit Sicherung und Konto-Abgleich sie ohne neue Datenstruktur mitnehmen. Die Bewertung fließt in den Übergangs-Score ein (+15 / −35 Punkte), so lernt der Vorschlag mit. Versionen liegen im gespeicherten Set selbst (`vers`, neueste zuerst, höchstens 5); ein unveränderter Stand legt keine neue Version an. `okSet` prüft auch die Versionen.
- **19.12.2026 – Latenz-Ausgleich für die Ausgabe (Jamie: freigegeben).** Bei Bluetooth-Boxen kommt der Ton 150–300 ms nach dem Audio-Thread. Die Anzeige (Deck-Waveform, Übersicht, Zeit, Beat-Lampen, Prep-Playhead, „Hierher“ und Cue-Setzen beim Abspielen) nutzt deshalb die gehörte Position `heardPos` (`src/core/play/deck.js`): Audio-Thread minus `outputLatency + baseLatency` (über `outputDelay()` in der Plattform-Schicht) plus eigene Korrektur in ms (`jailr-decks` → `lat`, Feld „Latenz“ im Deck-Modus). Transport, Seek, Loops, Sync und Quantize bleiben auf der Position des Audio-Threads, damit sich am Mix nichts verschiebt. Safari/iPad meldet `outputLatency` nicht, dort nur die Korrektur von Hand. Nicht lösbar: die Verzögerung zwischen Knopfdruck und Ton; Kopfhörer und Master auf verschiedenen Geräten gehen in einem AudioContext nicht.
- **19.12.2026 – Testen ohne App Store: geschützte Testadresse statt öffentlicher Seite (Jamie).** Die öffentliche Seite `jamieriedel.com/JAILR-Prep/` wird abgeschaltet. iPad und Handy brauchen trotzdem HTTPS (die Einzeldatei läuft dort nicht), deshalb veröffentlicht die CI nach grünen Tests auf `main` nach Cloudflare Pages, davor Cloudflare Access (Login per E-Mail-Code). Am Rechner bleibt `WAVR.html`, die CI legt sie bei jedem Lauf als Download ab. Der Service Worker registriert sich jetzt auf jeder HTTPS-Adresse statt nur unter `/WAVR/` und `/JAILR-Prep/`; auf `localhost` und `file://` weiter nicht. Manifest und Icons sind in Access freigegeben, weil Browser sie ohne Cookie laden. Stick, Ordner und FLX4 am iPad gehen weiter nur mit der Hülle (ADR-001). Anleitung: `docs/TESTADRESSE.md`.
- **19.12.2026 – Start und Quellen: zwei Wege, sichtbarer Status (Jamie: „nicht so intuitiv“).** Die Startseite zeigt statt drei gleichwertiger Karten zwei Wege: **USB-Stick** (ein Schritt, alles drin) oder **rekordbox-Library** mit den Schritten *1 Collection-XML* → *2 Musikordner*, darunter die Demo. Die Seitenleiste hat oben immer einen Kasten **Quellen** mit den Zeilen *Library* und *Musik* (Status-Punkt, Text, Knopf), auch am Rechner. Ist eine Library ohne Musik geladen, steht über der Trackliste ein Hinweis „Noch ein Schritt: Musik verbinden“ mit Knopf und gemerkten Ordnern (`#need`). Die Lade-Logik ist unverändert, nur die Oberfläche.
- **21.12.2026 – Cues nach der Analyse standardmäßig an (Jamie: „intuitiv und premium“, Paket B).** Bisher waren Cues pro Track freiwillig: nach der Analyse stand „Fertig“, aber „Cues 0/6“, und neue Nutzer dachten, es hat nicht geklappt. Jetzt liefert `cuesOn` (`src/core/cues/plan.js`) `true`, solange am Track nicht `manual.cue = false` steht (Schalter pro Track oder „Cues“ über der Liste). Die Sicherheitsnetze bleiben unverändert: unsichere Tracks brauchen weiter eine Bestätigung (`needsConfirm`, `validate`), vorhandene Hot Cues A/G/H bleiben ohne die Einstellung „überschreiben“, und jeder Export zeigt vorher die Vorschau mit „Tracks mit Cues / neue / ersetzte Cues“. Dazu Feinschliff (Paket A): Energie überall 1–5 statt Messwert, Untertitel „Cue & Energy Lab“ und Kaffee-Hinweis weg (`werbung: false`), Demo-Ordner „WAVR Demo“, einheitliche Auswahlfelder, Handy-Tabs einzeilig.
- **21.12.2026 – Navigation: Tabs unten am Handy, Schublade am iPad hochkant (Jamie: „Tabs und Menü wirken geknobelt“).** Bis 760 px sind die vier Bereiche eine Tab-Leiste am unteren Rand wie bei iOS-Apps (`#rail` fixed, Höhe `--tabh` plus Safe Area), der Player sitzt direkt darüber, Menüs öffnen über den Tabs. Oben stehen „Analyse“ und „Export“ mit Text statt nur Symbol. Zwischen 761 und 1100 px (iPad hochkant, kleine Fenster) ist die Playlist-Spalte eine Schublade (`isDrawer()` in `app.js`, gleiche Klasse `showside` wie am Handy), die Liste bekommt die volle Breite. Am Rechner ist der aktive Tab ruhiger markiert (Fläche plus Strich statt heller Kachel), Einstellungen haben ein Regler-Symbol statt einer Sonne. Nur CSS und zwei Abfragen, keine Änderung an Logik oder Daten. Test: `tests/e2e/navigation.spec.js`.
- **21.12.2026 – Decks aufgeräumt (Paket C, Jamie: „Weitermachen“).** Oben stehen nur noch Q, „Audio“ und REC. Auto-Gain, Kopfhörer-Ausgang, Cue-Mix und Latenz liegen im Ausklappmenü „Audio“ (`<details class="dkopt">`, bleibt offen über `DK.optOpen`, wenn die Ansicht neu zeichnet, schließt beim Klick daneben), jeweils mit einem Satz Erklärung. Leere Decks zeigen einen kurzen, mittigen Hinweis. Am Rechner sind Waveforms und Fader etwas flacher, damit der Browser ohne Scrollen sichtbar ist. Funktionen und Tastatur/Controller unverändert.
- **28.12.2026 – Set-Planer-Logik zieht in den Kern (ändert die Entscheidung bei ADR-002, dass sie in der UI bleibt).** Anlass: Jamie will ganze Playlists mehrfach sortieren und das Grundgerüst passend haben; bei 480 Minuten fror die App ein. Neu ohne DOM und mit Unit-Tests: `src/core/plan/score.js` (Übergang bewerten), `build.js` (Set vorschlagen), `order.js` (Mehrfach-Sortierung, Kennzahlen). `app.js` übergibt nur noch Tracks und Einstellungen.
  - **Gleiche Ergebnisse:** alter und neuer Vorschlag liefern auf Jamies Collection dieselben Sets, solange der Feinschliff nicht am Zeitlimit abbricht. Schneller, weil Zahlen statt Texte gerechnet und je Schritt nur die besten Kandidaten gehalten werden.
  - **Intensität** = Tempo (doppelt gewichtet) und Energie, auf 0–1 zwischen leichtestem und härtestem Track. Stufen sind gleich breit, nicht gleich voll, sonst springt das Tempo in dünn besetzten Bereichen weit zurück. Fehlt ein Wert, zählt nur der andere.
  - **Tonart** hat keine Richtung: kürzester Weg durch die vorhandenen Keys auf dem Camelot-Rad, passend zum Track davor.
  - **Vorgabe bleibt „Nach Zeit“ mit Kurve**, für alle, die so arbeiten. „Set aus Playlist“ stellt auf „Alle“ und „Sortieren“.
- **28.12.2026 – Einstieg bleibt die rekordbox-XML, egal ob ganze Collection oder eine Wiedergabeliste (Jamie fragt nach m3u8/txt).** Nur die XML enthält Beatgrid, Cues und den genauen Pfad, ohne die weder Analyse noch Rückweg ohne Duplikate gehen. m3u8/txt lassen sich auswählen, führen aber zu einer Erklärung statt zu einem Fehler. Weil man damit öfter die XML wechselt, legt `planKeep` ein offenes Set, dem in der neuen Library Tracks fehlen, als gespeichertes Set ab, bevor es überschrieben werden kann.
- **28.12.2026 – Cues setzen von Hand (Jamie: „Cues setzen soll die Main-Funktion sein“).** Reihenfolge und Abstände rechnet `src/core/cues/place.js`. Neu in `t.manual`: `off` (Liste der pro Track entfernten Cues, geprüft in `okManual`) und `H1B`/`H2B` = 0 für „C/E ohne Loop“. Von Hand gesetzt gewinnt gegen `off` und gegen den Cue-Stil. A, G und H sind nicht entfernbar, weil Ladepunkt und Mix-Out daran hängen. Setzt jemand D hinter F oder G hinter H, rückt der Partner nach, sonst würde `validate` den Export sperren. Ohne Eingriff bleibt die Automatik gleich (Golden Files unverändert). Entfernen löscht nie einen Cue, der schon in rekordbox liegt.
- **28.12.2026 – Verteilung als installierbare Web-App, kein App Store (Jamie).** Kein Electron, kein Tauri, keine .dmg: Das bräuchte ein Apple-Entwicklerkonto für Signatur und Notarisierung und einen eigenen Update-Weg, ohne dass WAVR am Rechner mehr könnte. `display_override: window-controls-overlay` lässt die App bis an den Fensterrand gehen, wenn man die Titelleiste ausblendet. `start_url` und `scope` im Manifest nicht ändern, sonst gilt es als andere App. Neue Symbol-Dateien müssten in Cloudflare Access freigegeben werden (`docs/TESTADRESSE.md`).
- **28.12.2026 – Laptop-Layout über die Höhe.** Unter 1000 px Fensterhöhe mit Maus oder Trackpad rückt die Oberfläche zusammen, beim Cues setzen (`body.cueing`) treten Liste und Filter zurück. Touch-Geräte behalten die großen Flächen.
- **28.12.2026 – Look 2 und Navigation 3 (Jamie: „sieht immer noch gleich aus“, „Tabs und Menü moderner, größer, besser angeordnet“).** Richtung „Studio“ bleibt: Graphit, Farbe nur für Musik. Neu ist die Farbstimmung `--amb`, sie kommt aus dem Cover des gewählten Tracks (`artColor`, lokal im Canvas). Ab 1101 px gibt es links eine Leiste mit fünf Zielen in der Reihenfolge der Arbeit (Tracks, Set-Planer, Performance, Export, Master): `#prepSw` wandert dafür in `#rail`, darunter bleibt es bei den Reitern in der Kopfzeile. Die vier Modi im Code (22.12.) sind unverändert. Sind die Quellen verbunden, stehen sie unter den Playlists.
- **31.12.2026 – Neues Logo „j im w“ (Jamie: „sieht genauso aus wie das von Wispr Flow“).** Jamies j steckt im w von WAVR, der j-Punkt ist ein Cue im Grün von A. Quelle `src/logo.svg`, PNGs über `node src/icons.mjs`. Die Symbole haben eine Nummer in der Adresse (`?v=2`), weil Chrome das Symbol installierter Apps nur bei neuer Adresse tauscht. Ähnliche Marken sind nicht geprüft, das gehört vor einen Verkauf.
- **31.12.2026 – Klick auf die Cue-Felder in der Liste öffnet „Cues setzen“ (Jamie).** Vorher schaltete er alle Cues des Tracks aus, das passierte leicht aus Versehen. Der Klick ändert und spielt nichts (`openCues`). Ausschalten geht über den Schalter im Detail oder in der Leiste, mit ⇧/⌘ bleibt es Mehrfachauswahl.
- **28.12.2026 – Version und Update-Hinweis.** `build.py` schreibt Datum und Prüfsumme in `meta[name="wavr-build"]`, sichtbar im Hilfe-Menü. Die Seite darf selbst nichts laden (CSP), deshalb fragt sie den Service Worker (`{q:'neu',build}`); der vergleicht mit der eigenen Adresse und meldet nur eine andere Kennung.
- **28.12.2026 – Aktuelles Set als Liste (`state.cur === SETL`).** Kein zweiter Cue-Editor im Set-Planer: Die Track-Ansicht zeigt das Set in seiner Reihenfolge, dadurch funktionieren Filter, Mehrfachauswahl und Tasten wie überall.
- **28.12.2026 – Set-Export standardmäßig als eigene Datei (Jamie: „überschreibt immer eine XML“).** Einstellung `S.setFile` (`own`/`fix`). Preis: In rekordbox muss man bei einem neuen Set die importierte Bibliothek umstellen. Wer das nicht will, wählt im Dialog die feste Datei. Playlists exportieren weiter in die feste `WAVR.xml`.
- **22.12.2026 – Vier getrennte Modi statt eines Flows (Jamie: „Prep-Mode, Performance-Mode, Export-Mode und Master-Mode … alle von sich getrennt“).** Die Leiste (`#viewSw`) hat vier Modi: **Prep** (Reiter *Tracks* und *Set-Planer* oben in der Kopfzeile, `#prepSw`; Prep merkt sich den Reiter in `PREPV`), **Performance** (Decks), **Export** (eigene Seite `#expv` statt Menü in der Kopfzeile) und **Master** (Set Master). Intern bleiben die Ansichten `prep`/`plan`/`decks`/`master`, dazu `export`; `modeOf()` ordnet sie den Modi zu, `body.mode-*` steuert die Kopfzeile (Analysieren nur in Prep). Die Export-Seite wählt oben, *was* raus soll (Playlist/Auswahl oder Set, `EXP.scope`; aus dem Set-Planer kommend das Set), darunter die Ziele als Karten. Sie ruft dieselben Dialoge wie vorher auf, die Sicherheitsnetze sind unverändert. `setScope()` ersetzt die Prüfung `PLAN.on && PLAN.ids.length` beim Teilen. Der letzte Modus steht in `localStorage` (`wavr-mode`) und öffnet sich, sobald die Library geladen ist. Nächster Schritt: Performance-Anzeige fürs iPhone (eigenes Design, kein Nachbau eines CDJ-Displays). Stick lesen und FLX4 am iPhone gehen im Browser nicht (kein Ordnerzugriff, kein Web MIDI in Safari), nur in der nativen Hülle wie beim iPad.
- **22.12.2026 – Performance am Handy: Bühnenansicht und „Anzeige“.** Bis 760 px Breite und quer bis 500 px Höhe liegt `#decks` im Performance-Modus als Vollbild über allem (Kopfzeile, Tabs und Statuszeile weg, Safe Areas beachtet); zurück geht es über das Modus-Menü ☰ in der Deck-Leiste (`.dkmodes`, klickt die Modus-Knöpfe der Leiste). Hochkant zeigt WAVR ein Deck (`DK.one`, Umschalter 1/2, Wischen, Laden auf ein Deck zeigt dieses Deck), quer beide nebeneinander. `DK.disp` („Anzeige“, gespeichert in den Deck-Einstellungen) blendet Transport, Tempo und Mixer aus und zeigt beide Decks mit großen Zahlen: das Handy als Bildschirm, gespielt wird mit dem Controller. Das Design ist eigenes (Wellenform, Zahlen, Pads wie in der Deck-Ansicht am Rechner), kein Nachbau eines CDJ-Displays. Achtung: Das Attribut am Abschnitt heißt `data-show`, nicht `data-one`, sonst trifft `closest('[data-one]')` im Klick-Handler den ganzen Abschnitt.
- **22.12.2026 – Player-Bildschirm am Handy (Jamie: „nicht innovativ und sieht nicht aus wie auf einem CDJ“).** In der Bühnenansicht hat jedes Deck jetzt einen eigenen Bildschirm (`.ps` in `deckHtml`, gezeichnet in `drawScreen`) im Aufbau eines Club-Player-Displays: oben Decknummer, Titel, MASTER/SYNC und Key, in der Mitte die große mitlaufende Wellenform dieses Decks, darunter die Übersicht, unten Restzeit groß, Beat-Lampen, Tempo und BPM im Rahmen (orange beim Master-Deck), darunter die Hot-Cue-Pads. Schwarzer Hintergrund. Die gemeinsame Wellenform `#dkZoom` und die alten Kopf-/Zahlenzeilen sind dort ausgeblendet (am Rechner unverändert). Eigene Grafik, keine Logos oder Bildschirmkopie (Regel 5). Eigene Ideen: Countdown zum nächsten WAVR-Cue mit Namen in Takten.Beats („B Bass Swap in 14.1 Takten“), **Mixzonen** (Transition 1 D–F türkis, Mix-Out G–H orange) auf Wellenform und Übersicht, auch am Rechner, **Key-Ampel** (✓/≠ zum anderen Deck, über `matchScore`) und **Phasenanzeige** zwischen beiden Decks, wenn beide laufen.
- **22.12.2026 – Player-Bildschirm, zweite Runde (Jamie: „mach noch besser, orientier dich an den verlinkten Projekten“).** Gemeint sind die Projekte aus `VISION.md`/`LIZENZEN.md`, vor allem OpenDeck DJ / FreeDJ-3000 (github.com/audiodestrukt/freedj-3000), das den CDJ-3000-Bildschirm pixelgenau nachbaut. Es ist GPL-2.0, deshalb nur angesehen (README, Doku), kein Code und keine Grafik übernommen. Pixelgenau nachbauen wir bewusst nicht (Regel 5, App soll verkauft werden), sondern übernehmen die Anordnung: Kopfzeile mit Cover, Titel und Takten bis zum nächsten Cue, darüber das Partner-Deck als schmaler Streifen, Takt-Anzeige (4 Felder, Strich = Beat des anderen Decks), große Wellenform auf Schwarz mit Cue-Fahnen, Übersicht mit Cue-Buchstaben darüber, unten Deck-Nummer, Restzeit groß, Tempo mit Bereich, BPM im Rahmen (orange = Master), Key mit Ampel. Quer zeigt das Handy jetzt ein Deck als ganzen Bildschirm (wie ein Player) plus Partner-Streifen statt zwei kleiner Decks nebeneinander; hochkant mit „Anzeige“ beide Decks übereinander.

