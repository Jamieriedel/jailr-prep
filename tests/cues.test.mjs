// Regressionsschutz für Cue-Logik, Loop-Qualität, Quantize-Prüfung und Energie: synthetische Tracks mit bekanntem Grid,
// Ergebnis wird mit tests/fixtures/golden.json verglichen (neu erzeugen: UPDATE_GOLDEN=1 node tests/run.mjs cues).
import fs from 'node:fs';
import path from 'node:path';
import { assert, eq } from './run.mjs';
import { open, audioLib, genAudio, addAudio, analyzeAll } from './helpers.mjs';
const G = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'golden.json');
const TRACKS = [
  { name: 'techno126.wav', args: ['--bpm', '126', '--offset', '0.25'] },
  { name: 'groove122.wav', args: ['--bpm', '122', '--offset', '0.4', '--layout', 'groove', '--swing', '0.3', '--seed', '3'] },
  { name: 'short132.wav', args: ['--bpm', '132', '--offset', '0.1', '--layout', 'short', '--seed', '5'] },
];
export async function snapshot(page) {
  return page.evaluate(() => [...state.tracks.values()].map(t => {
    const c = computeCues(t), ct = cueTimes(t), r3 = x => x == null ? null : Math.round(x * 1000) / 1000;
    return { title: t.title, A: c.A, B: c.B, D: c.D, X: c.X, F: c.F, G: c.G, L: c.L, LB: c.LB, lErr: c.lErr, conf: c.conf, flags: c.flags, info: c.info,
      times: Object.fromEntries(Object.entries(ct).filter(([k]) => k !== 'c').map(([k, v]) => [k, r3(v)])),
      grid: gridState(t), stars: stars(t), score: t.analysis.score, lufs: t.analysis.lufs, phase: t.analysis.phase, off: t.analysis.off, valid: validate(t) };
  }));
}
export async function loadGolden(page, url) {
  const items = TRACKS.map(x => { const a = genAudio(x.name, x.args); return { file: a.file, bpm: a.truth.bpm, offset: a.truth.offset, dur: a.truth.dur, title: x.name }; });
  await open(page, url);
  await page.setInputFiles('#inXml', audioLib('golden.xml', items));
  await page.waitForFunction(() => state.tracks.size === 3);
  await addAudio(page, items.map(x => x.file));
  const st = await analyzeAll(page);
  assert(st.every(x => x.status === 'done'), 'Analyse: ' + JSON.stringify(st));
  return snapshot(page);
}
export default [
  { name: 'Cues, Loop, Grid und Energie unverändert (golden)', fn: async ({ page, url }) => {
    const snap = await loadGolden(page, url);
    if (process.env.UPDATE_GOLDEN || !fs.existsSync(G)) { fs.mkdirSync(path.dirname(G), { recursive: true }); fs.writeFileSync(G, JSON.stringify(snap, null, 1)); console.log('    golden.json geschrieben'); }
    const gold = JSON.parse(fs.readFileSync(G, 'utf8'));
    for (let i = 0; i < gold.length; i++) eq(snap[i], gold[i], 'Track ' + gold[i].title);
  } },
  { name: 'Cue-Plausibilität auf synthetischem Track', fn: async ({ page, url }) => {
    const snap = await loadGolden(page, url);
    for (const s of snap) {
      eq(s.valid, [], s.title + ' validate');
      assert(s.A <= s.F && s.F < s.G, s.title + ' A ≤ G < H');
      assert(s.LB >= 4, s.title + ' Loop-Länge');
    }
    const t = snap[0]; // techno126: Kick ab Takt 1 → A auf Takt 0, H am Outro (Takt 88) oder Trackende
    eq(t.A, 0, 'A techno');
    eq(t.grid, [], 'Grid ok (synthetisch exakt)');
  } },
];
