// Cues von Hand setzen: nächster Schritt, Partner nachrücken, entfernen, C/E ohne Loop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analysedTrack } from './helpers.mjs';
import { DEFAULTS } from '../../src/core/constants.js';
import { setSettings } from '../../src/core/settings.js';
import { computeCues } from '../../src/core/cues/cues.js';
import { cueTimes, isHl, validate } from '../../src/core/cues/plan.js';
import { PADS, nextStep, offWith, offWithout, pushPartner, removable } from '../../src/core/cues/place.js';
import { seratoEntries } from '../../src/core/formats/serato.js';

test('nextStep: vom gesetzten Pad zum nächsten Buchstaben, ein leeres Pad wird selbst gesetzt', () => {
  const at = { A: 0, B: 32, H1: null, D: 64, H2: null, X: 80, F: 120, G: 136 };
  assert.deepEqual(nextStep('A', at), { from: 'A', to: 'B' });
  assert.deepEqual(nextStep('B', at), { from: 'B', to: 'H1' });
  assert.deepEqual(nextStep('H1', at), { from: 'B', to: 'H1' });      // C ist leer: ab B
  assert.deepEqual(nextStep('G', at), { from: 'G', to: 'F' });        // nach H kommt nichts mehr, also G davor
  assert.deepEqual(nextStep('B', at, 'X'), { from: 'B', to: 'X' });   // ausdrücklich gewähltes Ziel
  assert.equal(nextStep('L', at), null);
});

test('pushPartner: D bleibt vor F, G bleibt vor H', () => {
  const c = { A: 0, D: 40, X: 56, F: 100, G: 116 };
  assert.deepEqual(pushPartner(c, 'D', 48, 200, 16), {});
  assert.deepEqual(pushPartner(c, 'D', 60, 200, 16), { X: 76 });
  assert.deepEqual(pushPartner(c, 'X', 30, 200, 16), { D: 14 });
  assert.deepEqual(pushPartner(c, 'G', 90, 200, 32), { F: 58 });
  assert.deepEqual(pushPartner(c, 'F', 190, 200, 32), { G: 200 });
  assert.deepEqual(pushPartner(c, 'B', 190, 200, 32), {});
});

test('entfernen: nur freiwillige Cues, Liste bleibt sauber', () => {
  assert.deepEqual(PADS.filter(removable), ['B', 'H1', 'D', 'H2', 'X']);
  assert.deepEqual(offWith(null, 'D'), ['D']);
  assert.deepEqual(offWith(['D', 'quatsch', 'A'], 'B'), ['B', 'D']);
  assert.equal(offWithout(['D'], 'D'), null);
});

test('computeCues: entfernte Cues fehlen, von Hand gesetzt gewinnt auch gegen den Cue-Stil', async () => {
  setSettings({ ...DEFAULTS });
  const t = await analysedTrack({ bpm: 128 }), auto = computeCues(t);
  assert.ok(auto.B != null && auto.D != null);
  const c = computeCues({ ...t, manual: { off: ['B'] } });
  assert.equal(c.B, null);
  for (const k of ['A', 'D', 'X', 'F', 'G']) assert.equal(c[k], auto[k], k);
  assert.deepEqual(validate({ ...t, manual: { off: ['X'], ok: true } }), []);
  try {
    setSettings({ ...DEFAULTS, skip: ['B'] });
    assert.equal(computeCues({ ...t, manual: {} }).B, null);
    assert.equal(computeCues({ ...t, manual: { B: auto.B } }).B, auto.B);
  } finally { setSettings({ ...DEFAULTS }); }
});

test('C ohne Loop: normaler Hot Cue, in Serato auf Platz C, der eigene alte Loop verschwindet', async () => {
  setSettings({ ...DEFAULTS });
  const t = await analysedTrack({ bpm: 128 }), txt = (e) => new TextDecoder().decode(e.data);
  const loop = { ...t, manual: { H1: 8, ok: true } }, cue = { ...t, manual: { H1: 8, H1B: 0, ok: true } };
  assert.equal(isHl(cueTimes(loop), 'H1'), true);
  assert.equal(isHl(cueTimes(cue), 'H1'), false);
  assert.equal(cueTimes(cue).H1, cueTimes(loop).H1);
  assert.deepEqual(validate(cue), []);
  const a = seratoEntries(loop, []).entries, own = (l, n) => l.filter((e) => e.name === n && txt(e).includes('Highlight 1'));
  assert.equal(own(a, 'LOOP').length, 1); assert.equal(own(a, 'CUE').length, 0);
  const b = seratoEntries(cue, a).entries;
  assert.equal(own(b, 'LOOP').length, 0); assert.equal(own(b, 'CUE').length, 1); assert.equal(own(b, 'CUE')[0].data[1], 2);
  const back = seratoEntries(loop, b).entries;
  assert.equal(own(back, 'LOOP').length, 1); assert.equal(own(back, 'CUE').length, 0);
});
