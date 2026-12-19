// Ladepunkt: rekordbox und Player laden einen Track auf den ersten Memory Cue. Der darf nicht der Emergency Loop am Ende sein.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadAt, isOurLoad, LOAD_NAME } from '../../src/core/cues/plan.js';

const ct = { A: 0.05, L0: 200, L1: 207 };
const rowsA = (nw) => [{ k: 'A', act: nw == null ? 'bleibt' : 'neu', nw }, { k: 'L', act: 'neu', nw: 200 }];

test('Ladepunkt: liegt auf dem neuen Start (A)', () => {
  assert.equal(loadAt([], ct, rowsA(0.05)), 0.05);
});
test('Ladepunkt: eigener Hot Cue A bleibt, Ladepunkt geht dorthin', () => {
  assert.equal(loadAt([{ num: 0, type: 0, start: 12.3, name: 'Mein Start' }], ct, rowsA(null)), 12.3);
});
test('Ladepunkt: eigener Memory Cue davor, dann keiner von uns', () => {
  assert.equal(loadAt([{ num: -1, type: 0, start: 0.05, name: '' }], ct, rowsA(0.05)), null);
});
test('Ladepunkt: eigener Memory Cue erst später, unserer trotzdem', () => {
  assert.equal(loadAt([{ num: -1, type: 4, start: 100, end: 102, name: 'Mein Loop' }], ct, rowsA(0.05)), 0.05);
});
test('Ladepunkt: alter Ladepunkt und alter Emergency Loop zählen nicht als eigene', () => {
  const m = [{ num: -1, type: 0, start: 0, name: LOAD_NAME }, { num: -1, type: 4, start: 0, end: 4, name: 'Emergency Loop 16 Beats' }];
  assert.equal(loadAt(m, ct, rowsA(0.05)), 0.05);
  assert.ok(isOurLoad(LOAD_NAME) && !isOurLoad('Start'));
});
test('Ladepunkt: nie hinter dem Emergency Loop', () => {
  assert.equal(loadAt([{ num: 0, type: 0, start: 250, name: '' }], ct, rowsA(null)), null);
});
