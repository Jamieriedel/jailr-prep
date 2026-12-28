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
const RB_ONE = path.join(root, 'third-party/rekordbox-pdb/one-song-export.pdb'); // von rekordbox geschrieben (MIT, siehe README dort)
const RB_BIG = path.join(root, 'third-party/rekordbox-pdb/bigger-export.pdb');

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

for (const [name, file] of [['ein Track', RB_ONE], ['12 Tracks, Datei größer als next_unused_page', RB_BIG]]) {
  test(`rekordbox-Export (${name}): anhängen, rücklesen, nur Kopf und neue Seiten geändert, Generation wie rekordbox`, () => {
    const old = load(file), db = RB.parse(old), dv = new DataView(old), lp = dv.getUint32(4, true);
    const lists = [{ name: 'WAVR Set', tracks: db.tracks.map((t) => t.id).reverse() }];
    const r = addPlaylists(old, lists);
    assert.deepEqual(checkPlaylists(old, r.buf, lists, r.ids), []);
    assert.deepEqual(unchangedExceptHeader(old, r.buf, r.pages, lp), []);
    const nv = new DataView(r.buf);
    assert.equal(nv.getUint32(0x14, true), dv.getUint32(0x14, true) + 1); // Sequenz +1
    for (const p of r.pages) {
      const type = nv.getUint32(p * lp + 8, true), t = [...Array(dv.getUint32(8, true)).keys()].map((i) => 0x1c + i * 16).find((o) => dv.getUint32(o, true) === type);
      let g = 0, q = dv.getUint32(t + 8, true); for (;;) { g = Math.max(g, dv.getUint32(q * lp + 0x10, true)); if (q === dv.getUint32(t + 12, true)) break; q = dv.getUint32(q * lp + 12, true); }
      assert.equal(nv.getUint32(p * lp + 0x10, true), g + 1);
      assert.ok(p >= dv.getUint32(0x0c, true) || dv.getUint32(t + 4, true) === p, `Seite ${p} kommt nicht aus next_unused/empty_candidate`);
    }
  });
}

test('Stick ohne Playlists: Indexseite zeigt danach auf die erste Datenseite', () => {
  // Aus einem rekordbox-Export einen Stick ohne Playlists machen: Tabellen 7 und 8 bestehen nur aus ihrer Indexseite
  const b = new Uint8Array(load(RB_ONE).slice(0)), dv = new DataView(b.buffer), lp = dv.getUint32(4, true);
  for (let i = 0; i < dv.getUint32(8, true); i++) {
    const o = 0x1c + i * 16, type = dv.getUint32(o, true);
    if (type !== 7 && type !== 8) continue;
    const first = dv.getUint32(o + 8, true), empty = dv.getUint32(o + 4, true);
    b.fill(0, dv.getUint32(o + 12, true) * lp, (dv.getUint32(o + 12, true) + 1) * lp);
    dv.setUint32(o + 12, first, true); dv.setUint32(first * lp + 12, empty, true); dv.setUint32(first * lp + 0x28 + 4, 0x03ffffff, true);
  }
  const old = b.buffer, db = RB.parse(old);
  assert.equal(db.tree.length, 0); assert.equal(db.entries.length, 0);
  const lists = [{ name: 'Erstes Set', tracks: db.tracks.map((t) => t.id) }];
  const r = addPlaylists(old, lists);
  assert.deepEqual(checkPlaylists(old, r.buf, lists, r.ids), []);
  const nv = new DataView(r.buf);
  for (let i = 0; i < nv.getUint32(8, true); i++) {
    const o = 0x1c + i * 16, type = nv.getUint32(o, true);
    if (type !== 7 && type !== 8) continue;
    const first = nv.getUint32(o + 8, true), data = nv.getUint32(first * lp + 0x28 + 4, true);
    assert.equal(nv.getUint32(first * lp + 12, true), data, 'next der Indexseite');
    assert.equal(nv.getUint32(o + 12, true), data, 'letzte Seite');
  }
});
