#!/bin/bash
# Startet die gebaute Spike-App im iPad-Simulator, legt den Test-Stick in ihre Dokumente,
# lässt den automatischen Lauf durchlaufen, macht ein Bildschirmfoto und prüft das Ergebnis.
set -uo pipefail
cd "$(dirname "$0")/.."
BUNDLE=com.jamieriedel.wavrspike
OUT=ci-out; mkdir -p "$OUT"
APP=$(find build/Build/Products -path '*iphonesimulator*' -name App.app -maxdepth 3 | head -1)
[ -n "$APP" ] || { echo "App.app fehlt"; exit 1; }
UDID=$(xcrun simctl list devices available -j | python3 -c '
import json,sys,re
d=json.load(sys.stdin)["devices"]
ios=sorted([k for k in d if ".iOS-" in k], key=lambda k:[int(x) for x in re.findall(r"\d+",k.split("iOS-")[1])], reverse=True)
for k in ios:
  pads=[x for x in d[k] if x["name"].startswith("iPad")]
  if pads:
    pads.sort(key=lambda x:("Air" not in x["name"], x["name"]))
    print(pads[0]["udid"]); break')
[ -n "$UDID" ] || { echo "Kein iPad-Simulator"; xcrun simctl list devices available; exit 1; }
xcrun simctl list devices | grep "$UDID" | tee "$OUT/geraet.txt"
xcrun simctl boot "$UDID" 2>/dev/null; xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl install "$UDID" "$APP"
DATA=$(xcrun simctl get_app_container "$UDID" "$BUNDLE" data)
mkdir -p "$DATA/Documents" && cp -R ../../tests/fixtures/generated/stick/JAILRSTICK "$DATA/Documents/"
xcrun simctl launch --console-pty --terminate-running-process "$UDID" "$BUNDLE" > "$OUT/konsole.txt" 2>&1 &
LP=$!
RES="$DATA/Documents/spike-ergebnis.txt"
for i in $(seq 1 180); do grep -q 'SPIKE-ENDE' "$RES" 2>/dev/null && break; sleep 1; done
sleep 2
xcrun simctl io "$UDID" screenshot "$OUT/ipad.png" >/dev/null 2>&1
kill $LP 2>/dev/null; xcrun simctl terminate "$UDID" "$BUNDLE" 2>/dev/null
cp "$RES" "$OUT/ergebnis.txt" 2>/dev/null || touch "$OUT/ergebnis.txt"
# Kleines Bildschirmfoto als Base64 ins Log, damit man es auch ohne Artefakt-Download ansehen kann
if [ -f "$OUT/ipad.png" ]; then sips -Z 700 "$OUT/ipad.png" --out "$OUT/ipad-klein.png" >/dev/null 2>&1 && { echo "BILD-BEGINN"; base64 -i "$OUT/ipad-klein.png" | fold -w 200; echo "BILD-ENDE"; }; fi
echo "----- Ergebnis im Simulator -----"; cat "$OUT/ergebnis.txt"
ok=1
grep -q 'SPIKE-ENDE' "$OUT/ergebnis.txt" || { echo "Lauf nicht zu Ende (Konsole unten)"; ok=0; }
grep -q 'FEHLER' "$OUT/ergebnis.txt" && { echo "Fehler im Lauf"; ok=0; }
grep -Eq 'Stick gelesen: .* 3 Tracks' "$OUT/ergebnis.txt" || { echo "Stick nicht gelesen"; ok=0; }
grep -Eq '10\.000 Tracks: .* Prüfung 0 Fehler' "$OUT/ergebnis.txt" || { echo "10.000 Tracks nicht ok"; ok=0; }
if [ $ok = 0 ]; then echo "----- Konsole -----"; tail -80 "$OUT/konsole.txt"; ls -la "$DATA/Documents"; exit 1; fi
echo "Simulator-Test ok"
