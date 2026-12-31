# WAVR – Cue & Energy Lab

Kostenloses Browser-Tool zur Track-Vorbereitung für rekordbox (und Serato).

**Zurzeit nicht öffentlich.** Getestet wird über eine geschützte Testadresse und `WAVR.html` aus der CI, siehe `docs/TESTADRESSE.md`.

Läuft komplett lokal im Browser. Es wird nichts hochgeladen – die Seite ist per Content-Security-Policy so gesperrt, dass sie technisch keine Daten senden kann. Keine externen Schriften, kein Tracking, keine Abhängigkeiten.

## Was es macht

- **Demo ausprobieren:** sechs kleine Tracks, im Gerät erzeugt (keine fremde Musik, nichts wird geladen). Damit lässt sich alles testen, ohne eigene Library
- **Controller (Einstellungen → Controller):** DDJ-FLX4 oder jeden anderen MIDI-Controller verbinden und anlernen. Browser drehen wählt Tracks, Laden hört vor, Play, Cue und Pads springen auf die Hot Cues. Chrome am Rechner oder auf Android (Safari am iPad hat kein MIDI)
- **Decks (Performance-Modus):** zwei Decks im Stil moderner Club-Player: mitlaufende Waveforms, Sync, Keylock, Slip, Quantize, Hot-Cue-Pads (leeres Pad setzt einen Cue), Loops, Beat Jump. Mixer mit Auto-Gain, EQ, Filter, Crossfader, Limiter, Kopfhörer-Vorhören (4 Kanäle am Controller oder Split), Echo und Hall im Takt. Browser mit „Was passt“. Mix aufnehmen und direkt in Set Master öffnen. Latenz-Ausgleich für Bluetooth-Boxen: Wellenform, Zeit und Vorschau laufen mit dem Ton (der Abstand zwischen Knopfdruck und Ton bleibt). Mit Controller oder per Touch.
- **Cues kommen gleich mit:** nach der Analyse sind sie als Vorschlag an. Der Export zeigt vorher, was geschrieben wird. Pro Track oder Playlist lassen sie sich abschalten
- **Hot Cue A** auf dem ersten Downbeat, an dem der Kick durchgehend einsetzt, auf der Phrase
- **Hot Cue B** (Bass Swap): spätestens hier im Track sein, am ersten vollen Abschnitt nach A
- **Hot Cue D + F**: erste Transition, genau 16 Takte voller Groove bis zu einem Abschnittsende
- **Hot Cue G + H** (zweite Transition) als 32-Beat-Mix-Out-Fenster: H am echten Energieabfall (Outro, Breakdown oder Trackende), nie mitten in Break oder Fill
- **Highlight-Loops auf C und E** (frei, nur wenn du sie setzt): Hot Cue mit Loop, 4 bis 32 Beats, z. B. auf den Drops
- **Cues setzen:** Klick auf ein Cue-Feld A–H in der Trackliste öffnet den Track mit genau diesem Cue. Pads A–H auf die Welle ziehen, auch freie, oder beim Abspielen mit Shift+Buchstabe setzen. „Ab C weiter +16“ setzt den nächsten Cue 8, 16, 32 oder 64 Takte später, Taste `N` wiederholt das. C und E als Loop oder normaler Hot Cue. B, C, D, E, F lassen sich pro Track entfernen
- **Cues im Set:** im Set-Planer „Cues setzen“ öffnet das Set als Liste in seiner Reihenfolge. Über der Welle stehen der Track davor und danach, der Übergang lässt sich direkt anhören
- **Cues über Anker und Abstände:** jeder Cue kann an einem Anker hängen (Groove-Start, Drops, Breakdown, Outro-Start, letzter Downbeat, eigener Anker) oder an einem anderen Cue, mit Abstand in Beats. Anker verschieben zieht die Cues mit. Rezepte Lang, Standard, Kurz und Open Format, eigene Rezepte speichern, ein Rezept als Standard für alle Tracks, auch für mehrere Tracks auf einmal anwendbar
- **Cue-Paare koppeln:** im Anpassen-Bereich „A liegt 8/16/32 Takte vor B“ und „G liegt 8/16/32 Takte vor H“. Du setzt nur B bzw. H, der Partner wandert mit. Auch für alle markierten Tracks auf einmal
- **Mehrere Tracks auf einmal:** ab zwei markierten Tracks (⌘/Strg-Klick, Shift ↑↓, ⌘A) erscheint eine Leiste: Cues an/aus, Cues bestätigen, Grid korrigieren, Energie 1–5 (auch per Taste) oder zurück auf automatisch. Im Filter „Prüfen“ gibt es je Hinweis „… · alle n“. Bestätigen und Grid zeigen vorher die Liste der Tracks, alles geht mit ⌘Z zurück
- **Gain pro Track:** im Detail mit −/+ in 0,5-dB-Schritten, „Vorschlag“ (so laut wie der Schnitt der Playlist) oder für mehrere Tracks „Gain angleichen“. Wirkt beim Anhören in Prep und in Performance (hat dort Vorrang vor Auto-Gain) und steht im Kommentar („Gain +3 dB“). Die Audiodatei bleibt unverändert; rekordbox-XML und Stick haben kein Feld für Gain
- **Mein Cue-Stil** (Einstellungen): wo A liegt (Automatik, Groove-Start, erster Downbeat oder 8/16/32 Takte vor B), B auf dem ersten Drop oder gar nicht, G 8/16/32 Takte vor H, D/F an oder aus, Highlight-Loops an oder aus. Wird zum Standard-Rezept „Mein Cue-Stil“, eigene Regeln einzelner Tracks gehen vor
- **Emergency Loop** (optional, seit 20.12.2026 standardmäßig aus, Einstellungen → Erweitert) als Memory Loop hinter H: 16, 8 oder 4 Beats, die längste Länge, die nahtlos läuft. Auf dem Stick als **Active Loop** schaltbar
- **Library pflegen:** Farbe, Tags und Notiz pro Track (auch für mehrere auf einmal). Suche mit `#tag`, `bpm:120-126`, `key:8A`, `energie:3-5`, `farbe:rot`, `ist:doppelt`, `-wort`. Jede Suche lässt sich als **Smart Playlist** speichern, die sich von selbst füllt. Knopf „Duplikate“ zeigt doppelte Tracks
- **Set-Planer:** Reihenfolge nach Key (Camelot), Tempo und Energiekurve, mit Score und Begründung pro Übergang, Export als rekordbox-Playlist oder Serato-Crate
- **Ganze Playlist als Set:** „Set aus Playlist“ nimmt alle Tracks, ohne Dauer. Mehrfach-Sortierung nach Intensität, Genre, Tonart, BPM und Energie in frei wählbarer Rangfolge, mit Vorlagen („Immer härter“, „Genre-Blöcke“, „Tempo hoch“, „Harmonisch“) und ehrlichen Kennzahlen. Fixierte Tracks bleiben stehen
- **Set als eigene XML:** Jedes Set bekommt auf Wunsch seine eigene Datei, die feste `WAVR.xml` bleibt unberührt
- **Keys immer in Camelot** (8A, 11B), egal wie die Library sie schreibt (Am, A minor, A-Moll, Open Key). In der Datei bleibt die Schreibweise, wie sie war
- **Energie 1–5** als Rating (Tempo, Dichte, Drive, Bass, Höhen – unabhängig von der Master-Lautstärke), per Klick überschreibbar
- **Lautstärke (LUFS) & Gain-Empfehlung** relativ zur Playlist, Hinweise zu niedriger Bitrate und Übersteuerung
- **Mehrfach-Sortierung** nach Key (Camelot), BPM, Energie u. a. gleichzeitig
- **Export** nach rekordbox (XML) – als neue Playlist oder bestehende überschreiben – oder nach **Serato**: Crates plus **Hot Cues und Emergency Loop direkt in die MP3s** (als Kopie oder in die Originale, Ton bleibt bitgenau gleich; Chrome/Edge)
- **Quantize-Prüfung:** misst das rekordbox-Beatgrid am Audio (Versatz, Drift, Takt 1), mit Klick zum Anhören und optionaler Korrektur in der XML
- **Klarer Status pro Track:** Fertig, Quantize, Cues, Qualität oder Lautheit prüfen
- **Teilen:** Set oder Playlist als Link oder Datei, ohne Musik und ohne Server. Wer ihn öffnet, sieht, welche Tracks in der eigenen Library liegen, und kann passende Cues übernehmen
- **Set Master:** macht eine rekordbox-Aufnahme (WAV, optional CUE) fertig: misst Lautheit, True Peak und Übersteuerung, füllt Aussetzer mit einem Echo im Takt, gleicht Pegel an, begrenzt auf die Ziel-Lautheit und schreibt WAV, CUE, Tracklist und Report. Läuft blockweise im Web Worker, nichts wird hochgeladen
- **Übergänge anhören:** jeder Übergang im Set-Planer im Takt gemixt, Bass Swap auf B, Ausstieg auf H oder F, Lautheit angeglichen
- **Klang-Karte:** ähnlich klingende Tracks liegen beieinander (t-SNE auf den Fingerabdrücken der Analyse)
- **Offline:** als App installierbar (`pwa/`), Analyse auf allen Prozessorkernen
- **Als Mac-App:** eigenes Fenster und Dock-Symbol über „App installieren“, ohne App Store. Anleitung, auch zum Weitergeben: `docs/INSTALLIEREN.md`
- **Problemliste (CSV)** mit allem, was nicht automatisch ging, und was zu tun ist

## Zwei Wege rein

1. **rekordbox XML (empfohlen):** rekordbox → *Datei → Collection im xml-Format exportieren*, XML laden, Musikordner verbinden. Alle Wiedergabelisten sind drin. Eine XML mit nur einer Wiedergabeliste geht auch. m3u8 und txt reichen nicht: Dort fehlen Beatgrid und Cues. Neue Songs: erneut exportieren und laden, Bearbeitetes bleibt (erkannt an Dateiname und Größe).
2. **USB-Stick:** Stick, `PIONEER` oder `Contents` wählen (Chrome/Edge ohne „Hochladen“-Frage). Für den Rückweg nach rekordbox einmal die Collection-XML dazuladen: Die App ordnet jeden Track deiner Library zu, nur diese Pfade kommen in die Datei. So entstehen keine Duplikate.

## Sicherheitsnetz

- Vor dem Speichern zeigt eine **Vorschau** jede Änderung (neu / ersetzt / bleibt). Danach überschreibt die App immer **dieselbe XML-Datei** (Chrome/Edge).
- Jeder Pfad muss in der geladenen Collection stehen, und alle deine vorhandenen Cues müssen in der Datei sein – sonst bricht der Export ab.
- Jede Cue wird **geprüft** (im Track, A ≤ F < G, Loop mit Länge), die fertige XML wird noch einmal **selbst eingelesen und kontrolliert**.
- Tracks mit **unsicherer Erkennung** werden erst nach deiner Bestätigung (`C`) verändert.
- Tracks mit **Fehlern** (Datei fehlt, nicht lesbar, kein Beatgrid, zu lang) werden nie verändert.
- Vorhandene Hot Cues bleiben standardmäßig erhalten (Einstellungen → „Vorhandene Hot Cues überschreiben“ ersetzt sie auf allen Feldern A–H). WAVR kennt nur die Cues aus der geladenen XML: Cues, die du danach in rekordbox setzt, erst neu als XML exportieren und laden. Rückgängig mit `⌘Z`, Wiederholen mit `⇧⌘Z`.

**Trotzdem: vor jedem Import ein Backup der rekordbox-Library machen** und beim ersten Mal mit 2–3 Tracks testen.

## Hinweise

- Empfohlen: Chrome oder Edge am Desktop. Safari und Firefox gehen mit Einschränkungen (Datei von Hand ersetzen), am Handy lassen sich XML und einzelne Dateien laden.
- Die Energie-Bewertung ist eine Heuristik. Im Zweifel zählt dein Ohr – eigener Wert per Klick.
- **MP3-Versatz:** rekordbox zählt das Encoder-Delay mit, der Browser schneidet es ab (25 oder 51 ms). Die App misst den Versatz pro Track und rechnet ihn bei Analyse und Wiedergabe ein. Geschriebene Cues stehen immer in rekordbox-Zeit.
- **Cues direkt auf den Stick (Beta):** Export → „Cues direkt auf den Stick“ schreibt die vorbereiteten Cues in die Analyse-Dateien eines rekordbox-Sticks, für CDJs ohne Laptop. Gleiche Regeln wie beim XML-Export (eigene Cues bleiben), Vorschau pro Track, Sicherung auf dem Stick, Rücklesen, „Sicherung zurückspielen“. Noch nicht an echter Hardware geprüft.
- **Set auf den Stick (Beta):** Set-Planer → Exportieren → „Auf den Stick“ hängt das Set als neue Playlist an die `export.pdb` des Sticks (CDJ-3000 und älter) und, falls vorhanden, an die OneLibrary (`exportLibrary.db`, CDJ-3000X und neuer). Vorhandene Playlists bleiben unberührt, Vorschau zeigt fehlende Tracks, Sicherung und Rücklesen wie bei den Cues, scheitert eine Datei, kommen beide Originale zurück. Noch nicht an echter Hardware geprüft.
- **Zwei Libraries auf dem Stick:** rekordbox 7 schreibt neben der `export.pdb` auch die neue, verschlüsselte OneLibrary (`exportLibrary.db`). WAVR liest beim Laden eines Sticks beide und meldet, ob sie übereinstimmen. Beim Laden ändert sich auf dem Stick nichts; geschrieben wird nur über „Set auf den Stick“.
- **Active Loops:** Das rekordbox-XML hat dafür kein Feld. Auf dem Stick setzt die App die Markierung in den ANLZ-Dateien (mit Sicherung und Rücklesen), in der Sammlung schaltest du sie selbst.
- Serato-Cues: aktuell nur MP3. Vorhandene Serato-Cues bleiben erhalten (außer „überschreiben“ ist an). Bei MP3s kann es zwischen rekordbox und Serato einen minimalen Zeitversatz geben – beim ersten Mal einen Cue in Serato gegenprüfen.

## Entwicklung

Testen auf iPad, Handy und Rechner: `docs/TESTADRESSE.md` (geschützte Testadresse auf Cloudflare Pages, `WAVR.html` als Download aus der CI). Die alte Seite jamieriedel.com/JAILR-Prep/ ist abgeschaltet und bietet nur noch an, alte Daten als Sicherung zu speichern. `npm install` (einmalig), dann `python3 src/build.py`: esbuild bündelt `src/ui/app.js` und `src/core/` zu einem Skript, `build.py` baut daraus mit `src/app.html` nach `dist/index.html` und die Umzugsseite der alten Adresse nach `index.html`: bettet die Schrift ein und setzt den CSP-Hash des Skripts.
Tests: `npm test` (Unit-Tests in Node und E2E-Tests mit Playwright, siehe `tests/README.md`). Auf GitHub laufen sie bei jedem Push und Pull Request (`.github/workflows/test.yml`).
Schrift: Space Grotesk (SIL Open Font License).

Made by WAVR.
