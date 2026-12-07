// Cue-Listen in ANLZ-Dateien neu schreiben: alles andere bleibt bitgleich, vorhandene Cues bleiben, Leser der App versteht das Ergebnis.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAnlzDat, buildAnlzExt } from '../fixtures/lib/pioneer.mjs';
import { anlzSections, readCueLists, editCues, checkCueEdit } from '../../src/core/formats/anlz-cues.js';
import { RB } from '../../src/core/formats/rekordbox-pdb.js';

const beats = Array.from({ length: 64 }, (_, i) => ({ n: (i % 4) + 1, bpm: 128, t: 0.1 + i * 60 / 128 }));
const own = [{ hot: 1, start: 0.1 }, { hot: 3, start: 30, end: 33.75, name: 'Mein Loop' }, { hot: 0, start: 60, name: 'Memory eigen' }, { hot: 0, start: 90, end: 97.5, name: 'Emergency Loop 16 Beats' }];
const dat = new Uint8Array(buildAnlzDat({ beats, cues: own }));
const ext = new Uint8Array(buildAnlzExt({ cues: own }));
const ab = (u) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);

test('liest Hot Cues und Memory-Liste aus DAT und EXT', () => {
  const d = readCueLists(dat), x = readCueLists(ext);
  assert.deepEqual(d.map((l) => [l.tag, l.hot, l.entries.length]), [['PCOB', true, 2], ['PCOB', false, 2]]);
  assert.deepEqual(x.map((l) => [l.tag, l.hot, l.entries.length]), [['PCO2', true, 2], ['PCO2', false, 2]]);
  assert.equal(x[1].entries[1].name, 'Emergency Loop 16 Beats');
  assert.deepEqual([x[0].entries[1].loop, x[0].entries[1].start, x[0].entries[1].end], [true, 30000, 33750]);
});

const add = [
  { hot: 2, start: 15000, name: 'Bass Swap', rgb: [176, 124, 255] },
  { hot: 5, start: 45000, end: 48750, loop: true, beats: 8, name: 'Highlight 8 Beats', rgb: [255, 0, 0] },
  { hot: 0, start: 100000, end: 107500, loop: true, beats: 16, name: 'Emergency Loop 16 Beats', status: 4 },
];
const ours = (e) => !e.hot && e.loop && e.name.startsWith('Emergency Loop');

test('EXT: neue Cues dazu, alter eigener Loop raus, eigene Cues bleiben bitgleich', () => {
  const r = editCues(ext, { remove: ours, add });
  assert.equal(r.removed.length, 1);
  const x = readCueLists(r.buf);
  assert.deepEqual(x[0].entries.map((e) => e.hot), [1, 2, 3, 5]);
  assert.deepEqual(x[1].entries.map((e) => [e.start, e.name]), [[60000, 'Memory eigen'], [100000, 'Emergency Loop 16 Beats']]);
  const before = readCueLists(ext);
  assert.deepEqual([...x[0].entries[2].raw], [...before[0].entries[1].raw], 'eigener Hot Loop C unverändert');
  assert.deepEqual(x[0].entries[3].rgb, [255, 0, 0]);
  assert.deepEqual(checkCueEdit(ext, r.buf, r.expect), []);
});

test('DAT: Memory-Reihenfolge neu gezählt, Beatgrid und Waveform bitgleich, App liest es', () => {
  const r = editCues(dat, { remove: (e) => !e.hot && e.loop && e.start === 90000, add });
  assert.deepEqual(checkCueEdit(dat, r.buf, r.expect), []);
  const mem = readCueLists(r.buf)[1].entries, dv = (e) => new DataView(e.raw.buffer, e.raw.byteOffset);
  assert.deepEqual(mem.map((e) => [dv(e).getUint16(0x18), dv(e).getUint16(0x1a)]), [[0xffff, 1], [0, 0xffff]]);
  assert.equal(mem[1].status, 4, 'Active-Markierung kommt mit');
  const a = RB.anlz(ab(r.buf));
  assert.equal(a.beats.length, 64);
  assert.deepEqual(a.cob.filter((c) => c.num >= 0).map((c) => c.num).sort(), [0, 1, 2, 4]);
  assert.equal(anlzSections(r.buf).at(-1).tag, 'PWAV');
});

test('nichts zu tun: Datei bleibt bitgleich, auch die DAT', () => {
  for (const f of [ext, dat]) { const r = editCues(f, { remove: () => false, add: [] }); assert.deepEqual([...r.buf], [...f]); }
});

test('kaputte Dateien werden abgelehnt, nicht „repariert“', () => {
  const bad = ext.slice(); new DataView(bad.buffer).setUint32(8, ext.length + 4);
  assert.throws(() => editCues(bad, { add }), /Länge/);
  assert.throws(() => editCues(new Uint8Array(40), { add }), /keine ANLZ/);
  const cut = ext.slice(0, ext.length - 6); new DataView(cut.buffer).setUint32(8, cut.length);
  assert.throws(() => editCues(cut, { add }), /kaputt|abgeschnitten/);
});

test('Prüfung merkt, wenn ein vorhandener Cue fehlt', () => {
  const r = editCues(ext, { remove: (e) => e.hot === 1, add: [] });
  const want = readCueLists(ext).map((l) => l.entries);
  assert.ok(checkCueEdit(ext, r.buf, want).length > 0);
});
