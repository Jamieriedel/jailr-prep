# JAILR – Prompts für Claude Code

Zum Reinkopieren, der Reihe nach. Ein Prompt pro Session oder pro Schritt. Wenn eine Antwort nicht passt: nachfragen, nicht den nächsten Prompt schieben.

---

## 0. Startprompt für jede neue Session

```
Lies CLAUDE.md und docs/ROADMAP.md. Sag mir in 5 Zeilen:
1. Welche Stufe gerade dran ist
2. Was davon schon erledigt ist (prüf das im Code und in git log, nicht nur in den Docs)
3. Was du als Nächstes vorschlägst
Fang erst an, wenn ich Okay sage.
```

---

## Stufe 0 – Fundament

### 0.1 Bestandsaufnahme

```
Mach eine Bestandsaufnahme von src/ui/app.js, ohne die Datei komplett einzulesen
(Abschnittsmarken suchen, gezielt lesen). Schreib docs/BESTAND.md mit:
- jedem Abschnitt: Zeilenbereich, Aufgabe, wichtigste Funktionen, Abhängigkeiten zu anderen Abschnitten
- globalem State und wo er verändert wird
- allen Stellen mit DOM-Zugriff in eigentlich reiner Logik
- allen Browser-APIs, die am iPad fehlen (showDirectoryPicker, webkitdirectory, Web MIDI ...)
- Risiken für den Umbau
Noch nichts am Code ändern.
```

### 0.2 Sicherheitsnetz: Fixtures und E2E-Tests

```
Richte Playwright-Tests gegen den JETZIGEN Build ein (dist/index.html über einen
lokalen Server). Erzeuge synthetische Fixtures in tests/fixtures/:
- WAV/MP3-Klicktracks mit bekanntem BPM, Downbeat und Energieabfall
- passende kleine rekordbox-XML mit Playlists und vorhandenen Cues
- einen Mini-USB-Export (export.pdb + ANLZ), falls du ihn sauber erzeugen kannst,
  sonst sag mir, welche Dateien ich von meinem Stick liefern soll
Tests: XML laden → Musikordner → Analyse → Bestätigen → XML-Export (Inhalt prüfen),
Serato-ZIP, Problemliste, Set-Planer-Export, Set Master mit kurzer WAV.
Leg die exportierten Dateien als Referenz ab (Golden Files), damit wir nach dem Umbau
vergleichen können. Trag die Testbefehle in CLAUDE.md ein und die Werkzeuge in LIZENZEN.md.
```

### 0.3 Umbau in Module (mehrere Sessions)

```
Setze ADR-002 aus docs/ARCHITEKTUR.md um, aber nur diesen Schritt:
[z. B. „utils, keys und formats/rekordbox-xml“]
- Code in Module unter src/core verschieben, Verhalten nicht ändern
- esbuild bündelt zu einem Skript, build.py bleibt letzte Stufe (Inline + CSP-Hash)
- Unit-Tests für die verschobenen Funktionen in Node
- alle E2E-Tests und Golden Files müssen grün bleiben
Eigener Branch, kleiner PR. Zum Schluss: was ist umgezogen, was kommt als Nächstes.
```

Schritte in dieser Reihenfolge: utils/keys → Formate (XML, PDB, ANLZ, Serato, ID3, WAV, CUE, ZIP) → Analyse und Worker → Cues/Struktur/Energie/Quantize → Set-Planer und Set Master → State, Storage, Undo → Plattform-Schicht → UI.

### 0.4 CI

```
Richte GitHub Actions ein: bei Push und PR bauen, Unit- und E2E-Tests laufen lassen,
prüfen, dass dist/index.html genau ein <script> hat und die CSP connect-src 'none' enthält
(bei leerer config.json).
```

### 0.5 Abnahme

```
Prüfe die Abnahme von Stufe 0 aus docs/ROADMAP.md Punkt für Punkt und zeig mir die Belege.
Schreib mir eine Testanleitung für meinen normalen Ablauf mit echter Library.
Entscheide mit mir ADR-002 (JSDoc oder TypeScript) und trag es ein.
Wenn alles passt: „Jetzt dran“ in der ROADMAP auf Stufe 1 setzen.
```

---

## Stufe 1 – Rekordbox-Brücke

### 1.1 Was liegt auf meinem Stick?

```
Ich gebe dir einen Export meines rekordbox-Sticks (nur PIONEER-Ordner, ohne Musik)
und meine rekordbox-Version. Finde heraus, welche Formate drauf sind (export.pdb, ANLZ .DAT/.EXT/.2EX,
Device Library Plus / OneLibrary als SQLite) und was der bestehende Import davon schon liest.
Arbeite nach offener Doku (siehe LIZENZEN.md), nicht aus GPL-Code. Ergebnis als Abschnitt in docs/BESTAND.md.
```

### 1.2 Datenmodell

```
Entwirf ADR-003 aus docs/ARCHITEKTUR.md konkret: Typen, Schema-Version, Herkunft pro Wert,
stabile Track-IDs, Migration vom heutigen IndexedDB-Inhalt. Zeig mir den Entwurf, bevor du baust.
```

### 1.3 Adapter und Round-Trip

```
Baue die Import-Adapter (XML, PDB+ANLZ, OneLibrary falls vorhanden) auf das neue Modell um
und schreib Round-Trip-Tests: importieren → exportieren → vergleichen, null Verluste.
Nutze meine anonymisierte echte XML aus tests/fixtures/private/ (nicht committen, steht in .gitignore).
```

### 1.4 iPad-Spike

```
Spike für ADR-001 in einem eigenen Ordner (spikes/ipad-capacitor), noch nicht in die App:
- Capacitor-Hülle um dist/
- nativer Ordner-Picker für einen USB-Stick mit dauerhafter Berechtigung
- große Dateien lesen und eine MP3 abspielen
- Leistung mit 10.000 Tracks Metadaten
Schreib die Ergebnisse und deine Empfehlung in ADR-001. Sag mir genau, wie ich das auf
meinem iPad teste (Xcode-Schritte, Apple-Developer-Konto nötig?).
```

---

## Werkzeug-Prompts

### Review vor dem Merge

```
Review diesen Branch gegen CLAUDE.md: Library-Sicherheit, CSP, Lizenzen, Tests,
nichts Funktionierendes kaputt. Liste Probleme nach Schwere. Repariere nichts ohne mein Okay.
```

### Spike-Vorlage

```
Spike zu [Frage]. Max. [Zeit/Umfang]. Nur in spikes/[name], nichts in src/.
Ergebnis: Messwerte, was ging, was nicht, Empfehlung, offene Fragen.
Trag es in das passende ADR in docs/ARCHITEKTUR.md ein.
```

### Bug melden

```
Bug: [was ich gemacht habe] → [was passiert ist] → [was ich erwartet habe].
Browser/Gerät: [...]. Schreib zuerst einen Test, der den Fehler zeigt, dann fix ihn.
```
