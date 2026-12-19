// Deck-Logik: Beat-Positionen, Sync, Phase, Beat Jump, Loop, Uhr, Waveform.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beatPos, beatTime, snapBeat, bpmAt, jumpBeats, loopBeats, syncRate, alignPhase, tempoPct, deckClock, waveBands, heardPos } from '../../src/core/play/deck.js';

const grid = (bpm, first = 0.1, bars = 64) => ({ db: Array.from({ length: bars }, (_, i) => first + (i * 240) / bpm) });
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≈ ${b}`);

test('Beat-Position und Zeit sind Umkehrungen, auch vor und nach dem Grid', () => {
  const a = grid(120); // 1 Beat = 0,5 s
  near(beatPos(a, 0.1), 0);
  near(beatPos(a, 0.6), 1);
  near(beatPos(a, 2.35), 4.5);
  near(beatPos(a, 0), -0.2);
  near(beatPos(a, a.db[63] + 1), 63 * 4 + 2);
  for (const q of [0, 1.25, 7, 100.5]) near(beatPos(a, beatTime(a, q)), q);
  near(snapBeat(a, 0.84), 0.6);
  near(bpmAt(a, 10), 120);
});

test('Beat Jump und Loop bleiben im Raster', () => {
  const a = grid(128);
  const b = 60 / 128;
  near(jumpBeats(a, 0.1 + 3.5 * b, 4), 0.1 + 7.5 * b);
  near(jumpBeats(a, 0.1 + 8 * b, -16), 0.1 - 8 * b);
  const [s, e] = loopBeats(a, 0.1 + 5.7 * b, 8);
  near(s, 0.1 + 5 * b); near(e, 0.1 + 13 * b);
});

test('Sync: Tempo-Faktor mit Grenze, halbes und doppeltes Tempo', () => {
  near(syncRate(128, 124), 128 / 124);
  near(syncRate(140, 124, 0.08), 1.08);
  near(syncRate(140, 124, 0.16), 140 / 124);
  near(syncRate(128, 64, 0.08), 1); // doppelt
  near(syncRate(70, 140, 0.08), 1); // halb
  assert.equal(syncRate(0, 120), 1);
  assert.equal(tempoPct(1.0234), 2.3);
  assert.equal(tempoPct(0.96), -4);
});

test('Phase: Folge-Deck rückt höchstens einen halben Beat', () => {
  const m = grid(120), s = grid(120, 0.3);
  // Master genau auf dem Beat, Folge-Deck 0,2 Beat danach → zurück auf den Beat
  const t = alignPhase(m, 0.6, s, 0.3 + 0.5 * 2.2);
  const q = beatPos(s, t); near(q, Math.round(q));
  near(t, 0.3 + 0.5 * 2);
  // 0,8 Beat danach → nach vorn auf den nächsten
  near(alignPhase(m, 0.6, s, 0.3 + 0.5 * 2.8), 0.3 + 0.5 * 3);
});

test('Uhr: Position über Tempo-Wechsel und Sprünge', () => {
  const c = deckClock();
  c.seek(0, 10); c.start(100);
  near(c.pos(102), 12);
  c.setRate(102, 1.5);
  near(c.pos(104), 15);
  c.stop(104); near(c.pos(200), 15);
  c.seek(200, 3); c.start(201); near(c.pos(202), 4.5);
});

test('Waveform in drei Bändern: Bass, Mitten, Höhen getrennt', () => {
  const sr = 22050, x = new Float32Array(sr);
  for (let i = 0; i < sr; i++) x[i] = i < sr / 2 ? 0.8 * Math.sin((2 * Math.PI * 60 * i) / sr) : 0.8 * Math.sin((2 * Math.PI * 8000 * i) / sr);
  const w = waveBands(x, sr, 100);
  assert.equal(w.lo.length, 100);
  near(w.pps, 22050 / 221, 1e-9);
  const avg = (v, s, e) => v.slice(s, e).reduce((p, q) => p + q, 0) / (e - s);
  assert.ok(avg(w.lo, 10, 40) > 3 * avg(w.hi, 10, 40), 'Bass vorn');
  assert.ok(avg(w.hi, 60, 90) > 3 * avg(w.lo, 60, 90), 'Höhen hinten');
});

test('heardPos: Anzeige um die Ausgabe-Latenz zurück', () => {
  assert.equal(heardPos(10, 0), 10);
  assert.equal(heardPos(10, -0.1), 10);
  assert.ok(Math.abs(heardPos(10, 0.2) - 9.8) < 1e-9);
  assert.ok(Math.abs(heardPos(10, 0.2, 1.08) - 9.784) < 1e-9); // schneller gespielt: mehr Track-Zeit in der Leitung
  assert.equal(heardPos(0.1, 0.25), 0); // nie vor den Anfang
  // im Loop 8–10: kurz nach dem Rücksprung hört man noch das Loop-Ende
  assert.ok(Math.abs(heardPos(8.05, 0.2, 1, [8, 10]) - 9.85) < 1e-9);
  assert.ok(Math.abs(heardPos(9, 0.2, 1, [8, 10]) - 8.8) < 1e-9);
  // Position außerhalb des Loops: kein Umbruch
  assert.ok(Math.abs(heardPos(7.1, 0.2, 1, [8, 10]) - 6.9) < 1e-9);
});
