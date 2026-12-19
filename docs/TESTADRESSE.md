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

Nach jedem Merge auf `main` (und grünen Tests) lädt der Workflow `dist/` zu Cloudflare Pages hoch. Davor sitzt Cloudflare Access: Nur eingetragene E-Mail-Adressen kommen rein, per Code an die E-Mail. Beides ist im kostenlosen Tarif.

### Einmal einrichten (ca. 15 Minuten, nur du kannst das)

Reihenfolge ist wichtig: **erst den Login, dann die Secrets.** Sonst wäre die Seite ein paar Minuten offen. Die CI prüft nach jedem Hochladen, ob der Login davor sitzt, und wird rot, wenn nicht.

1. **Konto:** [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up), kostenlos.
2. **Login einrichten:** [one.dash.cloudflare.com](https://one.dash.cloudflare.com/) öffnen. Beim ersten Mal einen Teamnamen wählen (egal welchen) und den Free-Tarif. Cloudflare fragt dabei eventuell nach einem Zahlungsmittel, es kostet trotzdem 0 €.
   - Access → Applications → „Add an application“ → *Self-hosted*.
   - Name `WAVR`. Als Domains `wavr.pages.dev` **und** `*.wavr.pages.dev` eintragen (jede Veröffentlichung bekommt zusätzlich eine eigene Unteradresse, die sonst offen wäre).
   - Session Duration: 1 Monat, damit das iPad nicht ständig nach dem Code fragt.
   - Policy: Action *Allow*, Include → *Emails* → deine Adresse (und die von Testern). Login-Methode: *One-time PIN*.
3. **Manifest und Icons freigeben**, sonst kann Chrome die App nicht installieren (der Browser lädt sie ohne Login-Cookie): zweite Application, *Self-hosted*, Domain `wavr.pages.dev` mit den Pfaden `manifest.webmanifest`, `icon-192.png` und `icon-512.png`, Policy Action *Bypass*, Include *Everyone*. Die drei Dateien enthalten nur Name und Logo.
4. **Token:** [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens) → „Create Token“ → „Custom token“. Berechtigung: *Account* · *Cloudflare Pages* · *Edit*, nur dein Konto. Token kopieren.
5. **Account-ID:** steht im Dashboard rechts unter „Account details“ (oder in der Adresszeile nach `dash.cloudflare.com/`).
6. **In GitHub eintragen:** [Secrets des Repos](https://github.com/Jamieriedel/jailr-prep/settings/secrets/actions/new), zweimal „New repository secret“:
   - `CLOUDFLARE_API_TOKEN` = Token aus Schritt 4
   - `CLOUDFLARE_ACCOUNT_ID` = ID aus Schritt 5
7. **Starten:** [Workflow „Tests“](https://github.com/Jamieriedel/jailr-prep/actions/workflows/test.yml) → „Run workflow“ → Branch `main`. Nach ca. 3 Minuten ist die Testadresse da. Danach passiert das bei jedem Merge von selbst.

Ist `wavr.pages.dev` schon vergeben, hängt Cloudflare etwas an den Namen an (steht unter Workers & Pages → `wavr`). Dann die Domains in Schritt 2 und 3 anpassen. Wer einen anderen Projektnamen will: unter Settings → Secrets and variables → Actions → *Variables* `CLOUDFLARE_PAGES_PROJECT` setzen.

### So prüfst du es

- Im privaten Fenster `https://wavr.pages.dev` öffnen: Es muss die Cloudflare-Anmeldung kommen, nicht WAVR.
- Anmelden, WAVR startet. Am iPad: Teilen → „Zum Home-Bildschirm“, App öffnen, Flugmodus an, App neu starten: WAVR startet trotzdem.
- Android: Chrome bietet „App installieren“ an.

## Die alte Seite (abgeschaltet)

Die App unter `jamieriedel.com/JAILR-Prep/` ist seit dem 11.12.2026 weg (Repo `jamieriedel-website`). Die Daten von damals liegen aber noch im Browser jedes Geräts, das die Seite benutzt hat. Seit dem 19.12.2026 bietet `jamieriedel.com/JAILR-Prep/` an, sie als Sicherung zu speichern (`WAVR Sicherung (alte Seite).json`), die man in WAVR unter Einstellungen → Sicherung laden einspielt. Ohne alte Daten leitet die Seite zu `jamieriedel.com/links/#wavr` weiter. Dasselbe macht die Umzugsseite der GitHub-Pages-Adresse (`src/umzug.html`).

Achtung Safari (iPad, iPhone): Safari löscht Website-Daten von Seiten, die man 7 Tage nicht besucht hat. Was dort lag, ist eventuell schon weg. War die alte Seite auf dem Home-Bildschirm, gilt diese Regel nicht.

Datenschutz und Nutzungsbedingungen von WAVR liegen unter `jamieriedel.com/wavr/datenschutz.html` und `…/wavr/nutzungsbedingungen.html` (Repo `jamieriedel-website`).

Set-Links („Set teilen“) zeigen auf die Adresse, unter der WAVR gerade läuft. In `WAVR.html` (Datei) gibt es keine eigene Adresse, dort zeigt der Link auf `home` aus `src/config.json`.
