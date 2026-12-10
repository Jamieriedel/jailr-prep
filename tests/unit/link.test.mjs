// Stick ↔ Collection zuordnen (Regeln aus v4.0) und gemeinsame JAILR-ID.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { linkTracks, adoptCollectionIds, matchSetToStick } from '../../src/core/adapters/link.js';
import { readRekordboxStick } from '../../src/core/adapters/rekordbox-stick.js';
import { readRekordboxXml } from '../../src/core/adapters/rekordbox-xml.js';
import * as M from '../../src/core/model/index.js';

const C = (id, fname, o = {}) => ({ id, loc: 'file://localhost/Users/j/' + fname, fname, title: '', artist: '', dur: 300, size: 100, ...o });
const S = (id, fname, o = {}) => ({ id, fname, title: '', artist: '', dur: 300, size: 100, ...o });

test('Regeln: Dateiname, Anfang des Namens, Titel + Artist, Länge, Größe', () => {
  const coll = [
    C('a', 'Track One.mp3'), C('b', 'A Very Long Name (Extended Mix).mp3'), C('c', 'x.mp3', { title: 'Song', artist: 'Me' }),
    C('d', 'Twice.mp3', { size: 1 }), C('e', 'Twice.mp3', { size: 2 }), C('f', 'Short.mp3', { dur: 200 }),
    { ...C('g', 'Stick.mp3'), loc: 'file://localhost/Volumes/USB/Stick.mp3' },
  ];
  const m = linkTracks([
    S('1', 'Track One.mp3'), S('2', 'A Very Long Name.mp3'), S('3', 'other.mp3', { title: 'Song', artist: 'ME!' }),
    S('4', 'Twice.mp3', { size: 2 }), S('5', 'Short.mp3'), S('6', 'Stick.mp3'),
  ], coll);
  assert.deepEqual(Object.fromEntries(m), { 1: 'a', 2: 'b', 3: 'c', 4: 'e' });
});

test('zwei Stick-Tracks wollen denselben Collection-Track: keiner bekommt ihn', () => {
  const m = linkTracks([S('1', 'Same.mp3'), S('2', 'Same.mp3'), S('3', 'Same.mp3')], [C('a', 'Same.mp3')]);
  assert.equal(m.size, 0);
});

const fx = (p) => new Uint8Array(fs.readFileSync(p)).buffer;
const reader = (root) => async (rel) => { const f = path.join(root, rel); return fs.existsSync(f) ? fx(f) : null; };

test('Mini-Stick + Collection: gleiche Zuordnung wie in der App, gemeinsame IDs', async () => {
  const root = 'tests/fixtures/generated/stick/JAILRSTICK';
  const stick = (await readRekordboxStick({ pdb: fx(root + '/PIONEER/rekordbox/export.pdb'), read: reader(root), volume: 'JAILRSTICK', idOf: String })).lib;
  const col = readRekordboxXml(fs.readFileSync('tests/fixtures/generated/collection.xml', 'utf8'), { idOf: (x) => x }).lib;
  const { lib, linked } = adoptCollectionIds(stick, col);
  assert.equal(linked, 3);
  assert.deepEqual(lib.order, ['101', '103', '106']); // wie tests/e2e/usb.spec.js: 1→101, 2→103, 3→106
  assert.deepEqual(lib.tracks['103'].refs, { rekordbox: '103', stick: 2 });
  assert.deepEqual([...M.walkPlaylists(lib.playlists)].map((p) => p.node.trackIds), [['103', '101', '106'], ['106']]);
  assert.deepEqual(M.check(lib), []);
  assert.deepEqual(stick.order, ['1', '2', '3'], 'Original unverändert');
});

const REAL = 'tests/fixtures/private';
test('echter Stick + echte Collection (nur lokal): 479 von 479, eindeutig', { skip: !fs.existsSync(REAL + '/stick/PIONEER/rekordbox/export.pdb') && 'nicht hinterlegt' }, async () => {
  const stick = (await readRekordboxStick({ pdb: fx(REAL + '/stick/PIONEER/rekordbox/export.pdb'), read: reader(REAL + '/stick') })).lib;
  const col = readRekordboxXml(fs.readFileSync(REAL + '/rekordbox-2026-12-02.xml', 'utf8')).lib;
  const { lib, linked } = adoptCollectionIds(stick, col);
  assert.equal(linked, 479);
  assert.equal(new Set(lib.order).size, 479);
  assert.deepEqual(M.check(lib), []);
  for (const id of lib.order) { const t = lib.tracks[id], c = col.tracks[id]; assert.ok(c, id); assert.ok(Math.abs(c.duration - t.duration) <= 2, id); }
});

test('Set → Stick: Pfad, Dateiname, Titel + Artist; mehrdeutig oder zu lang → fehlt', () => {
  const stick = [
    { id: 1, path: '/Contents/A/One.mp3', title: 'One', artist: 'A', dur: 300, size: 10 },
    { id: 2, path: '/Contents/B/Two.mp3', title: 'Two', artist: 'B', dur: 300, size: 10 },
    { id: 3, path: '/Contents/C/Three.mp3', title: 'Drei', artist: 'Ç', dur: 200, size: 10 },
    { id: 4, path: '/Contents/D/Dup.mp3', title: 'Dup', artist: 'D', dur: 300, size: 10 },
    { id: 5, path: '/Contents/E/Dup.mp3', title: 'Dup', artist: 'D', dur: 300, size: 10 },
  ];
  const set = [
    { id: 'x3', usbRel: '/contents/c/three.mp3', title: 'egal', artist: '', dur: 999, size: 0 },
    { id: 'x1', fname: 'One.mp3', title: '', artist: '', dur: 301, size: 0 },
    { id: 'x2', path: 'C:\\Music\\other.mp3', title: 'two', artist: 'b', dur: 299, size: 0 },
    { id: 'x9', fname: 'One.mp3', title: 'One', artist: 'A', dur: 100, size: 0 },
    { id: 'xd', fname: 'Dup.mp3', title: 'Dup', artist: 'D', dur: 300, size: 0 },
  ];
  const r = matchSetToStick(set, stick);
  assert.deepEqual(r.ids, [3, 1, 2]);
  assert.deepEqual(r.missing.map((t) => t.id), ['x9', 'xd']);
});
