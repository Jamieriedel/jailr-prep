// Analyse, Quantize-Prüfung und Cue-Logik in Node, an synthetischen Klick-Tracks mit bekannter Wahrheit.
// Die Sollwerte der Cues sind dieselben, die der Browser-Export in tests/e2e/golden/export-alle.xml schreibt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysedTrack, pcmBuffer } from './helpers.mjs';
import { analyzePcm } from '../../src/core/analysis/analyze.js';
import { gridBeats, downbeats } from '../../src/core/analysis/grid.js';
import { computeCues } from '../../src/core/cues/cues.js';
import { cueTimes, validate, slotState, needsConfirm, isOurLoop, blocked } from '../../src/core/cues/plan.js';
import { gridState, gridOn, fixedTempos } from '../../src/core/cues/quantize.js';
import { S, setSettings } from '../../src/core/settings.js';
import { DEFAULTS, ALG_V } from '../../src/core/constants.js';

const ms = (x) => Math.round(x * 1000) / 1000;
const times = (ct) => Object.fromEntries(['A', 'B', 'D', 'X', 'F', 'G', 'L0', 'L1'].map((k) => [k, ct[k] == null ? null : ms(ct[k])]));

test('Grid: Beats und Downbeats aus dem rekordbox-Tempo', () => {
  const t = { tempos: [{ t: 0.5, bpm: 120, beat: 1 }] };
  const b = gridBeats(t, 10);
  assert.deepEqual(b.slice(0, 3), [[0, 4], [0.5, 1], [1, 2]]); // ein Beat vor dem ersten Grid-Punkt wird ergänzt
  assert.equal(b.length, 20);
  assert.deepEqual(downbeats(t, 10), [0.5, 2.5, 4.5, 6.5, 8.5]);
  assert.deepEqual(gridBeats({ tempos: [] }, 10), []);
});

test('Analyse: sauberes Grid, Werte plausibel', async () => {
  const t = await analysedTrack({ bpm: 128 });
  const a = t.analysis;
  assert.equal(a.v, ALG_V);
  assert.equal(a.rms.length, 64);                     // 64 Takte
  assert.equal(a.off, 0);                             // WAV: kein Encoder-Delay
  assert.ok(Math.abs(a.grid.res) < 3, `res ${a.grid.res}`);
  assert.equal(a.phase, 0);
  assert.ok(a.lufs < -5 && a.lufs > -30, `lufs ${a.lufs}`);
  assert.ok(a.score > 30 && a.score < 90, `score ${a.score}`);
  assert.deepEqual(gridState(t), []);
});

test('Analyse: Grid 15 ms zu früh wird erkannt und für den Export korrigierbar', async () => {
  const t = await analysedTrack({ bpm: 124, firstBeat: 0.065, gridStart: 0.05, seed: 2 });
  assert.ok(t.analysis.grid.res > 10 && t.analysis.grid.res < 20, `res ${t.analysis.grid.res}`);
  const gs = gridState(t);
  assert.equal(gs[0].k, 'shift');
  assert.match(gs[0].l, /Grid liegt 1\d ms zu früh/);
  assert.equal(gridOn(t), false);                     // korrigiert wird nur auf Wunsch
  t.manual = { grid: true };
  assert.equal(gridOn(t), true);
  const ft = fixedTempos(t);
  assert.equal(ft.length, 1);
  assert.ok(Math.abs(ft[0].t - 0.065) < 0.003, `neues Inizio ${ft[0].t}`);
  assert.equal(ft[0].bpm, 124);
});

test('Analyse: Fehlerfälle', async () => {
  const short = new Float32Array(22050 * 10);
  await assert.rejects(analyzePcm({ tempos: [{ t: 0, bpm: 120, beat: 1 }], bpm: 120, srate: 44100 }, pcmBuffer(short, 22050)), (e) => e.code === 'decode');
  const t = await analysedTrack({ bpm: 128 });
  await assert.rejects(analyzePcm(t, pcmBuffer(t.render.pcm, 22050), { maxMin: 1 }), (e) => e.code === 'toolong' && /1 Minuten/.test(e.message));
});

test('Cues: dieselben Zeiten wie im Browser-Export (Golden File)', async () => {
  setSettings({ ...DEFAULTS });
  const t = await analysedTrack({ bpm: 128 });
  assert.deepEqual(times(cueTimes(t)), { A: 0.05, B: 30.05, D: 30.05, X: 60.05, F: 90.05, G: 105.05, L0: 108.8, L1: 116.3 });
  const c = computeCues(t);
  assert.equal(c.conf, 'high');
  assert.equal(c.LB, 16);
  assert.deepEqual(validate(t), []);
  assert.equal(needsConfirm(t), false);
  const t2 = await analysedTrack({ bpm: 124, firstBeat: 0.065, gridStart: 0.05, seed: 2 });
  assert.deepEqual(times(cueTimes(t2)), { A: 0.05, B: 31.018, D: 31.018, X: 61.985, F: 92.953, G: 108.437, L0: 112.308, L1: 120.05 });
});

test('Cues: Einstellungen wirken (Mix-Out-Fenster 16 Takte)', async () => {
  const t = await analysedTrack({ bpm: 128 });
  try {
    setSettings({ ...DEFAULTS, mixBars: 16 });
    const c = computeCues(t);
    assert.equal(c.G - c.F, 16);
  } finally { setSettings({ ...DEFAULTS }); }
  const c = computeCues(t);
  assert.equal(c.G - c.F, 8);
  assert.equal(S.mixBars, 8);
});

test('Cues: Korrekturen von Hand gehen vor', async () => {
  const t = await analysedTrack({ bpm: 128 });
  t.manual = { A: 4, G: 60 };
  const c = computeCues(t);
  assert.equal(c.A, 4);
  assert.equal(c.G, 60);
  assert.equal(c.F, 52);
  assert.equal(c.manual, true);
  assert.equal(ms(cueTimes(t).A), ms(0.05 + 4 * 4 * 60 / 128));
});

test('Slots: eigene Cues bleiben, außer „überschreiben“ ist an', async () => {
  const t = await analysedTrack({ bpm: 128 });
  t.marks = [{ num: 0, type: 0, start: 1.0, name: 'Mein A' }, { num: -1, type: 4, start: 100, end: 101, name: 'Emergency Loop 8 Beats' }];
  setSettings({ ...DEFAULTS });
  assert.equal(slotState(t, 'A'), 'kept');
  assert.equal(slotState(t, 'B'), 'set');
  assert.equal(slotState(t, 'L'), 'repl');            // eigener Loop von JAILR wird ersetzt
  assert.ok(isOurLoop('Emergency Loop 16 Beats') && isOurLoop('Exit Loop') && !isOurLoop('Mein Loop'));
  // D/F sind ein Paar: ist einer davon belegt, wird der andere nicht geschrieben
  t.marks.push({ num: 3, type: 0, start: 20, name: 'D' });
  assert.match(blocked(t, cueTimes(t), 'X'), /schon mit deinem eigenen Cue belegt/);
  try { setSettings({ ...DEFAULTS, overwrite: true }); assert.equal(slotState(t, 'A'), 'repl'); } finally { setSettings({ ...DEFAULTS }); }
});

test('Prüfung: Cues außerhalb des Tracks werden gemeldet', async () => {
  const t = await analysedTrack({ bpm: 128 });
  t.manual = { A: 70 }; // hinter dem Trackende (64 Takte)
  const v = validate(t);
  assert.ok(v.length > 0, 'keine Meldung');
  assert.ok(v.some((x) => /G liegt vor A|außerhalb/.test(x)), v.join(', '));
});

test('Emergency Loop: standardmäßig aus, die Prüfung meldet dann keine Loop-Fehler', async () => {
  assert.equal(DEFAULTS.writeLoop, false);
  const t = await analysedTrack({ bpm: 128 });
  t.manual = { ok: true, L: 1e6 }; // Loop weit hinter dem Trackende
  try {
    setSettings({ ...DEFAULTS });
    assert.ok(!validate(t).some((x) => /Emergency Loop/.test(x)), validate(t).join(', '));
  } finally { setSettings({ ...DEFAULTS }); t.manual = null; }
});
