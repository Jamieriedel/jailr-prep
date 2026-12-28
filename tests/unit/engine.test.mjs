// Abspiel-Engine: Varispeed, Keylock (WSOLA), Loop, Sprünge ohne Knacken, Slip, Aufnahme (WAV, CUE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DeckVoice, wavFromChunks, cueSheet } from '../../src/core/play/engine.js';
import { keyRel, shiftKey, bpmGap, matchScore } from '../../src/core/play/match.js';

const SR = 44100;
const sine = (f, sec = 4) => { const x = new Float32Array(SR * sec); for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * f * i) / SR); return x; };
function run(v, n) { const L = new Float32Array(n), R = new Float32Array(n); for (let o = 0; o < n; o += 128) { const l = L.subarray(o, o + 128), r = R.subarray(o, o + 128); v.render(l, r, l.length); } return L; }
function freq(x, from, to) { let z = 0; for (let i = from + 1; i < to; i++) if (x[i - 1] < 0 && x[i] >= 0) z++; return (z * SR) / (to - from); }

test('Varispeed: Tempo ändert Tonhöhe und Geschwindigkeit', () => {
  const v = new DeckVoice(); v.load([sine(440)]); v.setOn(true);
  let y = run(v, SR); assert.ok(Math.abs(v.pos - SR) < 2, 'eine Sekunde'); assert.ok(Math.abs(freq(y, 4000, SR) - 440) < 5);
  v.rate = 1.08; const p0 = v.pos; y = run(v, SR);
  assert.ok(Math.abs(v.pos - p0 - 1.08 * SR) < 2); assert.ok(Math.abs(freq(y, 2000, SR) - 475.2) < 6);
});

test('Keylock: Tempo +8 %, Tonhöhe bleibt', () => {
  const v = new DeckVoice(); v.load([sine(440)]); v.keylock = true; v.rate = 1.08; v.setOn(true);
  const y = run(v, 2 * SR);
  assert.ok(Math.abs(freq(y, SR / 2, 2 * SR) - 440) < 440 * 0.02, `Frequenz ${freq(y, SR / 2, 2 * SR)}`);
  assert.ok(Math.abs(v.pos / SR - 2.16) < 0.06, `Position ${v.pos / SR}`);
  // Pegel bleibt (Overlap-Add mit Hann summiert zu 1)
  let pk = 0; for (let i = SR; i < 2 * SR; i++) pk = Math.max(pk, Math.abs(y[i])); assert.ok(pk > 0.42 && pk < 0.58, `Pegel ${pk}`);
});

test('Loop wird sample-genau umgebrochen, Slip springt danach weiter', () => {
  const v = new DeckVoice(); v.load([sine(100)]); v.setOn(true); v.slip = true;
  v.setLoop([1000, 5000]); run(v, 20000);
  assert.ok(v.pos >= 1000 && v.pos < 5000);
  v.setLoop(null); run(v, 1024);
  assert.ok(Math.abs(v.pos - 21024) < 300, `Slip ${v.pos}`);
});

test('Sprung und Stopp ohne Knacken', () => {
  const v = new DeckVoice(); v.load([sine(220)]); v.setOn(true); run(v, 4096);
  v.jump(SR * 2 + 333); const y = run(v, 2048);
  let mx = 0; for (let i = 1; i < y.length; i++) mx = Math.max(mx, Math.abs(y[i] - y[i - 1]));
  assert.ok(mx < 0.05, `größter Sprung ${mx}`);
  assert.ok(Math.abs(v.pos - (SR * 2 + 333 + 2048 - 96)) < 200);
  v.setOn(false); const z = run(v, 1024); assert.equal(z[1000], 0); assert.ok(Math.abs(z[0]) < 0.5);
  // Quantize-Sprung behält die Phase im Beat
  const w = new DeckVoice(); w.load([sine(220)]); w.pos = 10000 + 0.25 * 22050; w.jumpPhase(50000, 10000, 22050); assert.equal(w.pend, 50000 + 0.25 * 22050);
});

test('Ende des Tracks stoppt', () => {
  const v = new DeckVoice(); v.load([new Float32Array(1000).fill(0.1)]); v.setOn(true); run(v, 2048);
  assert.equal(v.on, false); assert.equal(v.ended, true);
});

test('Aufnahme: WAV-Kopf und CUE-Datei', () => {
  const w = wavFromChunks([new Int16Array([1, -1, 2, -2]), new Int16Array([3, -3])], 48000);
  const dv = new DataView(w.buffer);
  assert.equal(String.fromCharCode(...w.slice(0, 4)), 'RIFF'); assert.equal(dv.getUint32(24, true), 48000); assert.equal(dv.getUint32(40, true), 12); assert.equal(dv.getInt16(52, true), 3);
  const c = cueSheet('Mix.wav', [{ at: 0, title: 'A', artist: 'X' }, { at: 125.5, title: 'B "neu"', artist: 'Y' }]);
  assert.match(c, /FILE "Mix.wav" WAVE/); assert.match(c, /TRACK 02 AUDIO\n    TITLE "B 'neu'"\n    PERFORMER "Y"\n    INDEX 01 02:05:38/);
});

test('Was passt: Key, Tempo, Energie', () => {
  const k = (s) => ({ n: parseInt(s), l: s.slice(-1) });
  assert.equal(keyRel(k('8A'), k('8A')).q, 1);
  assert.equal(keyRel(k('8A'), k('9A')).name, '+1');
  assert.equal(keyRel(k('1A'), k('12A')).name, '−1');
  assert.equal(keyRel(k('8A'), k('8B')).name, 'Dur-Parallele');
  assert.equal(keyRel(k('8A'), k('3A')).name, '+7 (Halbton hoch)');
  assert.equal(keyRel(k('8A'), k('4A')), null);
  assert.deepEqual(shiftKey(k('8A'), 1.06), k('3A')); // +1 Halbton
  assert.deepEqual(shiftKey(k('8A'), 1.02), k('8A'));
  assert.ok(Math.abs(bpmGap(124, 128) - 3.2258) < 1e-3); assert.ok(Math.abs(bpmGap(128, 64)) < 1e-9);
  const cur = { key: k('8A'), bpm: 124, energy: 3 };
  const good = matchScore(cur, { key: k('9A'), bpm: 125, energy: 4 }), bad = matchScore(cur, { key: k('3B'), bpm: 140, energy: 1 });
  assert.ok(good.score > 85 && bad.score < 20, `${good.score} / ${bad.score}`);
});
