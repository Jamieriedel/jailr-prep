// OneLibrary (exportLibrary.db, rekordbox nennt sie auch „Device Library Plus“): lesen und mit export.pdb abgleichen. Kein DOM.
// Die Datei ist SQLCipher 4 (sqlcipher.js) mit einem festen Passwort, das in rekordbox steckt. Entscheidung von Jamie am
// 11.12.2026 (ARCHITEKTUR.md): WAVR darf sie öffnen, um mit den eigenen Daten des DJs kompatibel zu sein (neue Player wie der
// CDJ-3000X lesen nur diese Datei). Das Passwort stammt aus pyrekordbox (MIT, Dylan Jones), dort wie hier nur verschleiert
// abgelegt, nicht geschützt: Es ist ein öffentlich bekannter Wert, kein Geheimnis von WAVR. Kein Code von AlphaTheta.
// Tabellen und Spalten wie in rekordbox' Schema (content, playlist, playlist_content, artist, property).
import { decrypt, encrypt, isEncrypted } from './sqlcipher.js';
import { openSqliteWriter } from './sqlite-write.js';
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

/* ---------- Schreiben: Playlists anhängen (Stufe 3, „Set auf den Stick“ für CDJ-3000X und neuere, Beta) ---------- */

/**
 * Ordnet Tracks der export.pdb den Tracks der OneLibrary zu (über den Pfad, wie compareLibraries).
 * @param {{tracks:object[]}} pdb  aus RB.parse
 * @param {{tracks:object[]}} one  aus readOneLibrary
 * @param {number[]} pdbIds
 * @returns {{ids:number[], missing:number[]}}  ids: content_id in der Reihenfolge, missing: pdb-IDs ohne Gegenstück
 */
export function mapToOneLibrary(pdb, one, pdbIds) {
  const key = (p) => nfc(p || '').toLowerCase(), path = new Map(pdb.tracks.map((t) => [t.id, key(t.path)])), byPath = new Map();
  for (const t of one.tracks) { const k = key(t.path); byPath.set(k, byPath.has(k) ? null : t.id); } // doppelte Pfade: nicht eindeutig
  const ids = [], missing = [];
  for (const id of pdbIds) { const c = byPath.get(path.get(id)); if (c == null) missing.push(id); else ids.push(c); }
  return { ids, missing };
}

/** Kann WAVR in diese OneLibrary schreiben? Liefert Gründe, warum nicht (leer = geht). */
export function oneLibraryWritable(plain) {
  try { const w = openSqliteWriter(plain); return [...w.checkWritable('playlist'), ...w.checkWritable('playlist_content')]; }
  catch (e) { return [e.message || String(e)]; }
}

/**
 * Hängt Playlists an die oberste Ebene der OneLibrary an. Ein Track kommt pro Playlist nur einmal vor (Schlüssel playlist_id + content_id).
 * @param {Uint8Array} plain  entschlüsselte Datei
 * @param {{name:string, tracks:number[]}[]} lists  tracks = content_id
 * @returns {{plain:Uint8Array, ids:number[], dropped:number, touched:number[]}}
 */
export function addOnePlaylists(plain, lists) {
  const w = openSqliteWriter(plain, { clearReserve: true });
  const why = [...w.checkWritable('playlist'), ...w.checkWritable('playlist_content')];
  if (why.length) throw new Error('OneLibrary lässt sich nicht beschreiben: ' + why.join(', '));
  const pl = w.rows('playlist'), pc = w.rows('playlist_content'), cols = new Set(w.columns('playlist'));
  const ids = new Set(pl.map((p) => p.playlist_id));
  // Wie stehen Playlists der obersten Ebene in dieser Datei? (Elternteil 0 oder NULL, je nach rekordbox-Version)
  const top = pl.filter((p) => !p.playlist_id_parent || !ids.has(p.playlist_id_parent));
  const rootParent = top.length && top.every((p) => p.playlist_id_parent == null) ? null : 0;
  let seq = top.reduce((m, p) => Math.max(m, p.sequenceNo || 0), 0);
  let next = pl.reduce((m, p) => Math.max(m, p.playlist_id || 0), 0);
  const base = pc.length && pc.some((e) => e.sequenceNo === 0) ? 0 : 1;
  const out = []; let dropped = 0;
  for (const L of lists) {
    const id = ++next, row = { playlist_id: id, sequenceNo: ++seq, name: String(L.name), playlist_id_parent: rootParent };
    if (cols.has('attribute')) row.attribute = 0;
    w.insert('playlist', row); out.push(id);
    const seen = new Set(); let i = base;
    for (const c of L.tracks) { if (seen.has(c)) { dropped++; continue; } seen.add(c); w.insert('playlist_content', { playlist_id: id, content_id: c, sequenceNo: i++ }); }
  }
  const errs = [...w.checkIndexes('playlist'), ...w.checkIndexes('playlist_content')];
  if (errs.length) throw new Error('Index-Prüfung: ' + errs[0]);
  return { plain: w.finish(), ids: out, dropped, touched: w.touched() };
}

/**
 * Prüft nach dem Schreiben: alte Tracks, Playlists und Einträge unverändert, neue Playlists mit genau diesen Tracks, Indizes stimmig.
 * @returns {string[]} Fehlertexte (leer = gut)
 */
export function checkOnePlaylists(oldPlain, newPlain, lists, ids) {
  const errs = [];
  try {
    const a = readOneLibrary(oldPlain), b = readOneLibrary(newPlain), J = JSON.stringify;
    if (J(a.tracks) !== J(b.tracks)) errs.push('Tracks haben sich verändert');
    const bt = new Map(b.tree.map((x) => [x.id, x]));
    for (const x of a.tree) if (J(bt.get(x.id)) !== J(x)) errs.push(`Playlist „${x.name}“ hat sich verändert`);
    const keyE = (e) => `${e.pl}/${e.track}/${e.idx}`, be = new Set(b.entries.map(keyE));
    if (a.entries.some((e) => !be.has(keyE(e)))) errs.push('Alte Playlist-Einträge fehlen');
    lists.forEach((L, i) => {
      const x = bt.get(ids[i]); if (!x || x.name !== String(L.name) || x.folder) { errs.push(`Neue Playlist „${L.name}“ fehlt`); return; }
      const got = b.entries.filter((e) => e.pl === ids[i]).sort((p, q) => p.idx - q.idx).map((e) => e.track), want = [...new Set(L.tracks)];
      if (J(got) !== J(want)) errs.push(`Neue Playlist „${L.name}“ hat nicht die geplanten Tracks`);
    });
    if (b.tree.length !== a.tree.length + lists.length) errs.push('Unerwartete Zahl an Playlists');
    const w = openSqliteWriter(newPlain); errs.push(...w.checkIndexes('playlist'), ...w.checkIndexes('playlist_content'));
  } catch (e) { errs.push(e.message || String(e)); }
  return errs;
}

/** Verschlüsselt eine geänderte OneLibrary wieder, mit dem Salz der Vorlage. Unveränderte Seiten bleiben bytegleich. */
export async function encryptOneLibrary(plain, original) {
  return encrypt(plain, oneLibraryKey(), new Uint8Array(original).slice(0, 16));
}
