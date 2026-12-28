# WAVR – Lizenzen und Abhängigkeiten

> Keine Rechtsberatung. Diese Datei ist eine Arbeitsliste. Vor einem kommerziellen Start (vor allem Closed Source) gehören Lizenzen, Marken und das Nachbauen der Formate auf den Tisch eines Anwalts für IT-Recht.

## Vier Arten, ein fremdes Projekt zu nutzen

1. **Inspiration:** Funktionen oder Bedienung anschauen. Unkritisch.
2. **Technische Referenz:** Formatbeschreibungen und Dokumentation lesen und danach selbst implementieren. In Ordnung, solange kein Code übernommen wird. Am besten aus offener Doku arbeiten (z. B. die Analyse von Deep Symmetry unter djl-analysis.deepsymmetry.org), nicht aus fremdem Quellcode.
3. **Eigene Implementierung nach Code-Lektüre:** Bei GPL-Code vermeiden. Wer GPL-Quellcode Zeile für Zeile „übersetzt“, übernimmt ihn rechtlich gesehen eventuell trotzdem.
4. **Integration:** Code oder Bibliothek wird Teil von WAVR. Dann gelten die Lizenzpflichten vollständig.

**Regel für Claude Code:** Jede neue Abhängigkeit, die in die App gelangt, bekommt hier vorher eine Zeile mit Lizenz, Art der Nutzung und Bewertung. Werkzeuge nur für Entwicklung und Tests (esbuild, Playwright, Vitest) kommen in die zweite Tabelle.

## Bewertung der Projekte aus der Vision

| Projekt | Lizenz | Was es ist | Bewertung für eine mögliche Closed-Source-App |
|---|---|---|---|
| FreeDJ-3000 / **OpenDeck DJ** (App Store) | GPL-2.0 (geprüft 07.12.2026, `COPYING`). Darin enthalten: Bungee (MPL-2.0), libusb (LGPL) | Rust, CDJ-artiger Player mit einem Deck, Pro DJ Link, Stems. Controller: allgemeines MIDI-Mapping, Pioneer-DDJ nicht genannt | **Nur Inspiration.** Code-Übernahme würde die ganze App unter die GPL stellen. Die App im Store ist genau dieser Code. |
| Open DJ (openwave-studio/opendj) | **GPL-2.0-or-later**, gebaute Apps GPL-3.0 (wegen Slint), mit Zusatzerlaubnis für App Stores (geprüft 07.12.2026; die Vision ging noch von Apache-2.0 aus, das stimmt nicht mehr) | Rust, 2 oder 4 Decks, Stems, Automix. Controller: Mixxx-Mappings plus eigene, nennt Pioneer DDJ | **Nur Inspiration.** Die App-Store-Erlaubnis gilt nur für ihren eigenen Code und macht ihn nicht frei für Closed Source. |
| OpenDJDecks (früher opendecks-session, nurkert) | GPL-3.0-or-later (geprüft 07.12.2026) | Rust, 2 bis 4 Decks, Controller-Mappings mit LEDs (laut README noch nicht alle an echter Hardware bestätigt), DMX | **Nur Inspiration.** |
| Mixxx | GPL-2.0 (geprüft 07.12.2026) | C++/Qt, die große freie DJ-Software, über 200 Controller-Mappings | **Nur Inspiration.** Auch die Mappings nicht kopieren. Sauberer Weg: Pioneers veröffentlichte MIDI-Listen plus eigener Mitschnitt. |
| libdjinterop | LGPL-3.0 | C++-Bibliothek, vor allem für das Engine-DJ-Format | Für rekordbox kaum nötig. Am iPad problematisch: LGPL verlangt, dass Nutzer die Bibliothek austauschen können, und das ist bei App-Store-Apps schwierig. **Nur Referenz.** |
| crate-digger | EPL-2.0 (laut Vision mit Alternativen) | Java, rekordbox-PDB/ANLZ, Kaitai-Struct-Beschreibungen | **Referenz.** EPL gilt pro Datei: Änderungen an deren Dateien müssten offengelegt werden. Eigene Implementierung nach den Strukturbeschreibungen ist der saubere Weg. |
| beat-link | EPL-2.0 | Java, Pro DJ Link | **Referenz** für Stufe 5. |
| pyrekordbox | MIT | Python, rekordbox-Datenbank, XML, ANLZ | Übernahme oder Portierung erlaubt mit Lizenzhinweis. Gute Referenz. |
| rekordcrate | MPL-2.0 (geprüft Dezember 2026) | Rust, liest Stick-Exporte (PDB, ANLZ, Settings, XML) | Kandidat, falls ein Rust-Kern kommt. MPL gilt pro Datei, also nutzbar in Closed Source, Änderungen an deren Dateien offenlegen. |
| rbox | **GPL-3.0** in neueren Versionen, ältere waren MIT (geprüft Dezember 2026) | Rust, rekordbox master.db, OneLibrary, ANLZ | **Neue Versionen nicht einbinden.** Nur Referenz, besonders für OneLibrary / Device Library Plus. |
| fragmede/rekordbox-pdb (+ Rust-Port rekordbox-pdb-rs) | **MIT** (geprüft 10.12.2026, `LICENSE`; eigenes Reverse Engineering, gegen crate-digger nur verglichen) | Python/Rust, `export.pdb` und `exportExt.pdb` lesen und schreiben, Editor ändert Sticks wie rekordbox selbst | **Genutzt.** Zwei echte rekordbox-Exporte als Testdaten in `tests/fixtures/third-party/rekordbox-pdb/` (mit `LICENSE`). Schreibregeln (Generation pro Tabelle, Indexseite einer leeren Tabelle) in `pdb-write.js` übernommen, Hinweis im Code. |
| johlrogge/cdj-media | **MIT** (geprüft 10.12.2026; laut README ausdrücklich ohne GPL-Code) | Rust, baut komplette Sticks (`export.pdb`, ANLZ, Artwork), am CDJ-2000 und CDJ-2000NXS geprüft | **Kandidat** für „neue Tracks auf den Stick“ (Stufe 3, später): ANLZ-Pfad-Hash, Waveforms. Übernahme erlaubt mit Lizenzhinweis. |
| M-Igashi/baken | **MIT** (geprüft 10.12.2026) | Rust, Stick-Export aus der rekordbox-XML, Lautheit, Sortierung | **Kandidat** für Stick-Export ohne rekordbox und für Set Master (True-Peak-Gain). |
, rbxport.com) | **GPL-2.0-or-later** (geprüft 09.12.2026, `LICENSE`) | Tauri/Rust, Library-Verwaltung und USB-Export ohne rekordbox: schreibt `export.pdb`, `exportExt.pdb`, `exportLibrary.db` und ANLZ, am CDJ-3000 geprüft | **Kein Code übernehmen.** Die Format-Doku (`docs/reference/usb-export-db.md`) ist die beste Referenz für Stufe 3; Formatfakten daraus nutzen wir mit eigener Implementierung, mit Quellenangabe in `ARCHITEKTUR.md`. |
| RX3 Prototype / rbpi4b (der „RX3-Emulator“) | MIT für die eigenen Skripte, Shims und Doku. Mitgeliefert: QEMU und Bibliotheken (GPL/LGPL) | Lädt beim ersten Start das offizielle XDJ-RX3-Update herunter, entpackt die Firmware, patcht das Pioneer-Programm `rbp` und lässt es in QEMU laufen. Dazu Shims für Bild, Touch, FLX4-MIDI und Audio | **Keine Grundlage für WAVR.** Das eigentliche Programm ist Pioneers proprietäres `rbp`. Das Projekt selbst weist auf mögliche EULA-Verstöße hin. Nichts davon kommt in die App, auch kein Nachbau seiner Oberfläche. **Nützlich als Referenz:** die FLX4-Belegung (`scripts/shims/map_flx4.c`, ein echter MIDI-Mitschnitt in `tests/midi_flx4.dump`) und die Audio-Erkenntnisse. Code daraus nur mit MIT-Hinweis übernehmen. Besser: eigenes Mapping aus Pioneers veröffentlichter MIDI-Liste plus eigenem Mitschnitt. |

## Später relevant (Stufe 4)

| Thema | Kandidat | Lizenz (bitte vor Nutzung prüfen) | Hinweis |
|---|---|---|---|
| Keylock / Time-Stretch | Rubber Band Library | GPL oder kommerzielle Lizenz | Für Closed Source eine Lizenz kaufen. |
| Keylock / Time-Stretch | SoundTouch | LGPL-2.1 | LGPL am iPad schwierig, siehe oben. |
| Keylock / Time-Stretch | Bungee | MPL-2.0 (laut FreeDJ-README, selbst prüfen) | **Kandidat.** MPL gilt pro Datei, also in Closed Source nutzbar. Änderungen an Bungee-Dateien offenlegen. Steckt auch in OpenDeck DJ. |

## Was schon in WAVR steckt

| Was | Lizenz | Hinweis |
|---|---|---|
| Space Grotesk (Schrift) | SIL Open Font License | Lizenztext liegt in `src/FONT-LICENSE-OFL.txt`. |
| pyrekordbox (Dylan Jones) | MIT | Nur ein Wert übernommen: das feste Passwort der OneLibrary (`exportLibrary.db`), verschleiert in `src/core/formats/onelibrary.js`. Kein Code übernommen. Lizenzhinweis steht seit 21.12.2026 in der App unter „Rechtliches“. |
| SQLCipher-Dateiformat (Zetetic) | BSD-3-Clause (Bibliothek) | Nicht eingebunden. `src/core/formats/sqlcipher.js` ist eine eigene Umsetzung des öffentlich beschriebenen Formats mit WebCrypto. |
| SQLite-Dateiformat | Public Domain | Nicht eingebunden. `src/core/formats/sqlite-read.js` und `sqlite-write.js` sind eigene Umsetzungen nach sqlite.org/fileformat2.html. |
| Capacitor (`@capacitor/core`, `@capacitor/cli`, `@capacitor/ios`, Ionic) | MIT | Hülle fürs iPad (ADR-001). **Vorerst nur im Spike** `spikes/ipad-capacitor`, nicht in der Web-App. Kommt es in die App, Lizenztext mitliefern. Das Swift-Plugin im Spike ist eigener Code und nutzt nur Apple-APIs. |

## Werkzeuge für Entwicklung und Tests (nicht in der App)

| Werkzeug | Lizenz |
|---|---|
| esbuild, bündelt die Module zu einem Skript (Werkzeug, landet nicht als Code in der App) | MIT |
| Playwright (`@playwright/test`), E2E-Tests | Apache-2.0 |
| Chromium (von Playwright geladen, nur zum Testen) | BSD-3-Clause und weitere |
| ffmpeg mit libmp3lame (optional, nur zum Erzeugen der MP3-Fixture, wird nicht mitgeliefert) | LGPL/GPL |
| GitHub Actions: `actions/checkout`, `actions/setup-node`, `actions/upload-artifact`, `actions/download-artifact` (nur CI) | MIT |
| Wrangler (Cloudflare, nur CI: lädt `dist/` auf die Testadresse, per `npx`, nicht in `package.json`) | MIT OR Apache-2.0 |

## Marken

„rekordbox“, „CDJ“, „XDJ“, „Pro DJ Link“, „Pioneer DJ“ und „AlphaTheta“ sind Marken von AlphaTheta. WAVR darf beschreiben, womit es zusammenarbeitet („liest rekordbox-USB-Sticks“), aber keine Logos zeigen und nicht den Eindruck erwecken, offiziell zu sein. Gleiches gilt für Serato. Wo genau die Grenze verläuft, klärt der Anwalt vor dem Start.

## Nachbauen von Formaten

Im EU-Recht ist Reverse Engineering zur Herstellung von Interoperabilität in engen Grenzen erlaubt. Die Bedingungen sind eng, deshalb auch hier: vor dem kommerziellen Start prüfen lassen. Bis dahin gilt: offene Dokumentation, eigene Messungen an eigenen Dateien, kein Code aus Firmware oder rekordbox.
