// OneLibrary (exportLibrary.db, rekordbox nennt sie auch „Device Library Plus“): lesen und mit export.pdb abgleichen. Kein DOM.
// Die Datei ist SQLCipher 4 (sqlcipher.js) mit einem festen Passwort, das in rekordbox steckt. Entscheidung von Jamie am
// 11.12.2026 (ARCHITEKTUR.md): WAVR darf sie öffnen, um mit den eigenen Daten des DJs kompatibel zu sein (neue Player wie der
// CDJ-3000X lesen nur diese Datei). Das Passwort stammt aus pyrekordbox (MIT, Dylan Jones), dort wie hier nur verschleiert
// abgelegt, nicht geschützt: Es ist ein öffentlich bekannter Wert, kein Geheimnis von WAVR. Kein Code von AlphaTheta.
// Tabellen und Spalten wie in rekordbox' Schema (content, playlist, playlist_content, artist, property).
import { decrypt, isEncrypted } from './sqlcipher.js';
import { openSqlite } from './sqlite-read.js';
import { nfc } from '../util.js';

const OBF = [0x05, 0x59, 0x11, 0x16, 0x49, 0x01, 0x1c, 0x51, 0x07, 0x51, 0x56, 0x45, 0x59, 0x41, 0x49, 0x4c, 0x05, 0x57, 0x15, 0x03, 0x57, 0x0d, 0x05, 0x0e, 0x5c, 0x0c, 0x0e, 0x44, 0x10, 0x0b, 0x0d, 0x40, 0x15, 0x52, 0x02, 0x00, 0x4f, 0x0d, 0x16, 0x5d, 0x5c, 0x5c, 0x08, 0x1f, 0x56, 0x46, 0x0f, 0x48, 0x0d, 0x57, 0x42, 0x1b, 0x18, 0x00, 0x56, 0x03, 0x02, 0x1b, 0x13, 0x00, 0x18, 0x03, 0x15, 0x5e];
const MASK = 'wavr-onelibrary-';
/** Das bekannte Passwort der OneLibrary. */
export const oneLibraryKey = () => String.fromCharCode(...OBF.map((b, i) => b ^ MASK.charCodeAt(i % MASK.length)));

/**
 * Liest eine OneLibrary.
 * @param {Uint8Array} plain  entschlüsselte Datei (decryptOneLibrary)
 * @returns {{tracks:object[], tree:object[], entries:object[], property:object|null}}  Form wie RB.parse (export.pdb), damit Vergleich und App beide gleich behandeln
 */
export function readOneLibrary(plain) {
  const db = openSqlite(plain);
  const names = (t, id) => { const m = new Map(); if (db.tables.includes(t)) for (const r of db.rows(t)) m.set(r[id], r.name || ''); return m; };
  const artists = names('artist', 'artist_id');
  const tracks = db.rows('content').map((r) => ({
    id: r.content_id, title: r.title || '', artist: artists.get(r.artist_id_artist) || '', path: r.path || '', file: r.fileName || '',
    dur: r.length || 0, size: r.fileSize || 0, bpm: (r.bpmx100 || 0) / 100, rating: r.rating || 0, anlz: r.analysisDataFilePath || '',
  }));
  const pl = db.rows('playlist'), parents = new Set(pl.map((p) => p.playlist_id_parent));
  // Ordner: attribute 1 wie in rekordbox' eigener Datenbank; dazu jede Playlist, unter der andere hängen.
  const tree = pl.map((p) => ({ parent: p.playlist_id_parent || 0, sort: p.sequenceNo || 0, id: p.playlist_id, folder: p.attribute === 1 || parents.has(p.playlist_id), name: p.name || '' }));
  const entries = db.rows('playlist_content').map((e) => ({ idx: e.sequenceNo, track: e.content_id, pl: e.playlist_id }));
  const property = db.tables.includes('property') ? db.rows('property')[0] || null : null;
  return { tracks, tree, entries, property };
}

/** Entschlüsselt die exportLibrary.db mit dem bekannten Passwort. */
export async function decryptOneLibrary(buf) {
  if (!isEncrypted(buf)) throw new Error('exportLibrary.db ist nicht verschlüsselt, unbekanntes Format');
  return decrypt(buf, oneLibraryKey());
}

/**
 * Vergleicht die beiden Libraries eines Sticks: gleiche Tracks (über den Pfad), gleiche Playlists (Pfad im Baum), gleiche Reihenfolge.
 * @param {{tracks:object[],tree:object[],entries:object[]}} pdb  aus RB.parse
 * @param {{tracks:object[],tree:object[],entries:object[]}} one  aus readOneLibrary
 * @returns {{same:boolean, tracks:[number,number], playlists:[number,number], diffs:string[]}}
 */
export function compareLibraries(pdb, one) {
  const key = (p) => nfc(p || '').toLowerCase(), diffs = [];
  const side = (L) => {
    const byId = new Map(L.tracks.map((t) => [t.id, key(t.path)])), node = new Map(L.tree.map((x) => [x.id, x]));
    const pathOf = (x) => { const a = []; let g = 0; while (x && g++ < 64) { a.unshift(x.name); x = node.get(x.parent); } return a.join(' / '); };
    const lists = new Map();
    for (const x of L.tree) if (!x.folder) lists.set(pathOf(x), L.entries.filter((e) => e.pl === x.id).sort((a, b) => a.idx - b.idx).map((e) => byId.get(e.track)));
    return { paths: new Set(byId.values()), lists };
  };
  const a = side(pdb), b = side(one);
  const onlyA = [...a.paths].filter((p) => !b.paths.has(p)), onlyB = [...b.paths].filter((p) => !a.paths.has(p));
  if (onlyA.length) diffs.push(`${onlyA.length} Track${onlyA.length > 1 ? 's' : ''} nur in export.pdb`);
  if (onlyB.length) diffs.push(`${onlyB.length} Track${onlyB.length > 1 ? 's' : ''} nur in exportLibrary.db`);
  for (const [n, l] of a.lists) {
    const o = b.lists.get(n);
    if (!o) diffs.push(`Playlist „${n}“ fehlt in exportLibrary.db`);
    else if (o.length !== l.length || o.some((p, i) => p !== l[i])) diffs.push(`Playlist „${n}“ ist unterschiedlich`);
  }
  for (const n of b.lists.keys()) if (!a.lists.has(n)) diffs.push(`Playlist „${n}“ fehlt in export.pdb`);
  return { same: !diffs.length, tracks: [a.paths.size, b.paths.size], playlists: [a.lists.size, b.lists.size], diffs };
}
