# Rechtstexte – ENTWURF, von Jamie zu prüfen

Nichts hiervon ist live. Live sind weiterhin die geprüften Fassungen in `jamieriedel-website/JAILR-Prep/` und `/impressum.html`.
Gelb markiert = neu oder geändert. Das ist kein Rechtsrat.

## Was die App tut (Abgleich)
| Funktion | Live-Text deckt ab? | Entwurf |
|---|---|---|
| Alles lokal, CSP ohne Netzwerk | ja | unverändert |
| Teilen-Links (#-Teil) | ja | unverändert |
| PWA / Offline-Kopie | ja | unverändert |
| Set Master lokal | nur indirekt | Datenschutz Abschnitt 2 ergänzt |
| Set Master: Rechte an veröffentlichten Mixen | **nein** | Nutzungsbedingungen §5 neu |
| Problem melden (mailto, Inhalt der Mail, CSV) | nur „Kontakt“ allgemein | Datenschutz §6 neu |
| Riskante Schreibwege + Sicherungen auf dem Stick | **nein** | Nutzungsbedingungen §4 neu, Datenschutz §4 ergänzt |
| Gespeicherte Sprache, Sicherungsliste | nein | Datenschutz §4 ergänzt |
| hinoko als Anzeige | Datenschutz ja | Nutzungsbedingungen §7 neu; in der App jetzt sichtbares „Anzeige“-Label |
| Konten | nicht nötig, solange ausgeschaltet | – (eigene Texte liegen in `server/datenschutz-konto.html`, erst bei Aktivierung) |

## Englisch
`privacy.html`, `terms.html`: Übersetzungen der Entwürfe, mit Hinweis „Die deutsche Fassung ist maßgeblich“. Entscheiden: veröffentlichen oder nicht.

## Offene Punkte für dich
1. Impressum: TODO W-IdNr./USt-IdNr. (Kommentar in `src/legal/impressum.html`).
2. Impressum nennt „Jamie's Lens – Fotografie“ und gilt zugleich für JAILR Prep. Willst du das so (Bereiche getrennt halten)?
3. Support-Adresse für „Problem melden“ fehlt noch (`src/config.json` → `support`). Wenn es eine neue Adresse wird, Datenschutz-Kontakt ggf. anpassen.
4. rekordbox-Menünamen (deutsch) bitte einmal in deinem rekordbox gegenprüfen, v. a. „Datei → Library → Sichern“ und „Importierte Bibliothek“.

## Übernehmen
Nach Prüfung die Dateien nach `jamieriedel-website/JAILR-Prep/` kopieren (Banner und gelbe Markierung entfernen).
