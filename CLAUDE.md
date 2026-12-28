# WAVR – Leitfaden für Claude Code

Diese Datei liest Claude Code bei jedem Start. Sie gilt für jede Session, egal mit welchem Account.

## Worum es geht

- **Heute:** WAVR, eine Browser-App zur Track-Vorbereitung für rekordbox und Serato (Cues, Energie, Set-Planer, Set Master). Getestet wird über eine geschützte Testadresse (Cloudflare Pages mit Login) und `WAVR.html` aus der CI, siehe `docs/TESTADRESSE.md`. Die öffentliche Seite jamieriedel.com/JAILR-Prep/ wird abgeschaltet. Die alte GitHub-Pages-Adresse zeigt nur noch eine Umzugsseite.
- **Ziel:** die WAVR-Plattform mit Library, Prep, Play und Connect. Langfassung: `docs/VISION.md`.
- **Plan:** `docs/ROADMAP.md`. Oben steht **„Jetzt dran“**. Arbeite nur an dieser Stufe, außer Jamie sagt ausdrücklich etwas anderes.
- **Technische Entscheidungen:** `docs/ARCHITEKTUR.md`. Lizenzen: `docs/LIZENZEN.md`. Fertige Prompts: `docs/PROMPTS.md`.

## Zusammenarbeit mit Jamie

- Deutsch, locker, direkt. Kein Marketing-Sprech.
- Schritt für Schritt. Vor größeren Umbauten einen kurzen Plan zeigen und auf ein Okay warten. Kleine Fixes direkt machen.
- Ehrlich sein: Wenn eine Idee schlecht, zu groß oder riskant ist, sag es und schlag etwas Besseres vor.
- Jamie testet am Ende mit der echten Library, im Chrome und auf dem iPad. Jede Änderung endet mit einer kurzen Testanleitung („So prüfst du es“).
- Wenn sich eine Entscheidung ergibt, die den Plan ändert, trag sie in `docs/ARCHITEKTUR.md` oder `docs/ROADMAP.md` ein. Diese Dateien sind das Gedächtnis des Projekts.

## Regeln, die nicht verhandelbar sind

1. **Die Library des DJs ist heilig.** rekordbox-Library, USB-Stick und Musikdateien werden nie verändert ohne Vorschau, Backup und Rücklesen. Die bestehenden Sicherheitsnetze bleiben mindestens so streng: XML-Selbstprüfung, Bestätigung unsicherer Tracks, Pfadabgleich gegen die Collection, Abbruch wenn vorhandene Cues fehlen würden.
2. **Nichts verlässt das Gerät.** Die CSP sperrt Netzwerkzugriffe (`connect-src 'none'`). Die einzige Ausnahme ist die optionale Konto-API aus `src/config.json`. Keine externen Skripte, Schriften, CDNs oder Tracker.
3. **Kein Rewrite** ohne Entscheidung in `docs/ARCHITEKTUR.md`. Wir bauen auf dem bestehenden Code auf.
4. **Lizenzen zuerst.** Vor jeder neuen Abhängigkeit `docs/LIZENZEN.md` prüfen und ergänzen. Kein GPL-Code in die App.
5. **Kein Pioneer/AlphaTheta-Code in der App.** Keine Firmware, keine Teile davon, keine Grafiken, keine Logos, kein 1:1-Nachbau ihrer Oberfläche (Urheber- und Markenrecht, die App soll verkauft werden). Erlaubt seit 07.12.2026 (Jamie): ihre Software und Geräte als Messgerät nutzen, mitschneiden, was an MIDI, Audio und Dateien herauskommt, und daraus eigenen Code schreiben; Produktnamen beschreibend nennen. Details in `docs/ARCHITEKTUR.md`.
6. **Funktionierendes nicht kaputt machen.** Vor einem Umbau gibt es einen Test, der das alte Verhalten festhält.

## Aufbau (Stand v4.0, Umbau Stufe 0 läuft, Dezember 2026)

| Pfad | Inhalt |
|---|---|
| `src/app.html` | HTML und CSS der App, Platzhalter `__APP_JS__` für das gebündelte Skript |
| `src/core/` | Reiner Kern ohne DOM: `util`, `constants`, `keys`, `settings` (Einstellungen der Cue-Logik), `bytes`, `formats/` (rekordbox-PDB/ANLZ, AIFF, ID3, Serato, ZIP), `analysis/` (DSP, Grid, Kick, `analyzePcm`), `plan/` (Set-Planer: Übergänge bewerten, Set vorschlagen, Mehrfach-Sortierung), `cues/` (Struktur und Cues, Quantize-Prüfung, Slots und Prüfung vor dem Export), `master/` (Set Master: WAV lesen, Lautheit, True Peak, Lücken, Echo-Fill, Pegel, Limiter, WAV schreiben), `model/` (WAVR-Datenmodell v1 nach ADR-003: Aufbau, Prüfung, Migration), `adapters/` (rekordbox-XML ↔ Modell, Stick → Modell, Zuordnung Stick ↔ Collection und Set → Stick), `formats/xml.js` (eigener XML-Parser, ohne DOCTYPE), `formats/anlz-cues.js` (Cue-Listen in ANLZ-Dateien lesen und neu schreiben, Stufe 3), `formats/pdb-write.js` (Playlists an `export.pdb` anhängen, Stufe 3, Knopf „Set auf den Stick“ im Set-Planer, Beta), `formats/sqlcipher.js` + `sqlite-read.js` + `sqlite-write.js` + `onelibrary.js` (zweite Stick-Library `exportLibrary.db`: SQLCipher 4 mit WebCrypto, eigener SQLite-Leser und -Schreiber für Zeilen mit Indizes, Abgleich mit `export.pdb`, Playlists anhängen), `library/store.js` (Repository-Schnittstelle für den Speicher, ADR-004), `library/query.js` (Suchsprache, Smart Playlists, Duplikate). Läuft in Browser, Worker und Node, Unit-Tests in `tests/unit/`. |
| `src/ui/app.js` | Der Rest der App als **ein** großes Modul (ca. 2.400 Zeilen, sehr lange Zeilen): State, Speicher, Import, Ansichten, Cues, Set-Planer, Set Master, Exporte, Events. Wird Abschnitt für Abschnitt nach `src/core` und `src/ui` aufgeteilt. |
| `src/ui/decks.js` | Deck-Modus (Modus „Performance“, intern `decks`): eigenes Modul, bekommt die Helfer der App über `initDecks()`. Rechnung in `src/core/play/deck.js`, Audio-Engine in `src/core/play/engine.js` (läuft im AudioWorklet `src/workers/deck.worklet.js`, ADR-007), „Was passt“ in `src/core/play/match.js`, Controller-Mapping in `src/core/control/midi.js`. |
| `src/platform/` | Plattform-Schicht: Dateien (Ordner-/Speichern-Dialog, Rechte, Lesen/Schreiben, Download), Audio-Kontext, Teilen, Speicher (IndexedDB). Heute nur `web/`. Die App ruft diese Browser-APIs nie direkt auf. |
| `src/workers/` | Einstiege der Worker für Analyse und Set Master (je ein eigenes Bündel, als Text in die App gelegt) |
| `src/bundle.mjs` | esbuild: bündelt `src/ui/app.js` + Kern + beide Worker zu `build/app.js` |
| `src/build.py` | Ruft `bundle.mjs` auf, setzt das Bündel in `app.html` ein, bettet die Schrift ein, setzt `config.json` ein, berechnet den CSP-Hash, schreibt `dist/index.html` und `index.html` (Umzugsseite), kopiert `pwa/` nach `dist/`. |
| `src/config.json` | Konto-API (leer = aus), Links zu Impressum und Rechtstexten, `werbung` (Kaffee-Hinweis, beim Verkauf auf `false`) |
| `src/umzug.html` | Umzugsseite für die alte Adresse |
| `pwa/` | Manifest, Service Worker, Icons (offline installierbar) |
| `server/` | Supabase-Schema und Anleitung fürs optionale Konto (EU, RLS) |
| `tests/` | E2E (Playwright), Fixtures, Golden Files, siehe `tests/README.md` |

**Lies `src/ui/app.js` nie komplett ein**, dafür ist die Datei zu groß. Such nach den Abschnittsmarken `/* ===== … ===== */` und lies gezielt:

settings & storage · state · import: rekordbox XML · import: rekordbox USB export · music files · audio decoding · analysis (Worker-Pool) · cue logic · track structure · beatgrid / quantize check · energy rating · manual edits + undo · quality / status · views · render · detail · playback · batch analysis · export plan / diff · export: Serato (inkl. ID3 GEOB „Serato Markers2“) · set planner · backup file · Set Master (WAV, True Peak, Echo-Fill, Pegel, CUE) · problem list (CSV) · modals · events

Speicher im Browser: IndexedDB `jailr-prep` (Version 3), Einstellungen in `localStorage` (`jailr-prep-settings`). Analyse und Set Master laufen in Web Workern.

## Befehle

```bash
npm install                                   # einmalig: esbuild und Playwright (nur Entwicklung)
python3 src/build.py                          # bündelt mit esbuild, baut dist/ und index.html
python3 -m http.server -d dist 8000           # dann http://localhost:8000 in Chrome
```

Tests (einmalig vorher: `npm install` und `npx playwright install chromium`):

```bash
npm test                                      # Unit-Tests (Node) + E2E-Tests (Playwright), ca. 1–2 Minuten
npm run test:unit                             # nur der Kern in Node (src/core), ein paar Sekunden
JAILR_UPDATE_GOLDEN=1 npm test                # Golden Files neu schreiben – nur wenn sich die Ausgabe gewollt ändert
```

Fixtures und Golden Files: siehe `tests/README.md`. Ändert sich eine Golden File, gehört die Begründung in den PR.

## Fachwissen, das leicht kaputtgeht

- **MP3-Versatz:** rekordbox zählt das Encoder-Delay mit, der Browser schneidet es ab (25 oder 51 ms). Die App misst das pro Track. Geschriebene Cues stehen immer in rekordbox-Zeit.
- **Hot Cues:** A–H entsprechen `Num` 0–7 im rekordbox-XML. Memory Cues haben `Num="-1"`. Loops haben ein `End`.
- **Emergency Loop:** nur mit Einstellung `writeLoop` (Standard aus seit 20.12.2026, Jamies Wunsch nach dem ersten Auflegen). Ist sie aus, entfernt der Export den alten eigenen Loop (XML, Stick, Serato), fremde Loops bleiben.
- **Ladepunkt:** rekordbox und die Player laden einen Track auf den ersten Memory Cue. Deshalb schreibt der Export (auch neben dem Emergency Loop) einen Memory Cue „Load Start“ auf die Position von A (`loadAt` in `src/core/cues/plan.js`), außer der Track hat schon einen eigenen Memory Cue davor. Ohne ihn springt der Track beim Laden ans Ende (Fehler vom 19.12.2026).
- **Active Loop** gibt es im XML nicht. Nur auf dem Stick über die ANLZ-Dateien, immer mit Sicherung und Rücklesen.
- **Serato-Cues** werden nur in MP3s geschrieben, als ID3-GEOB. Der Ton bleibt bitgenau.
- **CSP:** `build.py` verlangt genau ein `<script>`-Tag und hasht dessen Inhalt. Wer Inline-Skripte oder `eval` einführt, macht die App kaputt. `script-src` hat zusätzlich `'strict-dynamic'`, damit das Deck-Worklet als Blob laden darf (ADR-007).
- **Worker:** Analyse und Set Master sind eigene esbuild-Bündel (`virtual:analysis-worker`, `virtual:master-worker`, Einstiege in `src/workers/`), die als Text in die App kommen und als Blob starten. Kein Code mehr per `toString()` oder aus `document.scripts` in einen Worker legen.
- **Module:** Alles in `src/core` kommt ohne DOM, `window`, `localStorage` und globale Einstellungen aus. Was die Logik an Einstellungen braucht, bekommt sie als Parameter (Beispiel: `analyzePcm(t, buf, {maxMin})`).
- **Plattform-Schicht:** Dateidialoge, `createWritable`, Zugriffsrechte, `AudioContext`, Teilen und `indexedDB` nur über `src/platform` (ein Unit-Test prüft das). Von Ordner- und Datei-Handles nur den Teil nutzen, der in `src/platform/index.js` steht – den kann später auch die iPad-Hülle liefern.
- **Downloads:** Blob-URLs nicht früh freigeben (siehe Fix vom 20.11.2026), sonst meldet Chrome „Fehlgeschlagen“.
- **Namen in `app.js`:** Das Modul hat viele kurze globale Namen (`HL` = Hinweis-Texte, `S`, `T1` …). Vor einem neuen Import oder einer neuen Konstante nach dem Namen greppen. esbuild meldet doppelte Namen, aber erst beim Bauen.
- **`t.manual`:** `E` ist die eigene Energie-Bewertung, `ph` die Grid-Phase, zu der die Positionen gehören. Cue-Slots C und E heißen intern deshalb `H1`/`H2`. `off` sind pro Track entfernte Cues, `H1B`/`H2B` = 0 heißt C bzw. E ohne Loop. Neue Felder in `t.manual` brauchen eine Prüfung in `okManual` (Sicherung, Abgleich), sonst gehen sie beim Laden einer Sicherung verloren.
- **Dialoge (`openModal`):** Pro Art gibt es genau einen `m.onclick`. Eine zweite Zuweisung weiter unten überschreibt die erste still. Bestehenden Handler erweitern.
- **Cue-Regeln:** Reihenfolge Handkorrektur (fest) → Regel des Tracks → Standard-Rezept → Automatik (`src/core/cues/anchors.js`). Ohne Regeln muss exakt die Automatik herauskommen; das halten die Golden Files fest.
- **Plattform-Grenzen (geprüft Dezember 2026):** Safari auf iPad und iPhone hat weder `showDirectoryPicker` noch funktionierendes `webkitdirectory` und auch kein Web MIDI. Chrome auf Android hat beides.

## Fertig heißt

- `python3 src/build.py` läuft, die App startet ohne Konsolenfehler, CSP intakt.
- Tests grün, lokal (`npm test`) und in der CI auf GitHub (Workflow „Tests“). Neue Logik hat Tests.
- Betroffene Abläufe von Hand geprüft. Die Testanleitung für Jamie steht in der Antwort.
- README und `docs/` angepasst, falls sich Verhalten oder Plan geändert haben.
- Kleine Commits mit deutschen Commit-Messages. Ein Branch pro Thema, Merge über Pull Request. Nie auf `main` force-pushen.
