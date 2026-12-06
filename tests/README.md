# Tests und Fixtures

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
