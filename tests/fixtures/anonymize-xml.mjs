#!/usr/bin/env node
// Anonymisiert eine echte rekordbox-Collection-XML für die Tests.
//   node tests/fixtures/anonymize-xml.mjs "rekordbox.xml" tests/fixtures/real/collection-anon.xml
// Bleibt erhalten: Struktur, Anzahl, IDs, Zeiten, BPM, Key, Rating, Größe, Bitrate, Beatgrid, Cues und Loops (Zeiten, Num, Typ, Farbe),
//   Dateiendungen und die Form der Pfade (Laufwerk, /Volumes/…, Tiefe).
// Wird ersetzt: Titel, Artist, Album, Genre, Kommentar, Label, Remixer, Composer, Grouping, Mix, Playlist- und Ordnernamen, Cue-Namen,
//   jeder Pfadteil (außer Volumes, Users und Laufwerksbuchstaben), Streaming-IDs.
// Die Ersetzung ist stabil (gleicher Text → gleicher Platzhalter), ohne Schlüssel aber nicht umkehrbar.
// Danach die Datei selbst kurz durchsehen, bevor sie ins Repo kommt.
import fs from 'node:fs';
import crypto from 'node:crypto';

const [, , inFile, outFile] = process.argv;
if (!inFile || !outFile) { console.error('Aufruf: node tests/fixtures/anonymize-xml.mjs <eingabe.xml> <ausgabe.xml>'); process.exit(1); }
const salt = crypto.randomBytes(16).toString('hex'); // pro Lauf neu, damit niemand Platzhalter zurückrechnen kann
const tok = (s, n = 8) => crypto.createHash('sha256').update(salt + '|' + s).digest('hex').slice(0, n);
const enc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const dec = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');

// eigene Cue-Namen von JAILR Prep behalten, die Logik erkennt sie am Namen
const OWN_CUES = /^(Start|Bass Swap|Transition 1 Start|Transition 1 Ende|Mix-Out Start|Mix-Out Ende|Emergency Loop( \d+ Beats)?|Exit Loop.*)$/;
const KEEP_SEG = /^(Volumes|Users|Music|Contents|PIONEER|iTunes|iTunes Media|[A-Za-z]:)$/;

const numbers = new Map(); const label = (kind, v) => { const k = kind + '|' + v; if (!numbers.has(k)) numbers.set(k, `${kind} ${String(numbers.size + 1).padStart(4, '0')}`); return numbers.get(k); };
function anonLoc(loc) {
  const m = loc.match(/^(file:\/\/localhost|file:\/\/)?(.*)$/); const pre = m[1] || '', rest = m[2];
  if (!pre) return 'stream:' + tok(loc, 12); // soundcloud:, tidal: usw.
  const segs = rest.split('/');
  return pre + segs.map((seg, i) => {
    if (!seg) return seg; let d; try { d = decodeURIComponent(seg); } catch { d = seg; }
    if (KEEP_SEG.test(d)) return seg;
    if (i === segs.length - 1) { const ext = d.includes('.') ? d.slice(d.lastIndexOf('.')) : ''; return 'f' + tok(d) + ext; }
    return 'd' + tok(d, 6);
  }).join('/');
}
const TEXT_ATTR = { Name: 'Titel', Artist: 'Artist', Album: 'Album', Genre: 'Genre', Comments: 'Kommentar', Label: 'Label', Remixer: 'Remixer', Composer: 'Composer', Grouping: 'Gruppe', Mix: 'Mix' };

let xml = fs.readFileSync(inFile, 'utf8');
xml = xml.replace(/<(TRACK|NODE|POSITION_MARK)\b([^>]*?)(\/?)>/g, (all, tag, attrs, close) => {
  const out = attrs.replace(/(\s)([A-Za-z_]+)="([^"]*)"/g, (a, sp, k, v) => {
    const val = dec(v);
    if (tag === 'TRACK' && k === 'Location') return `${sp}${k}="${enc(anonLoc(val))}"`;
    if (tag === 'TRACK' && TEXT_ATTR[k] && val) return `${sp}${k}="${enc(label(TEXT_ATTR[k], val))}"`;
    if (tag === 'NODE' && k === 'Name' && val !== 'ROOT') return `${sp}${k}="${enc(label('Liste', val))}"`;
    if (tag === 'POSITION_MARK' && k === 'Name' && val && !OWN_CUES.test(val)) return `${sp}${k}="Cue"`;
    if (tag === 'TRACK' && k === 'Key' && !/^\d+$/.test(val)) return `${sp}${k}="${enc(anonLoc(val))}"`; // KeyType=1: Playlist verweist über Location
    return a;
  });
  return `<${tag}${out}${close}>`;
});
fs.writeFileSync(outFile, xml);
const n = (xml.match(/<TRACK\b[^>]*Location=/g) || []).length;
console.log(`Anonymisiert: ${n} Tracks → ${outFile}`);
