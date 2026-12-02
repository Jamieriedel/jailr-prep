# Abschluss: Prep-Funktionen à la djay Pro 6 (P1–P8)

Stand: Version 4.1, Branch `claude/intelligent-cannon-kzgebt`, live unter jamieriedel.com/JAILR-Prep. Alles läuft lokal im Browser, CSP bleibt `connect-src 'none'`.

## Blöcke

| Block | Was es kann | Sicherheit / korrigierbar |
|---|---|---|
| P1 Struktur | Abschnitte (Intro, Build-up, Drop, Break, Outro) in Liste und Detail, Klick hört an, Grenzen ziehen, Art ändern, optional als Memory Cues exportieren, Hörprobe-Report (CSV) | % pro Abschnitt; Drag, Auswahl, „zurück auf automatisch“ |
| P2 Key | eigene Key-Erkennung (Höhen + Bass getrennt), Key-Wechsel mit Takt, Ein-/Ausstiegs-Key, Hinweis bei Abweichung zu rekordbox | Sicherheit + Abweichung sichtbar; rekordbox-Key bleibt Standard |
| P3 Planer-Fundament | gemeinsame Kostenfunktion, Varianten, Verlauf, Regeln; alte Sets bleiben identisch | – |
| P4 Match / Filter | Suche über alle Playlists, Filter (BPM-Bereich, passender Key, Energie, Intro ≥ 32 Takte, Key-Wechsel), Merkliste, „Ähnliche Tracks“ mit Gewichten → Playlist/Set | Gewichte und Filter einstellbar |
| P5 Lernen | „Aus meinen Cues lernen“ → Regeln „Slot X = n Takte vor/nach Abschnitt Y“ mit Fallback, Regel-Editor, Anwendung im Export | Treffer-/Stützzahl je Regel; jede Regel abwählbar |
| P6 Planer-Abschnitte | Abschnitte, BPM-Kurve, Must-plays, Regeln im Set | – |
| P7 Übergänge | Länge aus dem Intro des nächsten Tracks in ganzen Phrasen, Einstieg auto/ab A/ab Anfang, Phrasen-Zähler beim Hören, Technik + Notiz pro Übergang, Platzhalter, „ab hier neu“, m3u8, druckbares Set-Sheet | alles pro Übergang überschreibbar |
| P8 UX | „Nächster Schritt“-Leiste mit einem Hauptknopf, Tutorials pro Bereich, dritter Startweg (Serato/ohne rekordbox), „?“ bei Fachbegriffen, Kontrast/Touch/Reduced Motion/Screenreader | siehe `docs/usability.md` |

## Tests

61 automatische Tests (Node + Playwright), alle grün lokal und in GitHub Actions. Barrierefreiheit (axe-core, 10 Bildschirme × Desktop/Mobil): 542 → 0 Verstöße.

## Messungen

**Nur synthetisch.** Deine echten Tracks waren nie verbunden (Ordnerliste blieb leer), daher gibt es keine Zahlen zu deinen Groove-Tracks.

| Messung | Ergebnis (synthetische Testtracks) |
|---|---|
| Struktur | Abschnittsgrenzen taktgenau getroffen (5/5 im Referenztrack) |
| Key | 9 von 12 exakt, die übrigen 3 nur Paralleltonart (Fehler „nah“), Key-Wechsel Fm → Bbm im erwarteten Takt-Fenster erkannt |
| Beat/Downbeat | ± 5 ms gegen bekanntes Grid |
| Gelernte Regeln | beide gesetzten Muster (C am ersten Drop, E 16 Takte vor Outro) als Regel erkannt und korrekt angewandt |

Synthetische Tracks sind einfacher als echte Musik. Echte Zahlen liefern die eingebauten Werkzeuge mit deinen Tracks: *Beat-Erkennung prüfen* (inkl. Key gegen rekordbox), *Hörprobe Struktur*, *Aus meinen Cues lernen*.

## Bewusst nicht gemacht

- **ML-Modell für Struktur:** braucht CSP `wasm-unsafe-eval` und einen Modell-Download; ohne deine Tracks nicht messbar, ob es besser ist. Heuristik stattdessen verbessert.
- **Vocal-Erkennung:** nicht umgesetzt; Filter „Vocals“ fehlt.
- **Abschnitts-Cues in Serato:** Format gibt das nicht her.

## Offen – Jamie entscheidet / prüft

1. Support-Adresse für „Problem melden“ (`src/config.json` → `support`), Knopf bleibt bis dahin versteckt.
2. Rechtstexte in `legal-entwurf/` (ENTWURF), Checkliste `PRUEFEN.md`; Impressum: W-IdNr. und Trennung Fotografie/JAILR.
3. Deutsche rekordbox-Menünamen in den Anleitungen gegen deine rekordbox-Version prüfen.
4. Key-Sicherheit kalibrieren, sobald echte Tracks verglichen sind.
5. ML-/CSP-Entscheidung (siehe oben).
6. Messung an deinen Groove-Tracks: Ordner in der Claude-App unter Einstellungen → Claude Code → Remote Control freigeben, dann neue Session.
7. Usability-Test mit 3–5 echten DJs (je Persona).
8. Lokaler Rest: Git-Worktree `/tmp/claude-0/old` in der Cloud-Session – irrelevant für dich, verschwindet mit dem Container.
