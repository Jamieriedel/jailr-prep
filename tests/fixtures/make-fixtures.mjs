#!/usr/bin/env node
// Erzeugt alle synthetischen Test-Fixtures nach tests/fixtures/generated/ (nicht im Repo, wird bei jedem Testlauf neu gebaut).
//   node tests/fixtures/make-fixtures.mjs
// Inhalt:
//   music/            WAV-Klicktracks mit bekanntem BPM und Grid (keine echte Musik)
//   collection.xml    kleine rekordbox-Collection mit Ordnern, Playlists, vorhandenen Cues, Sonderfällen
//   stick/            Mini-USB-Export: PIONEER/rekordbox/export.pdb, PIONEER/USBANLZ/…, Contents/…
//   mp3/              optional (nur wenn ffmpeg da ist): MP3-Klicktrack mit Encoder-Delay + mp3.xml
//   recording/        kurze Set-Aufnahme (WAV + CUE im rekordbox-Stil) mit einer Lücke, für Set Master
//   manifest.json     was erzeugt wurde, mit den Sollwerten (BPM, erster Downbeat, Größen)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderClickTrack, wavBytes } from './lib/audio.mjs';
import { buildPdb, buildAnlzDat, buildAnlzExt } from './lib/pioneer.mjs';
import { buildOneLibrary } from './lib/onelibrary.mjs';
import { TRACKS, PLAYLISTS, MUSIC_ROOT, STICK } from './spec.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] ? path.resolve(process.argv[2]) : path.join(HERE, 'generated');
const SPEC_HASH = (() => { // neu bauen, wenn sich Generator oder Spec ändern
  let s = ''; for (const f of ['make-fixtures.mjs', 'spec.mjs', 'lib/audio.mjs', 'lib/pioneer.mjs', 'lib/onelibrary.mjs', 'lib/sqlite-mini.mjs', '../../src/core/formats/sqlcipher.js']) s += fs.readFileSync(path.join(HERE, f), 'utf8');
  let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return (h >>> 0).toString(16);
})();

const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const encLoc = (p) => 'file://localhost' + p.split('/').map((s) => encodeURIComponent(s)).join('/');
const write = (f, data) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };

function beatsOf(bpm, first, dur) { const out = []; let n = 1; for (let t = first; t < dur - 0.01; t += 60 / bpm) { out.push({ n, bpm, t }); n = (n % 4) + 1; } return out; }

export async function main() {
  const manifestFile = path.join(OUT, 'manifest.json');
  if (fs.existsSync(manifestFile)) {
    try { if (JSON.parse(fs.readFileSync(manifestFile, 'utf8')).specHash === SPEC_HASH) { console.log('Fixtures aktuell:', OUT); return; } } catch {}
  }
  fs.rmSync(OUT, { recursive: true, force: true });
  const manifest = { specHash: SPEC_HASH, tracks: [], mp3: null, stick: null, recording: null };

  // ---------- Audio + Collection ----------
  const rendered = new Map();
  for (const t of TRACKS) {
    let size = 0, dur = t.durOverride || 0;
    if (t.audio) {
      const r = renderClickTrack(t.audio);
      const bytes = wavBytes(r.pcm, r.sr, 1);
      if (!t.missing) write(path.join(OUT, 'music', t.file), bytes);
      size = bytes.length; dur = r.dur; rendered.set(t.id, { r, bytes });
    }
    manifest.tracks.push({ id: t.id, title: t.title, file: t.missing ? null : 'music/' + t.file, bpm: t.audio?.bpm || null, firstBeatAudio: t.audio?.firstBeat ?? null, gridStart: t.grid ? t.grid.start : null, size, dur: Math.round(dur * 1000) / 1000 });
    t._size = size; t._dur = dur;
  }
  const trackXml = (t, loc) => {
    const attrs = { TrackID: t.id, Name: t.title, Artist: t.artist, Composer: '', Album: t.album || '', Grouping: '', Genre: t.genre || '', Kind: 'WAV File', Size: t._size, TotalTime: Math.floor(t._dur),
      DiscNumber: 0, TrackNumber: 0, Year: 2026, AverageBpm: (t.audio?.bpm || 0).toFixed(2), DateAdded: '2026-12-01', BitRate: 706, SampleRate: 44100, Comments: t.comment || '', PlayCount: 0, Rating: t.rating || 0,
      Location: loc, Remixer: '', Tonality: t.key || '', Label: '', Mix: '' };
    let s = '    <TRACK ' + Object.entries(attrs).map(([k, v]) => `${k}="${xmlEsc(v)}"`).join(' ') + '>\n';
    if (t.grid) for (const g of t.grid.tempos || [{ t: t.grid.start, bpm: t.audio.bpm, beat: 1 }]) s += `      <TEMPO Inizio="${g.t.toFixed(3)}" Bpm="${g.bpm.toFixed(2)}" Metro="4/4" Battito="${g.beat}"/>\n`;
    for (const m of t.marks || []) s += `      <POSITION_MARK Name="${xmlEsc(m.name || '')}" Type="${m.end != null ? 4 : 0}" Start="${m.start.toFixed(3)}"${m.end != null ? ` End="${m.end.toFixed(3)}"` : ''} Num="${m.num}"${m.num >= 0 ? ' Red="40" Green="226" Blue="20"' : ''}/>\n`;
    return s + '    </TRACK>\n';
  };
  const collection = (tracks, pls, locOf) => {
    let s = '<?xml version="1.0" encoding="UTF-8"?>\n\n<DJ_PLAYLISTS Version="1.0.0">\n  <PRODUCT Name="rekordbox" Version="7.0.9" Company="AlphaTheta"/>\n';
    s += `  <COLLECTION Entries="${tracks.length}">\n` + tracks.map((t) => trackXml(t, locOf(t))).join('') + '  </COLLECTION>\n  <PLAYLISTS>\n';
    const node = (n, d) => {
      const ind = '  '.repeat(d);
      if (n.folder) return `${ind}<NODE Type="0" Name="${xmlEsc(n.name)}" Count="${n.children.length}">\n` + n.children.map((c) => node(c, d + 1)).join('') + `${ind}</NODE>\n`;
      return `${ind}<NODE Name="${xmlEsc(n.name)}" Type="1" KeyType="0" Entries="${n.tracks.length}">\n` + n.tracks.map((id) => `${ind}  <TRACK Key="${id}"/>\n`).join('') + `${ind}</NODE>\n`;
    };
    s += `    <NODE Type="0" Name="ROOT" Count="${pls.length}">\n` + pls.map((n) => node(n, 3)).join('') + '    </NODE>\n  </PLAYLISTS>\n</DJ_PLAYLISTS>\n';
    return s;
  };
  write(path.join(OUT, 'collection.xml'), collection(TRACKS, PLAYLISTS, (t) => encLoc(MUSIC_ROOT + '/' + t.file)));

  // ---------- Mini-USB-Export ----------
  const stickTracks = STICK.tracks.map((s) => ({ ...s, src: TRACKS.find((t) => t.id === s.from) }));
  const pdb = buildPdb({
    tracks: stickTracks.map((s) => ({ id: s.id, title: s.src.title, artist: s.src.artist, album: s.src.album, genre: s.src.genre, key: s.src.key, bpm: s.src.audio.bpm, dur: s.src._dur, size: s.src._size, sr: 44100, bitrate: 706,
      rating: Math.round((s.src.rating || 0) / 51), comment: s.src.comment || '', path: '/Contents/' + s.dir + '/' + s.src.file, anlz: `/PIONEER/USBANLZ/P0${s.id}/0000000${s.id}/ANLZ0000.DAT` })),
    playlists: STICK.playlists,
  });
  const stick = path.join(OUT, 'stick', STICK.volume);
  write(path.join(stick, 'PIONEER/rekordbox/export.pdb'), pdb);
  // Zweite Library (OneLibrary, verschlüsselt) mit demselben Inhalt, wie rekordbox sie seit Version 7 dazu schreibt
  const one = await buildOneLibrary(stickTracks.map((s) => ({ id: s.id, title: s.src.title, artist: s.src.artist, bpm: s.src.audio.bpm, dur: s.src._dur, size: s.src._size,
    path: '/Contents/' + s.dir + '/' + s.src.file, anlz: `/PIONEER/USBANLZ/P0${s.id}/0000000${s.id}/ANLZ0000.DAT` })), STICK.playlists, STICK.volume);
  write(path.join(stick, 'PIONEER/rekordbox/exportLibrary.db'), one.enc);
  for (const s of stickTracks) {
    const t = s.src, cues = (t.marks || []).map((m) => ({ hot: m.num >= 0 ? m.num + 1 : 0, start: m.start, end: m.end ?? undefined }));
    const beats = beatsOf(t.audio.bpm, t.grid.start, t._dur);
    const dir = path.join(stick, `PIONEER/USBANLZ/P0${s.id}/0000000${s.id}`);
    write(path.join(dir, 'ANLZ0000.DAT'), buildAnlzDat({ beats, cues }));
    write(path.join(dir, 'ANLZ0000.EXT'), buildAnlzExt({ cues }));
    write(path.join(stick, 'Contents', s.dir, t.file), rendered.get(t.id).bytes);
  }
  manifest.stick = { volume: STICK.volume, dir: 'stick/' + STICK.volume, tracks: stickTracks.map((s) => ({ id: s.id, from: s.from })) };

  // ---------- Stick für Active Loops: derselbe Stick (ohne Audio), dazu Emergency Loops von JAILR ----------
  // Track 1: Emergency Loop, noch normal → wird eingeschaltet. Track 2: nur der eigene Loop → bleibt unberührt.
  // Track 3: Emergency Loop ist schon Active Loop → zählt als „schon an“.
  {
    const act = path.join(OUT, 'stick-active', STICK.volume);
    write(path.join(act, 'PIONEER/rekordbox/export.pdb'), pdb);
    write(path.join(act, 'PIONEER/rekordbox/exportLibrary.db'), one.enc);
    const extra = { 1: { start: 108.8, end: 112.55, status: 1 }, 3: { start: 108.8, end: 112.609, status: 4 } };
    manifest.stickActive = { dir: 'stick-active/' + STICK.volume, loops: {} };
    for (const s of stickTracks) {
      const t = s.src, cues = (t.marks || []).map((m) => ({ hot: m.num >= 0 ? m.num + 1 : 0, start: m.start, end: m.end ?? undefined, name: m.name }));
      if (extra[s.id]) { cues.push({ hot: 0, ...extra[s.id], name: 'Emergency Loop 8 Beats' }); manifest.stickActive.loops[s.id] = extra[s.id]; }
      const dir = path.join(act, `PIONEER/USBANLZ/P0${s.id}/0000000${s.id}`);
      write(path.join(dir, 'ANLZ0000.DAT'), buildAnlzDat({ beats: beatsOf(t.audio.bpm, t.grid.start, t._dur), cues }));
      write(path.join(dir, 'ANLZ0000.EXT'), buildAnlzExt({ cues }));
    }
  }

  // ---------- MP3 mit Encoder-Delay (optional) ----------
  try {
    const t = TRACKS[0], wav = path.join(OUT, 'music', t.file), mp3dir = path.join(OUT, 'mp3'), mp3 = path.join(mp3dir, t.file.replace(/\.wav$/, '.mp3'));
    fs.mkdirSync(mp3dir, { recursive: true });
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '192k', '-ar', '44100', mp3]);
    const size = fs.statSync(mp3).size, delay = 1105 / 44100; // LAME: 576 + 529 Samples Encoder-Delay, rekordbox zählt sie mit
    const mt = { ...t, id: 201, title: t.title + ' (MP3)', file: path.basename(mp3), grid: { start: t.grid.start + delay }, _size: size };
    const x = collection([mt], [{ name: 'MP3', tracks: [201] }], () => encLoc(MUSIC_ROOT + '/mp3/' + mt.file)).replace('Kind="WAV File"', 'Kind="MP3 File"').replace('BitRate="706"', 'BitRate="192"');
    write(path.join(mp3dir, 'mp3.xml'), x);
    manifest.mp3 = { file: 'mp3/' + mt.file, xml: 'mp3/mp3.xml', encoderDelayMs: Math.round(delay * 100000) / 100 };
  } catch (e) { console.warn('MP3-Fixture übersprungen (ffmpeg mit libmp3lame fehlt):', e.message.split('\n')[0]); }

  // ---------- Set-Aufnahme für Set Master ----------
  {
    const r = renderClickTrack({ bpm: 128, firstBeat: 0.6, seed: 77, sections: [{ bars: 8, kick: 1, hat: 1, bass: 1, clap: 1, pad: 1 }, { bars: 8, kick: 1, hat: 1, bass: 1, clap: 1, pad: 1 }, { bars: 8, kick: 1, hat: 1, bass: 1, clap: 0, pad: 1 }], tail: 1 });
    const gapAt = 0.6 + 12 * 4 * (60 / 128), gapLen = 1.2; // Aussetzer mitten im zweiten Abschnitt
    for (let i = Math.round(gapAt * r.sr); i < Math.round((gapAt + gapLen) * r.sr); i++) r.pcm[i] = 0;
    // durchgehende Fläche, wie echte Musik: sonst hält Set Master die Pausen zwischen den Kicks für Lücken
    for (let i = 0; i < r.pcm.length; i++) r.pcm[i] *= 1.15; // etwas zu laut, damit der Limiter arbeitet
    const name = 'REC 2026-12-01';
    write(path.join(OUT, 'recording', name + '.wav'), wavBytes(r.pcm, r.sr, 2));
    const cue = ['REM DATE 2026-12-01', 'REM RECORDED_BY "rekordbox"', 'PERFORMER "JAILR Fixture"', `TITLE "${name}"`, `FILE "${name}.wav" WAVE`,
      '  TRACK 01 AUDIO', '    TITLE "Klick 128"', '    PERFORMER "JAILR Fixture"', '    INDEX 01 00:00:00',
      '  TRACK 02 AUDIO', '    TITLE "Klick 132 eigene Cues"', '    PERFORMER "JAILR Fixture"', '    INDEX 01 00:00:30', ''].join('\r\n');
    write(path.join(OUT, 'recording', name + '.cue'), cue);
    manifest.recording = { wav: `recording/${name}.wav`, cue: `recording/${name}.cue`, dur: r.dur, gapAt, gapLen };
  }

  write(manifestFile, JSON.stringify(manifest, null, 2));
  console.log('Fixtures erzeugt:', OUT);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
