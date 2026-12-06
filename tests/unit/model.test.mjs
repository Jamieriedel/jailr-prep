// Datenmodell v1 (ADR-003): Aufbau, Prüfung, Migration, JSON-fest.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../src/core/model/index.js';

const sample = () => {
  const lib = M.library({ source: { kind: 'rekordbox-xml', name: 'collection.xml', product: '7.2.20' } });
  M.addTrack(lib, {
    id: 'j1', refs: { rekordbox: '101' }, title: 'Eins', artist: 'A', duration: 300, bpm: 128, rating: 4,
    files: [{ location: 'file://localhost/Users/x/eins.mp3', path: '/Users/x/eins.mp3', size: 123, kind: 'MP3 File' }],
    grid: [{ t: 0.05, bpm: 128, beat: 1 }, { t: 120.05, bpm: 127.5, beat: 1 }],
    cues: [
      { slot: 0, start: 0.05, name: 'Start', color: [40, 226, 20], origin: 'jailr' },
      { slot: 7, start: 100, end: 107.5, name: 'Loop' },
      { start: 30, extra: { Foo: 'bar' } },
    ],
    extra: { Grouping: 'x', Mix: '' },
  });
  M.addTrack(lib, { id: 'j2', title: 'Zwei', duration: 200 });
  const set = M.folder({ id: 'f1', name: 'Gigs' });
  set.children.push(M.playlist({ id: 'p1', name: 'Freitag', trackIds: ['j2', 'j1', 'j2'] }));
  lib.playlists.children.push(set, M.playlist({ id: 'p2', name: 'Lose' }));
  lib.sets.push({ id: 's1', name: 'Warmup', entries: [{ trackId: 'j1', note: 'langer Mix' }] });
  return lib;
};

test('Standardwerte und Typen', () => {
  const t = M.track({ id: 'x', bpm: '128.00', rating: 7, duration: 'kaputt' });
  assert.equal(t.bpm, 128);
  assert.equal(t.rating, 5);
  assert.equal(t.duration, 0);
  assert.equal(t.ratingOrigin, 'rekordbox');
  assert.deepEqual(t.cues, []);
  assert.throws(() => M.track({}), /ohne id/);
  const c = M.cue({ start: 12 });
  assert.equal(c.kind, 'memory');
  assert.equal(c.slot, null);
  assert.equal(c.end, null);
  assert.equal(M.cue({ slot: 3, start: 1 }).kind, 'hot');
});

test('Beispiel-Library ist gültig und übersteht JSON unverändert', () => {
  const lib = sample();
  assert.deepEqual(M.check(lib), []);
  const back = JSON.parse(JSON.stringify(lib));
  assert.deepEqual(back, lib);
  assert.deepEqual(M.check(back), []);
  assert.deepEqual(lib.order, ['j1', 'j2']);
  assert.deepEqual(lib.tracks.j1.cues[2].extra, { Foo: 'bar' });
});

test('addTrack ersetzt bei gleicher ID, Reihenfolge bleibt', () => {
  const lib = sample();
  M.addTrack(lib, { id: 'j1', title: 'Neu' });
  assert.deepEqual(lib.order, ['j1', 'j2']);
  assert.equal(lib.tracks.j1.title, 'Neu');
});

test('Playlists in Baum-Reihenfolge mit Ordnerpfad', () => {
  const r = [...M.walkPlaylists(sample().playlists)].map((x) => [x.path.join('/'), x.node.name, x.node.trackIds.length]);
  assert.deepEqual(r, [['Gigs', 'Freitag', 3], ['', 'Lose', 0]]);
});

test('Prüfung findet, was beim Export schaden würde', () => {
  const msgs = (f) => { const lib = sample(); f(lib); return M.check(lib).map((x) => x.msg); };
  assert.ok(msgs((l) => l.tracks.j1.cues.push(M.cue({ slot: 0, start: 5 }))).includes('Slot doppelt belegt'));
  assert.ok(msgs((l) => { l.tracks.j1.cues[1].end = 99; }).includes('Loop-Ende nicht nach dem Start'));
  assert.ok(msgs((l) => { l.tracks.j1.cues[0].slot = 8; }).includes('Slot außerhalb A–H'));
  assert.ok(msgs((l) => { l.tracks.j1.cues[0].start = 400; }).includes('Start hinter dem Ende'));
  assert.ok(msgs((l) => l.tracks.j1.cues.push(M.cue({ start: 5, active: true }))).includes('Active Loop ohne Ende'));
  assert.ok(msgs((l) => { l.tracks.j1.grid.reverse(); }).includes('Grid nicht aufsteigend'));
  assert.ok(msgs((l) => { l.tracks.j1.grid[0].bpm = 0; }).some((m) => m.startsWith('Grid-Punkt ungültig')));
  assert.ok(msgs((l) => { l.tracks.j1.cues[0].origin = 'pioneer'; }).includes('Herkunft ungültig'));
  assert.ok(msgs((l) => l.playlists.children[1].trackIds.push('nix')).includes('unbekannter Track nix'));
  assert.ok(msgs((l) => l.sets[0].entries.push({ trackId: 'weg', note: '' })).includes('unbekannter Track weg'));
  assert.ok(msgs((l) => l.order.push('j1')).includes('order enthält doppelte IDs'));
  assert.ok(msgs((l) => { l.playlists.children[1].id = 'f1'; }).includes('Knoten-ID doppelt'));
  assert.deepEqual(M.check(null), [{ where: 'library', msg: 'keine Library' }]);
});

test('Rating: Sterne ↔ rekordbox-Wert', () => {
  assert.deepEqual([0, 51, 102, 153, 204, 255].map(M.starsFromRb), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(M.starsToRb), [0, 51, 102, 153, 204, 255]);
  assert.equal(M.slotLetter(0), 'A');
  assert.equal(M.slotLetter(7), 'H');
});

test('Migration: aktuelle Version bleibt, neuere und fremde werden abgelehnt', () => {
  const lib = sample();
  assert.equal(M.migrate(lib), lib);
  assert.throws(() => M.migrate({ ...lib, schema: M.SCHEMA + 1 }), /neueren JAILR-Version/);
  assert.throws(() => M.migrate({ tracks: {} }), /Schema-Version fehlt/);
  assert.throws(() => M.migrate(null), /Schema-Version fehlt/);
});

test('Migration läuft Schritt für Schritt und lässt das Original in Ruhe', () => {
  const v1 = sample();
  const chain = { 1: (l) => ({ ...l, a: 1 }), 2: (l) => ({ ...l, b: l.a + 1 }) };
  const v3 = M.migrate(v1, 3, chain);
  assert.equal(v3.schema, 3);
  assert.equal(v3.b, 2);
  assert.equal(v1.schema, 1);
  assert.equal(v1.a, undefined);
  assert.throws(() => M.migrate(v1, 3, { 1: chain[1] }), /Migration von Schema 2 fehlt/);
});
