# JAILR Prep – Cue & Energy Lab

[Deutsch](README.md) · **English**

Free browser tool for preparing tracks for rekordbox (and Serato). The interface is in English and German (follows your browser language, switch in the help menu or settings).

**→ Open the app: https://jamieriedel.com/JAILR-Prep/**

Runs entirely locally in your browser. Nothing is uploaded – a Content Security Policy locks the page so it technically cannot send data. No external fonts, no tracking, no dependencies.

## What it does

- **Cues are optional:** analyse first, then switch cues on per playlist or track
- **Hot cue A** on the first downbeat where the kick runs steadily, on the phrase
- **Hot cue B** (bass swap): be fully in by here, the first full section after A
- **Hot cues D + F**: first transition, exactly 16 bars of full groove up to a section end
- **Hot cues G + H** (second transition) as a 32-beat mix-out window: H at the real energy drop (outro, breakdown or end), never inside a break or fill
- **Emergency loop** as a memory loop after H: 16, 8 or 4 beats, the longest that loops seamlessly. Can be armed as an **active loop** on the USB stick
- **Set planner:** order by key (Camelot), tempo and energy curve, with score and reason for every transition, export as rekordbox playlist or Serato crate
- **Energy 1–5** as rating (tempo, density, drive, bass, highs – independent of master loudness), overridable with a click
- **Loudness (LUFS) & gain suggestion** relative to the playlist, hints on low bitrate and clipping
- **Quantize check:** measures the rekordbox beatgrid against the audio (offset, drift, bar 1), with a click to listen and optional correction in the XML
- **Sharing:** set or playlist as a link or file, without music and without a server
- **Set Master:** finishes a rekordbox recording (WAV, optional CUE): loudness, true peak, clipping, fills dropouts with an echo in time, evens out levels, limits to the target loudness. Uploads nothing – if you publish a mix, you are responsible for the rights to the music in it
- **Hear transitions**, **sound map**, **offline** as an installable app, analysis on all CPU cores
- **Problem list (CSV)** and **Report a problem** (prepared e-mail, the app sends nothing itself)

## Two ways in

1. **rekordbox XML (recommended):** rekordbox → *File → Export Collection in xml format* (German UI: *Datei → Collection im xml-Format exportieren*), load the XML, connect your music folder. rekordbox 6 and 7, English and German UI, macOS and Windows paths, 10,000+ tracks.
2. **USB stick:** choose the stick, `PIONEER` or `Contents` (Chrome/Edge without an “upload?” prompt). For the way back to rekordbox, load your collection XML once: the app matches every track to your library and only those paths go into the file. So no duplicates are created.

## Into rekordbox

Once: *Preferences → View → Layout* (German: *Voreinstellungen → Betrachten → Layout*): tick “rekordbox xml”. *Preferences → Advanced → Database → rekordbox xml* (German: *Voreinstellungen → Erweitert → Datenbank → rekordbox xml*): choose `JAILR Prep.xml` as *Imported Library*.

Every time: in the tree click *rekordbox xml* → ↻, open the playlist, select all tracks, right-click → *Import To Collection* (German: *In Sammlung importieren*); right-click the playlist → *Import Playlist* (German: *Wiedergabeliste importieren*). Not via *File → Import*.

## Safety net

- Before saving, a **preview** shows every change (new / replaced / stays). After that the app always overwrites **the same XML file** (Chrome/Edge).
- Every path must be in the loaded collection and all your existing cues must be in the file – otherwise the export stops.
- Every cue is **checked** and the finished XML is **read back and verified**.
- Tracks with **uncertain detection** are only changed after you confirm (`C`). Tracks with **errors** are never changed.
- **Risky writes** (Serato cues into original MP3s, active loops on the stick) are **off** by default. When on, the app backs up every affected file on the same drive first (`JAILR Prep/Sicherung/…`), reads back after writing and restores with one click (Settings → Backups).

**Still: back up your rekordbox library before every import** and try 2–3 tracks the first time.

## Notes

- Recommended: Chrome or Edge on a desktop. Safari and Firefox work with limits; on a phone you can load the XML and single files.
- Formats: MP3, WAV, AIFF/AIFC, FLAC, M4A (AAC). Browsers can’t read **ALAC** (Apple Lossless) – the app says so and recommends AIFF/WAV.
- The energy rating is a heuristic. When in doubt your ear wins.
- **MP3 offset:** rekordbox counts the encoder delay, the browser cuts it off (25 or 51 ms). The app measures it per track; written cues are always in rekordbox time.
- New versions announce themselves with “New version – reload”. Your edits stay saved.

## Development

See the German README for build, tests and deployment (`npm test`, `scripts/deploy.sh`).

Font: Space Grotesk (SIL Open Font License). Made by JAILR.
