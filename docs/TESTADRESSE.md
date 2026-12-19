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

### Einmal einrichten

1. **Cloudflare-Konto** anlegen (kostenlos), dash.cloudflare.com.
2. **Account-ID** kopieren: im Dashboard rechts unter „Account details“ (oder in der Adresszeile nach `dash.cloudflare.com/`).
3. **API-Token** anlegen: Profil → „API Tokens“ → „Create Token“ → „Custom token“. Berechtigung: *Account* · *Cloudflare Pages* · *Edit*. Nur dein Konto auswählen. Token kopieren.
4. **In GitHub eintragen:** Repo → Settings → Secrets and variables → Actions → „New repository secret“:
   - `CLOUDFLARE_API_TOKEN` = Token aus Schritt 3
   - `CLOUDFLARE_ACCOUNT_ID` = ID aus Schritt 2
5. **Ersten Lauf starten:** den nächsten PR mergen oder in Actions den letzten Lauf auf `main` mit „Re-run all jobs“ neu starten. Der Workflow legt das Pages-Projekt `wavr` selbst an. Die Adresse steht danach unter Workers & Pages → `wavr`, meist `https://wavr.pages.dev` (ist der Name vergeben, hängt Cloudflare etwas an).
6. **Login davorsetzen**, sofort nach dem ersten Lauf: Dashboard → Zero Trust (beim ersten Mal den Free-Tarif wählen; Cloudflare fragt dabei eventuell nach einem Zahlungsmittel, es kostet trotzdem 0 €).
   - Access → Applications → „Add an application“ → *Self-hosted*.
   - Name `WAVR`, Domains: `wavr.pages.dev` **und** `*.wavr.pages.dev` (jede Veröffentlichung bekommt zusätzlich eine eigene Unteradresse, die sonst offen wäre).
   - Session Duration: 1 Monat, damit das iPad nicht ständig nach dem Code fragt.
   - Policy: Action *Allow*, Include → *Emails* → deine Adresse (und die von Testern).
   - Login-Methode: *One-time PIN*.
7. **Manifest und Icons freigeben**, sonst kann Chrome die App nicht installieren (der Browser lädt sie ohne Login-Cookie): zweite Application, *Self-hosted*, Domain `wavr.pages.dev` mit den Pfaden `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, Policy Action *Bypass*, Include *Everyone*. Die drei Dateien enthalten nichts außer Name und Logo.

Wer einen anderen Projektnamen will: in GitHub unter Settings → Secrets and variables → Actions → *Variables* `CLOUDFLARE_PAGES_PROJECT` setzen und die Domains in Schritt 6 und 7 anpassen.

### So prüfst du es

- Im privaten Fenster `https://wavr.pages.dev` öffnen: Es muss die Cloudflare-Anmeldung kommen, nicht WAVR.
- Anmelden, WAVR startet. Am iPad: Teilen → „Zum Home-Bildschirm“, App öffnen, Flugmodus an, App neu starten: WAVR startet trotzdem.
- Android: Chrome bietet „App installieren“ an.

## Die alte Seite abschalten

Die liegt im Repo `jamieriedel-website` (Ordner `JAILR-Prep/`), nicht hier. Vorher auf jedem Gerät, das sie benutzt, eine Sicherung exportieren. Danach den Ordner löschen oder durch eine kurze Seite ohne Link ersetzen. Wer die alte Seite als App installiert hat, behält die letzte Fassung offline, bis er sie löscht.
