# JAILR – Leitfaden für Claude Code

Diese Datei liest Claude Code bei jedem Start. Sie gilt für jede Session, egal mit welchem Account.

## Worum es geht

- **Heute:** JAILR Prep, eine Browser-App zur Track-Vorbereitung für rekordbox und Serato (Cues, Energie, Set-Planer, Set Master). Live unter https://jamieriedel.com/JAILR-Prep/ (laut README: Ordner `JAILR-Prep/` im Repo `jamieriedel-website`). Die alte GitHub-Pages-Adresse zeigt nur noch eine Umzugsseite.
- **Ziel:** die JAILR-Plattform mit Library, Prep, Play und Connect. Langfassung: `docs/VISION.md`.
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
5. **Keine Pioneer/AlphaTheta-Software.** Keine Firmware, keine Teile davon, keine Logos, kein 1:1-Nachbau ihrer Oberfläche. Formate nur über offene Dokumentation und eigene Messungen nachbauen. Der RX3-Prototyp (rbpi4b) ist nur Referenz für FLX4-MIDI und Audio, nie Grundlage (siehe `docs/LIZENZEN.md`).
6. **Funktionierendes nicht kaputt machen.** Vor einem Umbau gibt es einen Test, der das alte Verhalten festhält.

## Aufbau (Stand v4.0, Dezember 2026)

| Pfad | Inhalt |
|---|---|
| `src/src.html` | Die ganze App: HTML, CSS und **ein** `<script>`, ca. 2.900 Zeilen und 400 KB. Sehr lange Zeilen. |
| `src/build.py` | Baut `dist/index.html` (App) und `index.html` (Umzugsseite), bettet die Schrift ein, setzt `config.json` ein, berechnet den CSP-Hash, kopiert `pwa/` nach `dist/`. |
| `src/config.json` | Konto-API (leer = aus), Links zu Impressum und Rechtstexten |
| `src/umzug.html` | Umzugsseite für die alte Adresse |
| `pwa/` | Manifest, Service Worker, Icons (offline installierbar) |
| `server/` | Supabase-Schema und Anleitung fürs optionale Konto (EU, RLS) |

**Lies `src/src.html` nie komplett ein**, dafür ist die Datei zu groß. Such nach den Abschnittsmarken `/* ===== … ===== */` und lies gezielt:

utils · keys · settings & storage · state · import: rekordbox XML · import: rekordbox USB export (export.pdb + ANLZ) · music files · audio decoding · analysis · cue logic · track structure · beatgrid / quantize check · energy rating · manual edits + undo · quality / status · views · render · detail · playback · batch analysis · export plan / diff · export: Serato (inkl. ID3 GEOB „Serato Markers2“) · set planner · backup file · Set Master (WAV, True Peak, Echo-Fill, Pegel, CUE) · problem list (CSV) · modals · events

Speicher im Browser: IndexedDB `jailr-prep` (Version 3), Einstellungen in `localStorage` (`jailr-prep-settings`). Analyse und Set Master laufen in Web Workern.

## Befehle

```bash
python3 src/build.py                          # baut dist/ und index.html
python3 -m http.server -d dist 8000           # dann http://localhost:8000 in Chrome
```

Tests (einmalig vorher: `npm install` und `npx playwright install chromium`):

```bash
npm test                                      # E2E-Tests (Playwright): baut dist/, erzeugt Fixtures, ca. 1 Minute
JAILR_UPDATE_GOLDEN=1 npm test                # Golden Files neu schreiben – nur wenn sich die Ausgabe gewollt ändert
```

Fixtures und Golden Files: siehe `tests/README.md`. Ändert sich eine Golden File, gehört die Begründung in den PR.

## Fachwissen, das leicht kaputtgeht

- **MP3-Versatz:** rekordbox zählt das Encoder-Delay mit, der Browser schneidet es ab (25 oder 51 ms). Die App misst das pro Track. Geschriebene Cues stehen immer in rekordbox-Zeit.
- **Hot Cues:** A–H entsprechen `Num` 0–7 im rekordbox-XML. Memory Cues haben `Num="-1"`. Loops haben ein `End`.
- **Active Loop** gibt es im XML nicht. Nur auf dem Stick über die ANLZ-Dateien, immer mit Sicherung und Rücklesen.
- **Serato-Cues** werden nur in MP3s geschrieben, als ID3-GEOB. Der Ton bleibt bitgenau.
- **CSP:** `build.py` verlangt genau ein `<script>`-Tag und hasht dessen Inhalt. Wer Inline-Skripte oder `eval` einführt, macht die App kaputt.
- **Downloads:** Blob-URLs nicht früh freigeben (siehe Fix vom 20.11.2026), sonst meldet Chrome „Fehlgeschlagen“.
- **Plattform-Grenzen (geprüft Dezember 2026):** Safari auf iPad und iPhone hat weder `showDirectoryPicker` noch funktionierendes `webkitdirectory` und auch kein Web MIDI. Chrome auf Android hat beides.

## Fertig heißt

- `python3 src/build.py` läuft, die App startet ohne Konsolenfehler, CSP intakt.
- Tests grün (sobald es welche gibt). Neue Logik hat Tests.
- Betroffene Abläufe von Hand geprüft. Die Testanleitung für Jamie steht in der Antwort.
- README und `docs/` angepasst, falls sich Verhalten oder Plan geändert haben.
- Kleine Commits mit deutschen Commit-Messages. Ein Branch pro Thema, Merge über Pull Request. Nie auf `main` force-pushen.
