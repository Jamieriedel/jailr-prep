// Stick ↔ Collection: welcher Stick-Track ist welcher Track in der rekordbox-Collection? Kein DOM.
// Die Regeln stammen unverändert aus der App (attachLib, v4.0). Belegt mit Jamies echtem Stick: 479 von 479 eindeutig.
import { nfc } from '../util.js';

const stem = (n) => nfc(n).toLowerCase().replace(/\.[a-z0-9]{2,4}$/, '').trim();
const norm = (x) => nfc(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const ext = (n) => (n.split('.').pop() || '').toLowerCase();
/** Liegt die Datei auf einem Stick (/Volumes/…)? Solche Collection-Einträge sind keine Library-Tracks. */
export const isStickLoc = (loc) => /^file:\/\/(localhost)?\/Volumes\//i.test(loc || '');
const isFileLoc = (loc) => /^file:\/\/(localhost)?\//i.test(loc || '');

/**
 * Ordnet Stick-Tracks Collection-Tracks zu. Reihenfolge der Regeln:
 * 1. gleicher Dateiname, 2. gleicher Anfang des Dateinamens (mind. 12 Zeichen, gleiche Endung), 3. gleicher Titel und Artist.
 * Kandidaten müssen in der Länge auf ±2 s passen; bei mehreren entscheidet die Dateigröße; bleibt es mehrdeutig, kein Treffer.
 * Wollen zwei Stick-Tracks denselben Collection-Track, bekommt ihn keiner (lieber keine als eine falsche Zuordnung).
 * @param {{id:string, fname:string, title:string, artist:string, dur:number, size:number}[]} stick
 * @param {{id:string, loc:string, fname:string, title:string, artist:string, dur:number, size:number}[]} coll
 * @returns {Map<string,string>} Stick-ID → Collection-ID
 */
export function linkTracks(stick, coll) {
  const byName = new Map(), byTitle = new Map();
  const add = (m, k, t) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(t); };
  for (const l of coll) {
    if (!isFileLoc(l.loc) || isStickLoc(l.loc)) continue;
    add(byName, nfc(l.fname).toLowerCase(), l);
    add(byTitle, norm(l.title) + '|' + norm(l.artist), l);
  }
  const hit = new Map(), used = new Map();
  for (const t of stick) {
    const near = (l) => !l.dur || !t.dur || Math.abs(l.dur - t.dur) <= 2;
    const pick = (c) => { c = (c || []).filter(near); if (c.length > 1 && t.size) c = c.filter((l) => l.size === t.size).length ? c.filter((l) => l.size === t.size) : c; return c.length === 1 ? c[0] : null; };
    let l = pick(byName.get(nfc(t.fname).toLowerCase()));
    if (!l) { const s = stem(t.fname); if (s.length >= 12) { const c = []; for (const [k, arr] of byName) if (ext(k) === ext(t.fname) && stem(k).startsWith(s)) c.push(...arr); l = pick(c); } }
    if (!l) l = pick(byTitle.get(norm(t.title) + '|' + norm(t.artist)));
    if (l && used.has(l.id)) { hit.delete(used.get(l.id)); l = null; }
    if (l) { hit.set(t.id, l.id); used.set(l.id, t.id); }
  }
  return hit;
}

/** Die Felder, die linkTracks braucht, aus einem Track des Datenmodells. */
export function linkFields(t) {
  const f = t.files[0] || {}, path = f.path || '';
  return { id: t.id, loc: f.location || '', fname: path.split('/').pop(), title: t.title, artist: t.artist, dur: t.duration, size: f.size || 0 };
}

/**
 * Gleiche WAVR-ID für Stick und Collection (ADR-003): verknüpfte Stick-Tracks bekommen die ID des Collection-Tracks,
 * ihre refs werden zusammengeführt, Playlists und Reihenfolge entsprechend umgeschrieben. Das Original bleibt unverändert.
 * @returns {{lib:object, linked:number}}
 */
export function adoptCollectionIds(stickLib, colLib) {
  const map = linkTracks(stickLib.order.map((id) => linkFields(stickLib.tracks[id])), colLib.order.map((id) => linkFields(colLib.tracks[id])));
  const lib = structuredClone(stickLib), to = (id) => map.get(id) || id;
  lib.tracks = {};
  for (const id of stickLib.order) {
    const t = structuredClone(stickLib.tracks[id]), cid = map.get(id);
    if (cid) { t.id = cid; t.refs = { ...colLib.tracks[cid].refs, ...t.refs }; }
    lib.tracks[t.id] = t;
  }
  lib.order = stickLib.order.map(to);
  const walk = (n) => { if (n.type === 'folder') n.children.forEach(walk); else n.trackIds = n.trackIds.map(to); };
  walk(lib.playlists);
  return { lib, linked: map.size };
}

/**
 * Set → Stick: welcher Track auf dem Stick (export.pdb) ist welcher Track im Set? Für „Set auf den Stick“.
 * Regeln: 1. gleicher Pfad auf dem Stick (Track kam vom Stick), 2. gleicher Dateiname, 3. gleicher Titel und Artist.
 * Bei 2 und 3 muss die Länge auf ±2 s passen und der Treffer eindeutig sein (sonst entscheidet die Dateigröße).
 * Lieber kein Treffer als ein falscher.
 * @param {{id:string, usbRel?:string, fname?:string, path?:string, title:string, artist:string, dur:number, size:number}[]} set
 * @param {{id:number, path:string, title:string, artist:string, dur:number, size:number}[]} stick  Tracks aus RB.parse
 * @returns {{ids:number[], missing:object[]}}  ids in Set-Reihenfolge (nur Treffer), missing = Set-Tracks ohne Treffer
 */
export function matchSetToStick(set, stick) {
  const byPath = new Map(), byName = new Map(), byTitle = new Map();
  const add = (m, k, s) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(s); };
  for (const s of stick) {
    const p = nfc(s.path || '').toLowerCase();
    add(byPath, p, s); add(byName, p.split('/').pop(), s); add(byTitle, norm(s.title || '') + '|' + norm(s.artist || ''), s);
  }
  const ids = [], missing = [];
  for (const t of set) {
    const near = (s) => !s.dur || !t.dur || Math.abs(s.dur - t.dur) <= 2;
    const pick = (c, chk = true) => { c = (c || []).filter((s) => !chk || near(s)); if (c.length > 1 && t.size) { const z = c.filter((s) => s.size === t.size); if (z.length) c = z; } return c.length === 1 ? c[0] : null; };
    const fname = nfc(t.fname || (t.path || '').split(/[\\/]/).pop() || '').toLowerCase();
    let s = t.usbRel ? pick(byPath.get(nfc(t.usbRel).toLowerCase()), false) : null;
    if (!s && fname) s = pick(byName.get(fname));
    if (!s && t.title) s = pick(byTitle.get(norm(t.title) + '|' + norm(t.artist || '')));
    if (s) ids.push(s.id); else missing.push(t);
  }
  return { ids, missing };
}
