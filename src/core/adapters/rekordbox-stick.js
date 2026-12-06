// Adapter rekordbox-Stick (export.pdb + ANLZ) → JAILR-Datenmodell. Nur Lesen, kein DOM.
// Nach der offenen Formatbeschreibung von Deep Symmetry, eigene Implementierung (Parser in formats/rekordbox-pdb.js).
// Nicht gelesen: exportLibrary.db (verschlüsselt, ADR-003) und exportExt.pdb (auf Jamies Stick nur die Standard-Tag-Liste, keine Zuordnungen).
import { RB } from '../formats/rekordbox-pdb.js';
import * as M from '../model/index.js';

const KIND = { mp3: 'MP3 File', wav: 'WAV File', aif: 'AIFF File', aiff: 'AIFF File', flac: 'FLAC File', m4a: 'M4A File', mp4: 'M4A File' };
export const kindOf = (p) => KIND[(String(p).split('.').pop() || '').toLowerCase()] || '';

/** Startzeiten (ms) der Memory-Loops, die in der ANLZ als Active Loop markiert sind (PCOB-Liste 0, PCPT-Status 4). */
export function activeLoopStarts(buf) {
  const dv = new DataView(buf), out = new Set();
  const id = (o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  if (dv.byteLength < 28 || id(0) !== 'PMAI') return out;
  let p = dv.getUint32(4), guard = 0;
  while (p + 12 <= dv.byteLength && guard++ < 1000) {
    const tag = id(p), lh = dv.getUint32(p + 4), lt = dv.getUint32(p + 8);
    if (lt < 12 || p + lt > dv.byteLength) break;
    if (tag === 'PCOB' && dv.getUint32(p + 12) === 0) {
      let q = p + lh;
      while (q + 40 <= p + lt && id(q) === 'PCPT') {
        const ql = dv.getUint32(q + 8) || 56;
        if (dv.getUint32(q + 16) === 4 && dv.getUint8(q + 28) === 2) out.add(dv.getUint32(q + 32));
        q += ql;
      }
    }
    p += lt;
  }
  return out;
}

/** Tempo-Abschnitte aus den Beats der ANLZ (wie die App: neuer Abschnitt, wenn sich das Tempo ändert). */
export function gridFromBeats(beats) {
  const out = []; let prev = null;
  for (const b of beats) if (prev === null || Math.abs(b.bpm - prev) > 0.005) { out.push(M.gridPoint({ t: b.t, bpm: b.bpm, beat: b.n || 1 })); prev = b.bpm; }
  return out;
}

/**
 * Liest einen rekordbox-Stick.
 * @param {{pdb:ArrayBuffer, read?:(rel:string)=>Promise<ArrayBuffer|null>, volume?:string, idOf?:(stickId:number)=>string}} o
 *   read: liest eine Datei relativ zur Stick-Wurzel (z. B. '/PIONEER/USBANLZ/…/ANLZ0000.DAT'), null wenn sie fehlt
 * @returns {Promise<{lib:import('../model/index.js').Library, issues:string[], previews:Map<string,number[]>}>}
 *   previews: Wellenform-Vorschau (PWAV) pro Track, für die Anzeige; gehört nicht ins Modell
 */
export async function readRekordboxStick({ pdb, read = async () => null, volume = 'USB', idOf = (n) => 'stick:' + n }) {
  const r = RB.parse(pdb), issues = [];
  if (!r.tracks.length) throw new Error('Keine Tracks in export.pdb gefunden.');
  const lib = M.library({ source: { kind: 'rekordbox-stick', name: volume, product: '' } }), ids = new Map(), previews = new Map();
  for (const x of r.tracks) {
    const id = idOf(x.id);
    if (lib.tracks[id]) { issues.push(`Stick-Track ${x.id} doppelt, nur der erste zählt`); continue; }
    let grid = [], cues = [];
    if (x.anlz) {
      try {
        const dat = await read(x.anlz), ext = await read(x.anlz.replace(/\.DAT$/i, '.EXT'));
        if (dat) {
          const a = RB.anlz(dat), co2 = ext ? RB.anlz(ext).co2 : [], act = activeLoopStarts(dat);
          grid = gridFromBeats(a.beats);
          if (a.pv.length) previews.set(id, a.pv);
          cues = (co2.length ? co2 : a.cob).map((m) => {
            const extra = {};
            if (m.num > 7) extra.Num = String(m.num); // Slot über H: Originalnummer merken
            if (m.type === 4 && m.end == null) extra.Type = '4'; // Loop ohne gültiges Ende
            return M.cue({
              kind: m.num >= 0 && m.num <= 7 ? 'hot' : 'memory', slot: m.num >= 0 && m.num <= 7 ? m.num : null, start: m.start, end: m.end,
              name: m.name, active: m.end != null && m.num < 0 && act.has(Math.round(m.start * 1000)), origin: 'rekordbox', extra,
            });
          });
        } else issues.push(`ANLZ fehlt: ${x.anlz}`);
      } catch (e) { issues.push(`ANLZ nicht lesbar: ${x.anlz}`); }
    }
    M.addTrack(lib, {
      id, refs: { stick: x.id }, title: x.title || x.file, artist: x.artist, album: x.album, genre: x.genre, comments: x.comment, key: x.key,
      bpm: x.bpm, duration: x.dur, rating: x.rating, grid, cues,
      files: [{ place: 'stick', location: x.path, path: '/Volumes/' + volume + x.path, size: x.size, kind: kindOf(x.path), bitrate: x.bitrate, sampleRate: x.sr }],
      extra: x.art ? { artwork: x.art } : {},
    });
    ids.set(x.id, id);
  }
  const byParent = new Map();
  for (const n of r.tree) { if (!byParent.has(n.parent)) byParent.set(n.parent, []); byParent.get(n.parent).push(n); }
  const walk = (pid, into) => {
    for (const n of (byParent.get(pid) || []).sort((a, b) => a.sort - b.sort)) {
      if (n.folder) { const f = M.folder({ id: 'n' + n.id, name: n.name }); into.children.push(f); walk(n.id, f); }
      else {
        const t = r.entries.filter((e) => e.pl === n.id).sort((a, b) => a.idx - b.idx), list = [];
        for (const e of t) { const id = ids.get(e.track); if (id) list.push(id); else issues.push(`Playlist ${n.name}: Eintrag ${e.track} ohne Track`); }
        into.children.push(M.playlist({ id: 'n' + n.id, name: n.name, trackIds: list }));
      }
    }
  };
  walk(0, lib.playlists);
  return { lib, issues, previews };
}
