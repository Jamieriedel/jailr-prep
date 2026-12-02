# Plan v5 – von „funktioniert“ zu „angenehm und schnell“

Grundlage: Jamies erster Test mit der eigenen, kompletten Collection (Dezember 2026). Die Analyse selbst funktioniert. Probleme gibt es bei Bedienung, Effizienz, Export und Stabilität.

Reihenfolge = Priorität. Jeder Block wird einzeln getestet, committed und deployt.

---

## V1 Stabilität mit großer Collection (zuerst, sonst ist alles andere egal)

**Befund (Vermutung, nicht bewiesen – es gibt keine Absturz-Logs):**
- Analyse läuft mit bis zu 7 Tracks parallel. Jeder Track wird erst voll dekodiert (ein 8-Minuten-Track sind ~170 MB im Speicher), danach heruntergerechnet. 7 parallel = über 1 GB → der Browser-Tab stürzt ab.
- Die komplette XML liegt doppelt im Speicher (Text + DOM), seit v4.1 zusätzlich als Kopie in IndexedDB.

**Umsetzung:**
- Test mit synthetischer Collection in Jamie-Größe (10.000 Tracks, 30 Playlists) und langen Tracks (10 min), Speicher messen.
- Parallelität nach Speicher statt nach CPU-Kernen: Standard 2, nie mehr als 3; lange Tracks einzeln.
- XML nach dem Einlesen nicht als DOM behalten, nur das Nötige; beim Export gezielt neu aufbauen.
- Analyse übersteht Abstürze: Fortschritt wird pro Track gespeichert (ist schon so), nach Neuladen „Analyse fortsetzen (noch 312 Tracks)“.
- Absturz-Erkennung: Wenn die Seite beim letzten Mal nicht sauber beendet wurde, beim Start fragen „Beim letzten Mal ist etwas schiefgegangen – Bericht ansehen?“ (lokal, nichts wird gesendet).

**Fertig, wenn:** 10.000-Track-XML lädt in < 10 s, Analyse von 500 Tracks läuft ohne Absturz durch, Speicher bleibt unter 1,5 GB.

## V2 Export: selbst entscheiden, was wohin geht

**Befund:** Die App schreibt bewusst immer in dieselbe Datei (für den rekordbox-Import gedacht). Für „nur dieses Set“ ist das falsch.

**Umsetzung – ein Export-Dialog mit drei klaren Wahlen:**
1. **Was?** Ganze Collection · diese Playlist · Auswahl · dieses Set (aus dem Planer)
2. **Wohin?** Meine rekordbox-Datei (überschreiben) · **neue Datei** (Name vorgeschlagen, z. B. `Set Freitag 2026-12-05.xml`)
3. **Was ändern?** Cues · Energie als Rating · Kommentar · Farbe – je ein Schalter, mit Vorschau „143 Tracks bekommen neue Cues, 12 ein neues Rating“

- Aus dem Set-Planer: „Set exportieren“ erzeugt immer eine eigene Datei mit einer Playlist in Set-Reihenfolge, die Collection bleibt unberührt.
- Die letzte Wahl wird gemerkt.

## V3 Geführter Ablauf und Bedienung

**Befund:** Buttons gesucht, Panels nicht wieder zu bekommen, zu viele Möglichkeiten gleichzeitig.

**Umsetzung:**
- **Drei Bereiche statt vieler Knöpfe:** 1 Vorbereiten · 2 Set bauen · 3 Exportieren – als feste Schritt-Navigation oben, jeweils mit nur den Werkzeugen dieses Schritts.
- **Erster Start = Assistent:** DJ-Programm wählen → Library laden → Musik verbinden → Playlist wählen → analysieren → Ergebnis. Jeder Schritt ein Bildschirm, ein Knopf, „Überspringen“ möglich.
- **Detail-Panel:** klarer Schließen-Knopf, Esc schließt, Klick daneben schließt, auf dem Handy nach unten wischen. Player wird zur schmalen Leiste, die man einklappen kann.
- **Weniger sichtbar, mehr bei Bedarf:** Erweiterte Funktionen (Profile, Regeln, Hörprobe, Beat-Vergleich) in „Mehr“ – Standard ist die einfache Ansicht.
- **Tastatur-Effizienz:** Pfeile hoch/runter = nächster Track, Leertaste = abspielen, 1–5 = Energie setzen, Q = Grid übernehmen, Enter = Cues bestätigen und weiter. Kurzübersicht mit „?“.
- **Klick-Messung:** Kernaufgaben (Playlist vorbereiten und exportieren, Set bauen und exportieren) vorher und nachher in Klicks und Zeit messen und dokumentieren.

## V4 Bulk-Bearbeitung

- Mehrfachauswahl wird zur Hauptsache: Checkboxen, Shift-Klick, „alle mit Hinweis X auswählen“.
- **Leiste für die Auswahl:** Cues an/aus · erkanntes Grid übernehmen (Quantize-Fix) · Energie setzen · Key aus JAILR übernehmen · Farbe · zur Playlist/Merkliste.
- Bei jedem Hinweis-Filter (z. B. „Quantize prüfen: 37“) direkt ein Knopf „Für alle 37 übernehmen“ – mit Vorschau und Rückgängig.

## V5 Energie als Rating – sichtbar und verlässlich

**Befund:** Das gibt es schon (Einstellung „Energie als Rating (1–5 ★) schreiben“, standardmäßig an). Offenbar nicht erkennbar – oder rekordbox übernimmt das Rating beim Import nicht für Tracks, die schon in der Collection sind. **Muss Jamie in rekordbox prüfen** (siehe unten).

**Umsetzung:**
- Im Export-Dialog sichtbar: „Energie → Sterne“ mit Zuordnung (z. B. 1★ = ruhig … 5★ = Peak) und Vorschau.
- Eigene Schwellen einstellbar (falls die Verteilung bei Jamies Groove-Musik zu eng ist).
- Anleitung für den rekordbox-Import an genau der Stelle, an der das Rating übernommen werden muss.

## V6 Set-Planer: Kontrolle statt Vorgaukeln

**Befund:** Die Kurve „Peak-Time“ hat absichtlich kleine Dips (4,7 → 4,4). Die Energie ist ein Ziel, keine Grenze – darum rutscht ein „Brecher“ durch.

**Umsetzung:**
- **Modus „Energie nie runter“** (Standard für Warm-up und Peak): harte Regel, kein Track darf mehr als X unter dem vorigen liegen (X einstellbar, Standard 0). Zusätzlich „gleichbleibend“ (±0,5).
- **Selbst bauen als gleichwertiger Weg:** Leeres Set, Tracks per Drag aus der Library; die App schlägt nur den jeweils nächsten Track vor (5 Kandidaten mit Begründung), statt alles zu füllen.
- **Pro Position sperren, tauschen, Alternativen zeigen** (gibt es teilweise – wird prominenter).
- **Energie-Verlauf als Kurve über dem Set** mit markierten Brüchen; Klick auf einen Bruch zeigt bessere Kandidaten.

## V7 „Neu hinzugefügt“ zuerst

**Befund:** Das Hinzufüge-Datum (`DateAdded` in der rekordbox-XML) wird bisher gar nicht eingelesen.

**Umsetzung:**
- DateAdded einlesen, Spalte „Hinzugefügt“, Sortierung und Filter („letzte 30 Tage“).
- Set-Planer: Schalter „Neue Tracks bevorzugen“ (Gewicht einstellbar) und Filter „nur Tracks der letzten X Wochen“.
- Bei Ordner/Stick ohne XML: Dateidatum als Ersatz (gekennzeichnet).

## V8 Qualität: verständlich statt kryptisch

**Befund:** „Qualität prüfen“ heißt heute: niedrige Bitrate oder auffälliger Frequenzgang (z. B. abgeschnittene Höhen = hochgerechnete MP3). Es fehlt, was man tun soll.

**Umsetzung:**
- Klartext pro Track: „Echte Qualität ca. 128 kbps (Höhen enden bei 16 kHz), Datei gibt sich als 320 kbps aus.“ mit Spektrum-Bild.
- Drei Stufen: OK · Hörbar schlechter auf großer Anlage · Ersetzen.
- Aktion: „Liste der zu ersetzenden Tracks“ (CSV / Merkliste) zum Neukaufen.

## V9 Gain anpassen (Premium, mit Einschränkung)

**Fakt:** rekordbox liest über die XML keinen Gain-Wert ein, und rekordbox nutzt seinen eigenen Auto-Gain. Die Audiodatei selbst zu ändern bedeutet bei MP3/AAC Neukodierung = Qualitätsverlust.

**Möglich:**
- **Gain-Liste:** pro Track „+2,5 dB“ in den Kommentar schreiben (in rekordbox sichtbar), Sortierung nach Lautheit.
- **Lautheits-angeglichene Kopien** nur für WAV/AIFF (verlustfrei), als neue Dateien, Original bleibt.
- Bei MP3: nicht anfassen, nur Hinweis.

---

## Was Jamie prüfen / beantworten muss

1. **Rating:** Nach einem Export in rekordbox einen Track ansehen, der schon vorher in der Collection war – zeigt er die Sterne aus JAILR? (Wenn nein, ist es ein Import-Thema, das ich anders lösen muss.)
2. **Abstürze:** Wann genau? Beim Laden der XML, während der Analyse oder beim Export? Wie groß ist die Collection (Anzahl Tracks)? Welcher Browser?
3. **Gain:** Reicht die Gain-Liste im Kommentar, oder sind Kopien für WAV/AIFF wirklich gewünscht?

## Nicht in diesem Plan

Echte Messung an Jamies Tracks (Ordner ist der Cloud-Session nie verbunden worden), Domain-Umzug, Rechtstexte.
