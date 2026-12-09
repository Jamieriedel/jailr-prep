// export.pdb: Playlists anhängen (Spike Stufe 3). Rücklesen mit dem eigenen Leser, alte Seiten bitgleich.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RB } from '../../src/core/formats/rekordbox-pdb.js';
import { addPlaylists, checkPlaylists, pdbString } from '../../src/core/formats/pdb-write.js';

const root = path.resolve(import.meta.dirname, '..', 'fixtures');
const load = (p) => { const b = fs.readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const FIX = path.join(root, 'generated/stick/JAILRSTICK/PIONEER/rekordbox/export.pdb');
const REAL = path.join(root, 'private/stick/PIONEER/rekordbox/export.pdb');

function unchangedExceptHeader(a, b, newPages, lp) {
  const x = new Uint8Array(a), y = new Uint8Array(b), changed = [];
  for (let p = 1; p < x.length / lp; p++) {
    const s = p * lp;
    for (let i = s; i < s + lp; i++) if (x[i] !== y[i]) { changed.push(p); break; }
  }
  return changed.filter((p) => !newPages.includes(p));
}

test('DeviceSQL-Strings: kurz ASCII, sonst UTF-16, liest der eigene Leser zurück', () => {
  assert.equal(pdbString('x'.repeat(125))[0], 0xfd); // kurz
  assert.equal(pdbString('x'.repeat(126))[0], 0x40); // langes ASCII
  assert.equal(pdbString('Bässe')[0], 0x90); // UTF-16
  for (const s of ['', 'Warm-up', 'Bässe & Höhen', 'x'.repeat(125), 'x'.repeat(126), 'x'.repeat(200), '日本']) {
    const b = pdbString(s), dv = new DataView(b.buffer);
    assert.equal(RB.str(dv, 0), s);
  }
});

test('Fixture-Stick: zwei Playlists anhängen, rücklesen, alte Seiten unverändert', () => {
  const old = load(FIX), db = RB.parse(old), ids = db.tracks.map((t) => t.id);
  const lists = [{ name: 'WAVR Set', tracks: [ids[2], ids[0], ids[1]] }, { name: 'Zweites Set – Ä', tracks: [ids[1]] }];
  const r = addPlaylists(old, lists);
  assert.deepEqual(checkPlaylists(old, r.buf, lists, r.ids), []);
  const lp = new DataView(old).getUint32(4, true);
  // Fixture-Seiten haben next = 0: genau die letzte Seite von Tabelle 7 und 8 bekommt einen neuen Zeiger
  const touched = unchangedExceptHeader(old, r.buf, r.pages, lp);
  assert.ok(touched.length <= 2, `unerwartet geändert: ${touched}`);
  const nb = RB.parse(r.buf);
  assert.equal(nb.tree.find((x) => x.id === r.ids[0]).name, 'WAVR Set');
  // zweimal hintereinander geht auch (neue Seiten hängen an den neuen)
  const r2 = addPlaylists(r.buf, [{ name: 'Drittes', tracks: ids.slice(0, 2) }]);
  assert.deepEqual(checkPlaylists(r.buf, r2.buf, [{ name: 'Drittes', tracks: ids.slice(0, 2) }], r2.ids), []);
});

test('Große Playlist über mehrere Seiten (mehr als 255 Zeilen pro Seite)', () => {
  const old = load(FIX), ids = RB.parse(old).tracks.map((t) => t.id);
  const tracks = Array.from({ length: 700 }, (_, i) => ids[i % ids.length]);
  const r = addPlaylists(old, [{ name: 'Lang', tracks }]);
  assert.ok(r.pages.length >= 3);
  assert.deepEqual(checkPlaylists(old, r.buf, [{ name: 'Lang', tracks }], r.ids), []);
});

test('Fehler statt kaputter Datei: unbekannter Track, leerer Name', () => {
  const old = load(FIX);
  assert.throws(() => addPlaylists(old, [{ name: 'X', tracks: [999999] }]), /Track 999999/);
  assert.throws(() => addPlaylists(old, [{ name: ' ', tracks: [] }]), /ohne Namen/);
});

test('Echter Stick (nur lokal): anhängen, rücklesen, nur Kopfseite und neue Seiten geändert', { skip: !fs.existsSync(REAL) && 'private Fixture fehlt' }, () => {
  const old = load(REAL), db = RB.parse(old), lp = new DataView(old).getUint32(4, true);
  const lists = [{ name: 'WAVR Test', tracks: db.tracks.slice(0, 40).map((t) => t.id) }];
  const r = addPlaylists(old, lists);
  assert.deepEqual(checkPlaylists(old, r.buf, lists, r.ids), []);
  assert.deepEqual(unchangedExceptHeader(old, r.buf, r.pages, lp), []); // rekordbox zeigt mit next schon auf die freie Seite
});
