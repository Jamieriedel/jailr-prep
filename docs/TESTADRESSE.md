# WAVR auf iPad, Handy und Rechner testen

Stand: 19.12.2026. Ersetzt die öffentliche Seite `jamieriedel.com/JAILR-Prep/`.

## Was wo geht

| Gerät | Weg | Was geht | Was nicht |
|---|---|---|---|
| Rechner (Chrome, Edge) | `WAVR.html` per Doppelklick, oder die Testadresse | alles: Ordner, Stick, Web MIDI, Set Master | – |
| Android (Chrome) | Testadresse, dann „Zum Startbildschirm“ | alles wie am Rechner, offline | – |
| iPad, iPhone (Safari) | Testadresse, dann Teilen → „Zum Home-Bildschirm“ | XML-Import, einzeln gewählte Musikdateien, Cues, Set-Planer, Decks ohne Controller, offline | Ordner, USB-Stick, FLX4 (geht nur mit der nativen Hülle, ADR-001) |

Die Einzeldatei läuft auf iPad und iPhone gar nicht (die Dateien-App führt kein JavaScript aus) und unter Android nicht zuverlässig.

**Daten hängen an der Adresse.** Handkorrekturen, Regeln und Sets liegen im Browser, getrennt pro Adresse. `WAVR.html`, die Testadresse und die alte Seite haben also jeweils ihren eigenen Stand. Umziehen: in der alten Adresse eine Sicherung exportieren, in der neuen laden.

## WAVR.html holen

Jeder Lauf des Workflows „Tests“ legt `WAVR.html` als Download ab (30 Tage): GitHub → Actions → Lauf anklicken → unten „Artifacts“ → `WAVR.html`. Das ZIP entpacken, Datei in Chrome öffnen.

## Testadresse: Cloudflare Pages mit Login

**Live seit 19.12.2026: https://wavr-35n.pages.dev** (`wavr.pages.dev` war vergeben, Cloudflare hat `-35n` angehängt).

Eingerichtet über den Cloudflare-Connector in Jamies Konto:
- Pages-Projekt `wavr` (Direkt-Upload, Produktionszweig `main`).
- Zero Trust: Team-Domain `wavr-test.cloudflareaccess.com`, Login per Code an die E-Mail (One-time PIN), Sitzung 1 Monat.
- Access-Application „WAVR Testadresse“ für `wavr-35n.pages.dev` und `*.wavr-35n.pages.dev`, Policy „WAVR: Jamie und Tester“ (Jamie plus freigeschaltete Tester, Adressen stehen nur in Cloudflare). Neue Tester: in Zero Trust → Access → Policies → „WAVR: Jamie und Tester“ die E-Mail-Adresse ergänzen.
- Ohne Login offen sind nur `manifest.webmanifest`, `icon-192.png` und `icon-512.png` (Browser laden sie ohne Cookie, sonst geht „Installieren“ nicht). Das `?v=2` hinter den Symbolen gehört nicht zum Pfad, die Freigabe gilt weiter.

### Neue Version hochladen

Heute von Hand aus einer Claude-Session (die Umgebung erlaubt `api.cloudflare.com`): über den Connector einen Token mit *Pages Write* und 1 Stunde Laufzeit anlegen, `python3 src/build.py`, dann `npx wrangler@4 pages deploy dist --project-name=wavr --branch=main`, Token danach löschen, mit `curl` prüfen, dass `/` und `/sw.js` mit 302 zum Login umleiten.

Seit 21.12.2026 automatisch bei jedem Merge: In GitHub sind die Secrets `CLOUDFLARE_API_TOKEN` (Token mit *Account · Cloudflare Pages · Edit*) und `CLOUDFLARE_ACCOUNT_ID` eingetragen. Der Job „testadresse“ im Workflow „Tests“ lädt dann hoch und prüft danach, dass ohne Login nichts zu sehen ist. Von Hand: Workflow „Tests“ → „Run workflow“ auf `main`.

### So prüfst du es

- Im privaten Fenster `https://wavr.pages.dev` öffnen: Es muss die Cloudflare-Anmeldung kommen, nicht WAVR.
- Anmelden, WAVR startet. Am iPad: Teilen → „Zum Home-Bildschirm“, App öffnen, Flugmodus an, App neu starten: WAVR startet trotzdem.
- Android: Chrome bietet „App installieren“ an.

## Die alte Seite (abgeschaltet)

Die App unter `jamieriedel.com/JAILR-Prep/` ist seit dem 11.12.2026 weg (Repo `jamieriedel-website`). Die Daten von damals liegen aber noch im Browser jedes Geräts, das die Seite benutzt hat. Seit dem 19.12.2026 bietet `jamieriedel.com/JAILR-Prep/` an, sie als Sicherung zu speichern (`WAVR Sicherung (alte Seite).json`), die man in WAVR unter Einstellungen → Sicherung laden einspielt. Ohne alte Daten leitet die Seite zu `jamieriedel.com/links/#wavr` weiter. Dasselbe macht die Umzugsseite der GitHub-Pages-Adresse (`src/umzug.html`).

Achtung Safari (iPad, iPhone): Safari löscht Website-Daten von Seiten, die man 7 Tage nicht besucht hat. Was dort lag, ist eventuell schon weg. War die alte Seite auf dem Home-Bildschirm, gilt diese Regel nicht.

Datenschutz und Nutzungsbedingungen von WAVR liegen unter `jamieriedel.com/wavr/datenschutz.html` und `…/wavr/nutzungsbedingungen.html` (Repo `jamieriedel-website`).

Set-Links („Set teilen“) zeigen auf die Adresse, unter der WAVR gerade läuft. In `WAVR.html` (Datei) gibt es keine eigene Adresse, dort zeigt der Link auf `home` aus `src/config.json`.
