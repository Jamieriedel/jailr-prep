// Demo-Library: erzeugte Tracks lassen sich lesen, analysieren und bekommen sinnvolle Cues.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pcmBuffer } from './helpers.mjs';
import { analyzePcm } from '../../src/core/analysis/analyze.js';
import { computeCues } from '../../src/core/cues/cues.js';
import { validate } from '../../src/core/cues/plan.js';
import { readRekordboxXml } from '../../src/core/adapters/rekordbox-xml.js';
import { DEMO_TRACKS, DEMO_FIRST, DEMO_SR, renderDemo, demoWav, demoXml, parseForm } from '../../src/core/demo/demo.js';
import { setSettings } from '../../src/core/settings.js';
import { DEFAULTS } from '../../src/core/constants.js';

test('Demo: gleiche Eingabe, gleiche Bytes; WAV-Kopf stimmt', () => {
  const a = renderDemo(DEMO_TRACKS[0]), b = renderDemo(DEMO_TRACKS[0]);
  assert.deepEqual(a.pcm.slice(0, 5000), b.pcm.slice(0, 5000));
  const w = demoWav(a.pcm, a.sr);
  assert.equal(String.fromCharCode(...w.slice(0, 4)), 'RIFF');
  assert.equal(new DataView(w.buffer).getUint32(24, true), DEMO_SR);
  assert.equal(w.length, 44 + a.pcm.length * 2);
});

test('Demo: Collection-XML liest sich wie eine rekordbox-XML', () => {
  const sizes = {}, durs = {};
  for (const t of DEMO_TRACKS) { sizes[t.id] = 1000; durs[t.id] = 180; }
  const { lib, issues } = readRekordboxXml(demoXml(sizes, durs), { idOf: (x) => x });
  const ts = Object.values(lib.tracks);
  assert.equal(ts.length, DEMO_TRACKS.length);
  const t = ts.find((x) => x.title === 'Lagerhalle');
  assert.equal(t.grid[0].bpm, 128);
  assert.equal(t.files[0].path, '/JAILR Demo/Lagerhalle.wav');
  assert.deepEqual(issues, []);
});

for (const spec of [DEMO_TRACKS[0], DEMO_TRACKS[3]]) {
  test(`Demo: ${spec.title} wird analysiert, Grid passt, Cues liegen auf den Abschnitten`, async () => {
    setSettings({ ...DEFAULTS });
    const r = renderDemo(spec);
    const base = { tempos: [{ t: DEMO_FIRST, bpm: spec.bpm, beat: 1 }], dur: r.dur, srate: DEMO_SR, kbps: 352, bpm: spec.bpm, size: 1 };
    const t = { ...base, marks: [], manual: { cue: true }, analysis: await analyzePcm(base, pcmBuffer(r.pcm, DEMO_SR)) };
    assert.ok(Math.abs(t.analysis.grid.res) < 5, `Grid-Rest ${t.analysis.grid.res}`);
    const c = computeCues(t);
    const starts = []; let b = 0; for (const s of parseForm(spec.form)) { starts.push([s.t, b]); b += s.bars; }
    const outro = starts.find(([k]) => k === 'o')[1];
    assert.equal(c.A, 0, 'A am Anfang');
    assert.ok(Math.abs(c.G - outro) <= 1, `H ${c.G} am Outro ${outro}`);
    assert.ok(c.anchors.some((x) => x.id === 'drop1'), 'Anker Drop');
    assert.deepEqual(validate(t), []);
  });
}
