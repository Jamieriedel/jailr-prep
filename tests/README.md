# Tests und Fixtures

## Unit-Tests (Node)

```bash
npm run test:unit
```

Testen den Kern (`src/core`) direkt in Node, ohne Browser (`node --test`, keine Abhängigkeit). Die Klick-Tracks kommen aus demselben Generator wie die Fixtures, werden aber im Speicher erzeugt (22,05 kHz, schnell).

| Datei | Was |
|---|---|
| `core-no-dom.test.mjs` | Jede Datei in `src/core` lädt in Node und greift nicht auf `document`, `window`, `localStorage` usw. zu |
| `keys-util.test.mjs` | Tonarten (Camelot), kleine Hilfsfunktionen |
| `formats.test.mjs` | `export.pdb` und ANLZ lesen (Mini-Stick), kaputte Dateien werden abgelehnt, AIFF/AIFC, ID3-Cover |
| `serato-zip.test.mjs` | Serato-Crate und -Datenbank, Cues als „Serato Markers2“ in einer Mini-MP3 (Ton bitgenau, Tag erhalten), ZIP mit CRC |
| `setmaster.test.mjs` | Set Master in Node: WAV-Prüfungen, Lücke in der Fixture-Aufnahme, Rendern ergibt Byte für Byte dieselbe WAV wie im Browser |
| `platform.test.mjs` | Datei-Helfer der Plattform-Schicht gegen einen Ordner im Speicher; Wache, dass `src/ui` die Browser-APIs nicht direkt aufruft |
| `analysis-cues.test.mjs` | Analyse (Versatz, Lautheit, Fehlerfälle), Quantize-Prüfung (Grid 15 ms zu früh), Cue-Zeiten (gleiche Werte wie im Browser-Export), Einstellungen, Korrekturen von Hand, eigene Cues bleiben erhalten |

`npm test` startet erst die Unit-Tests, dann die E2E-Tests.

## E2E-Tests (Playwright)

```bash
npm install
npx playwright install chromium   # einmalig
npm run test:e2e
```

`playwright.config.js` baut `dist/` (über den Webserver), erzeugt die Fixtures und testet in Chromium gegen `http://127.0.0.1:8765/`. Die Dateidialoge des Systems werden im Test abgeschaltet, die App nimmt dann die Wege über `<input>` und Download (dieselben wie in Safari/Firefox).

| Test | Weg |
|---|---|
| `xml-roundtrip` | Collection laden → Musikordner → Analyse → Cues bestätigen (C) → rekordbox-XML |
| `usb` | Mini-Stick laden → Playlists/Grid/Cues prüfen → ohne Collection gesperrt → Collection dazu → XML mit Library-Pfaden. Golden Files `stick-load.json` und `stick-linked.json` halten jedes Feld jedes Stick-Tracks fest, vor und nach dem Verknüpfen |
| `exports` | Serato-ZIP, Problemliste (CSV), Set-Planer als rekordbox-Playlist und m3u8 |
| `mp3` | MP3-Encoder-Delay wird als Versatz erkannt, Grid gilt als richtig |
| `setmaster` | Aufnahme + CUE → Lücke gefunden → rendern → WAV, CUE, Report |
| `write-access` | mit Ordnerzugriff (Test-Attrappe): feste XML-Datei überschreiben, Serato-Cues in MP3 (Kopie und Original, Ton bitgenau), Active Loops (Sicherung, Abbruch bei geänderter Datei, Ein/Aus), Cues direkt auf den Stick (eigene Cues bleiben, nur Cue-Listen ändern sich, aktiver Loop bleibt aktiv, zweiter Lauf schreibt nichts, Sicherung zurückspielen, Abbruch bei geänderter Datei) |
| `app` | ein Skript, CSP, keine Requests nach draußen |
| `status` | Meldungen in der Statuszeile: liegt unter dem Inhalt, nur die neueste sichtbar, „Verlauf“ zeigt ältere, Klick daneben schließt |
| `demo` | „Demo ausprobieren“: sechs Tracks im Gerät erzeugt, geladen, analysiert, keine Anfrage nach draußen |
| `decks` | Deck-Modus mit der Demo: zwei Decks laden, Play, Sync (Tempo und Anzeige), Pad springt auf Hot Cue, Loop an/aus, Beat Jump, Controller (Play, Crossfader, Tempo-Fader), Laden auf laufendes Deck verweigert | Zweiter Test (Performance): Keylock, Hot Cue mit Shift+Pad setzen, „Was passt“ sortiert, Aufnahme mit Trackliste → Set Master.
| `controller` | simulierter DDJ-FLX4 über Web MIDI: verbinden, Vorlage bestätigen, Taste und 14-Bit-Fader anlernen, bleibt gespeichert, Browser/Laden/Play/Pad steuern die Demo; ohne Web MIDI klare Ansage |
| `cue-rules` | Cues über Anker und Abstände: Rezept wählen, Abstand ändern, Handkorrektur macht den Cue fest, „An Regel hängen“, Anker schieben, Undo, bleibt nach dem Neuladen; Highlight-Loops C und E im XML; Standard-Rezept, eigenes Rezept speichern und löschen |
| `storage` | Analysen und bestätigte Cues überleben ein Neuladen, Datenbank `jailr-prep` Version 3 mit denselben Bereichen wie v4.0 |
| `real-stick` | Jamies echte `export.pdb` gegen seine echte Collection: alle Tracks eindeutig zugeordnet, gleiche Länge. Dazu ein privater Schnappschuss (`tests/fixtures/private/real-stick-snapshot.json`, beim ersten Lauf geschrieben). Nur lokal |
| `screens` | Screenshots von Start, Tracks mit Detail und Set-Planer (Desktop 1440×900 und iPad quer 1194×834) und Set Master. Bilder in `tests/e2e/screens.spec.js-snapshots/`. Nur lokal, nicht in der CI (der GitHub-Runner rendert Schrift minimal anders). Gewollte Änderung am Aussehen: `npx playwright test screens --update-snapshots`, Bilder im PR zeigen |
| `set-sortieren` | Ganze Playlist ins Set, Mehrfach-Sortierung, Rückgängig, Neuladen, Export in genau dieser Reihenfolge als eigene Datei, Camelot-Anzeige. Mit Jamies echter, anonymisierter Collection |
| `xml-wechseln` | XML mit nur einer Wiedergabeliste, danach die nächste XML: offenes Set wird abgelegt, nichts geht verloren. m3u8/txt führen zu einer Erklärung |
| `cue-setzen` | Pads auf die Welle ziehen, nächster Cue nach N Takten, Entfernen, Doppelklick, C ohne Loop im Export, Set-Liste mit Track davor und danach, Klick auf die Cue-Felder der Liste |
| `mac` | Cue-Werkzeuge passen auf 13" und 14", App installieren, Manifest, ⌘-Tasten, Fenster ohne Titelleiste |
| `real-data` | Jamies anonymisierte Collection lädt vollständig und genau wie in v4.0 (Golden File `real-collection.json`: Grids, Cues, Playlists). Nur wenn `tests/fixtures/real/collection-anon.xml` da ist |

**Ordnerzugriff im Test:** `fake-fs.js` stellt `showDirectoryPicker`/`showSaveFilePicker` bereit und legt alles in einen Temp-Ordner. Im Test: `const fake = await installFakeFs(page, sandbox({...}))`, `openApp(page, { pickers: true })`, dann vor jedem Dialog `fake.pick('dir' | 'save', 'relativer/pfad')`. Danach prüft der Test die Bytes mit `fake.read(...)`. Nicht im Test: die echte Rückfrage von Chrome nach Schreibrechten.

**Golden Files** (`tests/e2e/golden/`) halten die Ausgaben des Stands vor dem Umbau fest (v4.0). Fehlt eine, schreibt der Test sie beim ersten Lauf. `JAILR_UPDATE_GOLDEN=1 npm test` schreibt alle neu, das ist nur richtig, wenn sich die Ausgabe gewollt ändert. Die Analyse-Ergebnisse hängen an der Chromium-Version (Resampling beim Dekodieren). Playwright pinnt sie, deshalb ist `@playwright/test` fest auf eine Version gesetzt.

Einen alten Stand testen: `dist/` selbst bauen und `JAILR_SKIP_BUILD=1 npm test`.

## Fixtures

```bash
node tests/fixtures/make-fixtures.mjs
```

Erzeugt alles nach `tests/fixtures/generated/` (in `.gitignore`, ca. 85 MB, dauert ein paar Sekunden). Wird nur neu gebaut, wenn sich Generator oder `spec.mjs` geändert haben. Es gibt **keine echte Musik** im Repo, nur Klick-Tracks aus Sinus und Rauschen.

| Was | Datei | Wozu |
|---|---|---|
| Klick-Tracks (WAV, 44,1 kHz, mono) | `music/*.wav` | bekanntes BPM, Downbeat, Abschnitte Intro → Groove → Break → Drop → Outro |
| Collection | `collection.xml` | 6 Tracks, Ordner + Playlists, vorhandene Cues, Sonderfälle |
| Mini-Stick | `stick/JAILRSTICK/` | `export.pdb` + `ANLZ0000.DAT/.EXT` + `Contents/`, drei Tracks, Ordner mit Playlist |
| Stick für Active Loops | `stick-active/JAILRSTICK/` | derselbe Stick ohne Audio, Track 1 mit Emergency Loop (aus), Track 3 mit Emergency Loop (schon an) |
| MP3 mit Encoder-Delay | `mp3/` | nur wenn `ffmpeg` mit libmp3lame installiert ist, sonst übersprungen |
| Set-Aufnahme | `recording/REC 2026-12-01.wav` + `.cue` | 45 s Stereo, eine Lücke von 1,2 s, leicht zu laut; für Set Master |
| Sollwerte | `manifest.json` | BPM, erster Downbeat, Größen |

Die Sonderfälle in `spec.mjs`:

- **101** sauberes Grid, keine Cues
- **102** rekordbox-Grid liegt 15 ms vor dem echten Beat → „Quantize prüfen“
- **103** eigene Cues (Hot Cue A und C, Memory Cue, Loop) → müssen im Export erhalten bleiben
- **104** kein Beatgrid → Fehler, wird nie verändert
- **105** Datei fehlt
- **106** Umlaute, Gedankenstrich und `&` im Titel und Dateinamen

Der Mini-Stick ist nach der offenen Formatbeschreibung von Deep Symmetry gebaut und mit dem Parser der App gegengeprüft. Er ist **kein** Ersatz für einen echten Stick: Seiten mit mehr als 16 Zeilen, mehrere Seiten pro Tabelle, `exportExt.pdb` und OneLibrary fehlen. Dafür braucht es einen echten Export (siehe `fixtures/real/README.md`).

## Echte Daten

Siehe `fixtures/real/README.md`. Anonymisieren:

```bash
node tests/fixtures/anonymize-xml.mjs "rekordbox.xml" tests/fixtures/real/collection-anon.xml
```
