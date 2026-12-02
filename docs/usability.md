# Usability-Durchlauf (P8)

Methode: Kernaufgaben aus drei Perspektiven durchgespielt (Skript `tests/ux-audit.mjs`), Screenshots Desktop 1440×900 und Mobil 390×844, automatische Prüfung mit axe-core (WCAG 2 A/AA + Best Practice). Vorher: `docs/screens/ux-vorher/`, nachher: `docs/screens/ux-nachher/`.

**Wichtig:** Das ist eine Experten-Begehung mit Personas, kein Test mit echten Menschen. Ein kurzer Test mit 3–5 echten DJs (je eine Person pro Persona) ist der nächste sinnvolle Schritt.

## Ergebnis axe-core

| Regel | vorher | nachher |
|---|---:|---:|
| Farbkontrast | 453 | 0 |
| Inhalte außerhalb von Landmarks | 40 | 0 |
| Formularfelder ohne Label | 12 | 0 |
| Auswahllisten ohne Namen | 12 | 0 |
| Dialoge ohne Namen | 10 | 0 |
| Keine Hauptüberschrift | 7 | 0 |
| Kein `main` | 4 | 0 |
| Falsche ARIA-Kinder | 4 | 0 |
| **Summe** | **542** | **0** |

## Was geändert wurde

- **„Nächster Schritt“-Leiste** über der Trackliste: zeigt die vier Schritte (Musik → Analysieren → Cues prüfen → Speichern), wo man steht, einen Satz Erklärung und **genau einen Hauptknopf** (plus höchstens eine Alternative). Ziel passt sich der DJ-Software an (rekordbox / Serato, gemerkt aus dem Tutorial).
- **Startseite:** dritter Weg „Musikordner (Serato / ohne rekordbox)“ auf Desktop, plus Satz „Welcher Weg?“.
- **Einfachere Sprache:** „Energy“ → „Energie“, „Verlauf“ mit Erklärung, „+ Cues“ → „Cues setzen“, „?“ bei Cues in der Tabellenkopfzeile.
- **Tutorials pro Bereich** (Tracks, Set-Planer, Set Master, Export), jederzeit über Hilfe-Menü oder „?“ startbar, je 3 Schritte.
- **Barrierefreiheit:** Kontrast angehoben (`--dim`, `--smoke`), Touch-Ziele ≥ 44 px auf Touch-Geräten, `prefers-reduced-motion`, Dialoge mit Namen, Schalter/Felder mit Labels, Landmarks und versteckte `h1`, Statusmeldungen als `role=status`.

## Reibungspunkte pro Persona

### Einsteiger (kein rekordbox-Wissen)
| # | Vorher | Nachher |
|---|---|---|
| 1 | Nach dem Laden unklar, was als Nächstes zu tun ist (Analysieren, Export, Profile gleich laut) | Leiste sagt den einen nächsten Schritt |
| 2 | „Energy“, „LUFS“, „Gain“, „Hot Cues“ ohne Erklärung | „Energie“; „?“ bei Key, LUFS, Gain und Cues |
| 3 | Tutorial nur am Anfang, danach schwer wiederzufinden | Bereichs-Tutorials im Hilfe-Menü und per „?“ |
| 4 | Graue Hilfetexte schwer lesbar | Kontrast AA |

### Serato-Nutzer
| # | Vorher | Nachher |
|---|---|---|
| 1 | Startseite spricht nur rekordbox an | eigener Startweg „Musikordner (Serato / ohne rekordbox)“ |
| 2 | Export-Ziel „rekordbox XML“ als Standard überall | Leiste nennt „Nach Serato“, wenn im Tutorial Serato gewählt |
| 3 | Unklar, dass Abschnitts-Cues in Serato nicht gehen | weiterhin nur im Export-Dialog erklärt (siehe offen) |

### Erfahrener rekordbox-DJ
| # | Vorher | Nachher |
|---|---|---|
| 1 | Will schnell durch: viele Klicks bis Export | Leiste: „Cues für alle einschalten“ → „In rekordbox speichern“ = 2 Klicks |
| 2 | Tastatur: Fokus teils unsichtbar in Dialogen | Fokusrahmen überall, Dialoge benannt |
| 3 | Leiste könnte stören | nimmt eine Zeile ein; Hinweise-Filter bleibt erreichbar |

## Offen / nicht gelöst

- LUFS, Gain und Key bleiben als Begriffe (rekordbox-Nutzer kennen sie), haben aber jetzt ein „?“ mit Ein-Satz-Erklärung in der Spaltenüberschrift.
- Die Leiste kann nicht ausgeblendet werden. Wenn erfahrene Nutzer sie als störend empfinden: Einstellung „Schritt-Leiste zeigen“.
- Echter Test mit Menschen steht aus (siehe oben).
- Screenreader nur automatisch geprüft (axe), nicht mit VoiceOver/NVDA durchgehört.
