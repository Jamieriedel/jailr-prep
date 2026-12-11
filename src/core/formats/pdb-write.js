// export.pdb: Playlists hinzufügen (Stufe 3, „Set auf den Stick“ im Set-Planer, Beta). Kein DOM.
// Eigene Implementierung nach der offenen Formatbeschreibung von Deep Symmetry (wie der Leser in rekordbox-pdb.js).
//
// Grundsatz: so wenig wie möglich anfassen. Neue Zeilen kommen auf neue Datenseiten am Ende der Tabellen-Kette.
// Bestehende Seiten bleiben bitgleich, bis auf den Zeiger „nächste Seite“ der bisher letzten Seite einer Tabelle,
// falls rekordbox ihn nicht schon auf die freie Seite gesetzt hat. Dazu ändern sich im Dateikopf (Seite 0):
// next_unused_page, die Sequenznummer und pro Tabelle last_page und empty_candidate.
// Indexseiten (erste Seite jeder Tabelle) bleiben unverändert: Sie verweisen auch bei rekordbox nicht auf jede Datenseite.
//
// Nicht abgedeckt: exportLibrary.db (OneLibrary, verschlüsselt), die neuere Player statt export.pdb lesen. Lesen und Abgleich: onelibrary.js.
// Ob ein Player die neuen Playlists zeigt, ist am echten Gerät zu prüfen (ROADMAP Stufe 3).
import { RB } from './rekordbox-pdb.js';

const HEAD = 0x28, GROUP = 0x24, T_TREE = 7, T_ENTRY = 8;

/** DeviceSQL-String wie rekordbox: ASCII unter 126 Zeichen kurz, längeres ASCII lang (0x40), sonst UTF-16LE (0x90), ohne Abschluss. */
export function pdbString(s) {
  s = String(s ?? '');
  if (/^[\x20-\x7e]{0,125}$/.test(s)) {
    const b = new Uint8Array(1 + s.length);
    b[0] = ((s.length + 1) << 1) | 1;
    for (let i = 0; i < s.length; i++) b[1 + i] = s.charCodeAt(i);
    return b;
  }
  if (/^[\x20-\x7e]*$/.test(s)) {
    const b = new Uint8Array(4 + s.length);
    b[0] = 0x40; new DataView(b.buffer).setUint16(1, s.length + 4, true);
    for (let i = 0; i < s.length; i++) b[4 + i] = s.charCodeAt(i);
    return b;
  }
  const n = s.length * 2, b = new Uint8Array(4 + n), dv = new DataView(b.buffer);
  b[0] = 0x90; dv.setUint16(1, n + 4, true);
  for (let i = 0; i < s.length; i++) dv.setUint16(4 + 2 * i, s.charCodeAt(i), true);
  return b;
}

const pad4 = (b) => { const n = (b.length + 3) & ~3; if (n === b.length) return b; const o = new Uint8Array(n); o.set(b); return o; };

/** Wie viele Zeilen (mit ihren Längen) passen ab Index i auf eine leere Seite? */
function fit(rows, i, lp) {
  let used = 0, n = 0;
  while (i + n < rows.length) {
    const k = n + 1, groups = Math.ceil(k / 16), u = used + rows[i + n].length;
    if (HEAD + u + 2 * k + 4 * groups + 8 > lp || k > 0x7ff) break; // 8 Byte Reserve wie rbxport
    used = u; n = k;
  }
  return n;
}

/** Eine Datenseite bauen, Aufbau wie bei rekordbox (Zeilen von vorn, Offsets in Gruppen zu 16 von hinten). */
function dataPage(lp, idx, type, next, seq, rows) {
  const p = new Uint8Array(lp), dv = new DataView(p.buffer), n = rows.length, groups = Math.ceil(n / 16);
  let used = 0;
  const ofs = rows.map((r) => { const o = used; p.set(r, HEAD + o); used += r.length; return o; });
  dv.setUint32(0x04, idx, true); dv.setUint32(0x08, type, true); dv.setUint32(0x0c, next, true); dv.setUint32(0x10, seq, true);
  const packed = (n & 0x1fff) | ((n & 0x7ff) << 13); // num_row_offsets (13 Bit) und num_rows (11 Bit)
  p[0x18] = packed & 0xff; p[0x19] = (packed >> 8) & 0xff; p[0x1a] = (packed >> 16) & 0xff; p[0x1b] = 0x24; // Datenseite
  dv.setUint16(0x1c, lp - HEAD - used - 2 * n - 4 * groups, true); dv.setUint16(0x1e, used, true);
  // 0x20/0x22: Vermerk des letzten Schreibvorgangs (1 Zeile, Index der letzten). So stehen auch rekordbox-Seiten auf Jamies Stick da;
  // er darf nie über die Zeilengruppen hinaus zeigen (rbxport-Doku: rekordbox 6.8.6 stürzte sonst ab).
  dv.setUint16(0x20, 1, true); dv.setUint16(0x22, Math.max(0, n - 1), true);
  for (let g = 0; g < groups; g++) {
    const base = lp - g * GROUP, k = Math.min(16, n - g * 16);
    for (let r = 0; r < k; r++) dv.setUint16(base - 6 - 2 * r, ofs[g * 16 + r], true);
    dv.setUint16(base - 4, k === 16 ? 0xffff : (1 << k) - 1, true);
    dv.setUint16(base - 2, g === groups - 1 ? (1 << (k - 1)) & 0xffff : 0, true); // Schreib-Vermerk wie rekordbox: nur das Bit der zuletzt geschriebenen Zeile
  }
  return p;
}

/**
 * Playlists an eine export.pdb anhängen.
 * @param {ArrayBuffer} buf  Original (wird nicht verändert)
 * @param {{name: string, tracks: number[], parent?: number}[]} lists  tracks = Track-IDs aus der export.pdb
 * @returns {{buf: ArrayBuffer, ids: number[], pages: number[]}}  neue Datei, IDs der neuen Playlists, neu belegte Seiten
 */
export function addPlaylists(buf, lists) {
  const src = new Uint8Array(buf), dv0 = new DataView(buf);
  const lp = dv0.getUint32(4, true), nt = dv0.getUint32(8, true);
  if (lp < 512 || lp > 65536 || nt > 64 || buf.byteLength % lp) throw new Error('export.pdb: unbekanntes Format');
  const db = RB.parse(buf);
  const known = new Set(db.tracks.map((t) => t.id));
  for (const l of lists) {
    if (!l || typeof l.name !== 'string' || !l.name.trim()) throw new Error('Playlist ohne Namen');
    for (const id of l.tracks) if (!known.has(id)) throw new Error(`Track ${id} steht nicht in der export.pdb`);
    if (l.parent && !db.tree.some((x) => x.id === l.parent && x.folder)) throw new Error(`Ordner ${l.parent} gibt es nicht`);
  }
  // Tabellen-Zeiger lesen
  const tables = [];
  for (let i = 0; i < nt; i++) { const o = 0x1c + i * 16; tables.push({ o, type: dv0.getUint32(o, true), empty: dv0.getUint32(o + 4, true), first: dv0.getUint32(o + 8, true), last: dv0.getUint32(o + 12, true) }); }
  const tree = tables.find((t) => t.type === T_TREE), ent = tables.find((t) => t.type === T_ENTRY);
  if (!tree || !ent) throw new Error('export.pdb: Playlist-Tabellen fehlen');

  // Zeilen bauen
  let id = Math.max(0, ...db.tree.map((x) => x.id)), seqNext = dv0.getUint32(0x14, true) + 1;
  const sortOf = new Map(); for (const x of db.tree) sortOf.set(x.parent, Math.max(sortOf.get(x.parent) ?? -1, x.sort));
  const treeRows = [], entryRows = [], ids = [];
  for (const l of lists) {
    const pid = ++id, parent = l.parent || 0, sort = (sortOf.get(parent) ?? -1) + 1; sortOf.set(parent, sort); ids.push(pid);
    const h = new Uint8Array(20), hv = new DataView(h.buffer);
    hv.setUint32(0, parent, true); hv.setUint32(8, sort, true); hv.setUint32(12, pid, true); hv.setUint32(16, 0, true);
    const name = pdbString(l.name.trim()), r = new Uint8Array(20 + name.length); r.set(h); r.set(name, 20); treeRows.push(pad4(r));
    l.tracks.forEach((tid, i) => { const e = new Uint8Array(12), ev = new DataView(e.buffer); ev.setUint32(0, i + 1, true); ev.setUint32(4, tid, true); ev.setUint32(8, pid, true); entryRows.push(e); });
  }

  // Seiten belegen. Freie Seite der Tabelle (empty_candidate) nur, wenn sie leer ist und keiner anderen Tabelle gehört.
  const pagesOld = buf.byteLength / lp, used = new Set([0]);
  for (const t of tables) { let p = t.first; const seen = new Set(); while (!seen.has(p) && p < pagesOld) { seen.add(p); used.add(p); if (p === t.last) break; p = dv0.getUint32(p * lp + 12, true); } }
  const emptyCount = new Map(); for (const t of tables) emptyCount.set(t.empty, (emptyCount.get(t.empty) || 0) + 1);
  // Neue Seiten ab next_unused_page wie rekordbox; belegte oder nicht leere Seiten werden übersprungen
  // (rekordbox legt manche Dateien größer an, als next_unused_page sagt).
  let nextUnused = dv0.getUint32(0x0c, true);
  const isFree = (p) => !used.has(p) && (p >= pagesOld || src.subarray(p * lp, (p + 1) * lp).every((x) => x === 0));
  const alloc = () => { while (!isFree(nextUnused)) nextUnused++; const p = nextUnused++; used.add(p); return p; };
  // Schreib-Generation pro Tabelle (0x10 der Seiten): höchster Wert der Kette + 1, wie rekordbox (fragmede/rekordbox-pdb, MIT)
  const genOf = (t) => { let g = 0, p = t.first; const seen = new Set(); while (!seen.has(p) && p < pagesOld) { seen.add(p); g = Math.max(g, dv0.getUint32(p * lp + 0x10, true)); if (p === t.last) break; p = dv0.getUint32(p * lp + 12, true); } return g + 1; };
  const isIndex = (p) => p < pagesOld && (src[p * lp + 0x1b] & 0x40) !== 0;
  const writes = new Map(), patch = []; // Seite → Bytes; [Offset, u32] für bestehende Seiten
  const newPages = [];
  const place = (t, rows, type) => {
    if (!rows.length) return;
    let i = 0;
    while (i < rows.length) {
      const n = fit(rows, i, lp);
      if (!n) throw new Error('Zeile passt auf keine Seite');
      const pg = emptyCount.get(t.empty) === 1 && isFree(t.empty) ? t.empty : alloc();
      used.add(pg); emptyCount.set(t.empty, 0);
      const cand = alloc(); // neue freie Seite der Tabelle, wie rekordbox: next der letzten Seite = empty_candidate
      if (writes.has(t.last)) new DataView(writes.get(t.last).buffer).setUint32(0x0c, pg, true);
      else if (dv0.getUint32(t.last * lp + 12, true) !== pg) patch.push([t.last * lp + 12, pg]);
      // Leere Tabelle: Die Indexseite nennt im Heap ihre erste Datenseite (sonst 0x03ffffff)
      if (isIndex(t.last) && dv0.getUint32(t.last * lp + HEAD + 4, true) === 0x03ffffff) patch.push([t.last * lp + HEAD + 4, pg]);
      writes.set(pg, dataPage(lp, pg, type, cand, t.gen, rows.slice(i, i + n)));
      newPages.push(pg); used.delete(cand); emptyCount.set(cand, 1);
      t.last = pg; t.empty = cand; i += n;
    }
  };
  tree.gen = genOf(tree); ent.gen = genOf(ent);
  place(tree, treeRows, T_TREE);
  place(ent, entryRows, T_ENTRY);

  // Neue Datei: Original kopieren, verlängern, Seiten und Zeiger setzen
  const maxPage = Math.max(pagesOld - 1, ...writes.keys());
  const out = new Uint8Array((maxPage + 1) * lp); out.set(src);
  const dv = new DataView(out.buffer);
  for (const [o, v] of patch) if (o < src.length && !writes.has(Math.floor(o / lp))) dv.setUint32(o, v, true);
  for (const [p, bytes] of writes) out.set(bytes, p * lp);
  for (const t of [tree, ent]) { dv.setUint32(t.o + 4, t.empty, true); dv.setUint32(t.o + 12, t.last, true); }
  dv.setUint32(0x0c, Math.max(nextUnused, ...tables.map((t) => t.empty + 1)), true);
  dv.setUint32(0x14, seqNext, true);
  return { buf: out.buffer, ids, pages: newPages };
}

/**
 * Rücklesen: Stimmt die neue Datei? Alles Alte unverändert lesbar, die neuen Playlists genau so wie gewünscht.
 * @returns {string[]} Liste der Abweichungen, leer = in Ordnung
 */
export function checkPlaylists(oldBuf, newBuf, lists, ids) {
  const err = [], a = RB.parse(oldBuf), b = RB.parse(newBuf);
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  if (!same(a.tracks, b.tracks)) err.push('Tracks haben sich verändert');
  for (const x of a.tree) if (!b.tree.some((y) => same(x, y))) err.push(`Playlist ${x.name} fehlt oder ist verändert`);
  const key = (e) => `${e.pl}:${e.idx}:${e.track}`, bk = new Set(b.entries.map(key));
  if (a.entries.some((e) => !bk.has(key(e)))) err.push('Einträge alter Playlists fehlen');
  if (b.tree.length !== a.tree.length + lists.length) err.push('Anzahl der Playlists stimmt nicht');
  lists.forEach((l, i) => {
    const t = b.tree.find((x) => x.id === ids[i]);
    if (!t || t.name !== l.name.trim() || t.folder || t.parent !== (l.parent || 0)) err.push(`Playlist ${l.name} nicht lesbar`);
    const got = b.entries.filter((e) => e.pl === ids[i]).sort((x, y) => x.idx - y.idx).map((e) => e.track);
    if (!same(got, l.tracks)) err.push(`Reihenfolge in ${l.name} stimmt nicht`);
  });
  if (b.entries.length !== a.entries.length + lists.reduce((s, l) => s + l.tracks.length, 0)) err.push('Anzahl der Einträge stimmt nicht');
  return err;
}
