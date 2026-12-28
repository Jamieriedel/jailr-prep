# iPad-Spike (ADR-001)

Klärt eine Frage: **Trägt eine Capacitor-Hülle um die Web-App am iPad?** Gemeint sind:
- Stick über die Dateien-App wählen und den Zugriff dauerhaft behalten
- `export.pdb` und ANLZ mit dem WAVR-Kern lesen
- große Dateien schnell genug lesen
- Audio abspielen
- 10.000 Tracks im Speicher halten

Das ist **nicht die App**, nur eine Testseite. Fällt das Ergebnis gut aus, kommt die Hülle um die echte App (`dist/`).

## Was hier liegt

| Datei | Was |
|---|---|
| `www/index.html`, `src/spike.js` | Testseite mit 6 Knöpfen. Nutzt Stick-Adapter, Datenmodell und Speicher aus `src/core` bzw. `src/platform` |
| `ios-plugin/FolderAccessPlugin.swift` | Eigenes Plugin: Ordner wählen (`UIDocumentPicker`), Lesezeichen für dauerhaften Zugriff, Dateien lesen |
| `ios-plugin/SpikeViewController.swift` | Meldet das Plugin bei Capacitor an |
| `build.mjs` | Baut `www/spike.js` |
| `smoke.mjs` | Rauchtest am Desktop mit Attrappe statt iPad-Plugin (prüft nur den JavaScript-Teil) |

**Automatisch in GitHub (seit 07.12.2026):** Der Workflow „iPad-Hülle“ (`.github/workflows/ipad.yml`) baut die Hülle auf einem Mac in der Cloud für den iPad-Simulator, legt den Test-Stick in die Dokumente der App und lässt Stick lesen, Datei lesen, Abspielen und 10.000 Tracks von selbst laufen (`SPIKE_AUTO=1`, Plugin-Methode `useAppFolder`). Ergebnis im Log, Bildschirmfoto als Artefakt. Damit ist geprüft, dass Swift-Teil und Brücke funktionieren. Offen bleibt nur, was echte Hände und echte Hardware braucht: Stick über die Dateien-App wählen, Zugriff nach Neustart und nach Ab- und Anstecken, Tempo mit echtem USB-Stick, Ton aus dem Lautsprecher.

## Was du brauchst

- **Mac** mit **Xcode** (kostenlos im App Store) und **Node 24** (Capacitor 9 verlangt das)
- **iPad** plus Kabel, dazu deinen **rekordbox-Stick** (am iPad per USB-C oder Adapter)
- Eine **Apple-ID**. Ein kostenloses „Personal Team“ reicht, ein bezahltes Developer-Konto (99 €/Jahr) brauchst du für den Spike nicht. Einziger Haken: Die App läuft dann nur 7 Tage, danach einfach in Xcode nochmal ▶ drücken.

## Schritt für Schritt

**1. Code holen und bauen** (im Terminal auf dem Mac)

```bash
git clone https://github.com/jamieriedel/jailr-prep.git
```

```bash
cd jailr-prep && git checkout claude/stufe1-ipad-spike && npm install
```

```bash
cd spikes/ipad-capacitor && npm install
```

```bash
node build.mjs && npx cap add ios && npx cap open ios
```

Xcode öffnet sich jetzt mit dem Projekt „App“.

**2. Plugin in Xcode einfügen**
1. Links im Projektbaum Rechtsklick auf den gelben Ordner **App** (unter dem blauen „App“), dann **„Add Files to "App"…“**.
2. Die beiden Dateien aus `spikes/ipad-capacitor/ios-plugin/` wählen. Haken bei **„Copy items if needed“** und bei Target **App** setzen, dann **Add**.
3. **CapacitorView.swift** öffnen und `CAPBridgeViewController()` (die Zeile in `makeUIViewController`) durch `SpikeViewController()` ersetzen. (Ältere Capacitor-Vorlagen haben stattdessen ein Main.storyboard: dort beim Bridge View Controller im Identity Inspector Class `SpikeViewController`, Module `App`.)

Schritt 2 macht der Workflow in der CI automatisch: `ci/prepare-ios.rb`.

**3. Signieren**
1. In Xcode unter **Settings → Accounts** deine Apple-ID hinzufügen.
2. Links das blaue **App**-Projekt anklicken, dann Target **App → Signing & Capabilities**.
3. Bei **Team** dein „Personal Team“ wählen.
4. Meckert Xcode wegen der Bundle-ID: `com.jamieriedel.wavrspike` in etwas Eigenes ändern, z. B. mit deinem Namen dahinter.

**4. Aufs iPad**
1. iPad per Kabel anstecken und am iPad **„Vertrauen“** tippen.
2. Am iPad den Entwicklermodus einschalten: **Einstellungen → Datenschutz & Sicherheit → Entwicklermodus**. Das iPad startet dann neu.
3. In Xcode oben das iPad als Ziel wählen und **▶** drücken.
4. Beim ersten Start meldet das iPad „Nicht vertrauenswürdiger Entwickler“. Unter **Einstellungen → Allgemein → VPN & Geräteverwaltung** deine Apple-ID antippen und **Vertrauen** wählen. Dann die App erneut öffnen.

**5. Testen** (Stick am iPad anstecken)
1. **Stick wählen:** Die Dateien-App öffnet sich. Unter „Orte“ den Stick antippen und dort den obersten Ordner wählen, also den, in dem `PIONEER` und `Contents` liegen. Dann **Öffnen**.
2. **Stick lesen:** Liest Tracks, Playlists, Grids und Cues. Erwartet: 479 Tracks, 6 Playlists, 640 Einträge.
3. **Große Datei lesen:** misst das Lesetempo.
4. **MP3 abspielen:** spielt 8 Sekunden. Hörst du was?
5. **10.000 Tracks:** misst Datenmodell und Speicher.
6. **Nach Neustart:** App ganz schließen (vom unteren Rand hochwischen und wegschieben), neu öffnen, nur **6** tippen. Es darf kein Dialog kommen.
7. Zusatztest: Stick abziehen, wieder anstecken, nochmal **6**, dann **2**.
8. **Ergebnis kopieren** und mir schicken. Dazu in zwei Sätzen: Was ist dir aufgefallen, was hat gehakt?

**Etwas geändert?** Neu bauen und kopieren, dann in Xcode ▶:

```bash
node build.mjs && npx cap copy ios
```

## Worauf es ankommt (was ich aus deinem Ergebnis lese)

- **Bleibt der Zugriff nach Neustart und nach Ab- und Anstecken?** Wenn nicht, müsste man den Stick jedes Mal neu wählen. Das wäre lästig, aber kein Grund aufzugeben.
- **Lesetempo:** Die Daten gehen als Base64 über die Brücke von Capacitor, das ist der einfachste Weg. Liegt das Tempo deutlich unter ca. 20 MB/s, probieren wir den direkten Dateizugriff der WebView (`convertFileSrc`).
- **Dekodieren und Abspielen** in der WebView: Wie lange dauert ein ganzer Track?
- **10.000 Tracks:** Bleiben Bauen, Speichern und Lesen unter einer Sekunde?

Danach trage ich Ergebnis und Empfehlung in `docs/ARCHITEKTUR.md` (ADR-001) ein.
