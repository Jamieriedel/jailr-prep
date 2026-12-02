// C3–C6: Abschnitte, Kurven, Fixpunkte/Must-plays, Regeln mit Stärke, Regel-Profile.
import { assert, eq } from './run.mjs';
import { open, loadXml, genXml } from './helpers.mjs';
const setup = async (page, url) => { await open(page, url); await loadXml(page, genXml('rules.xml', ['--n', '150', '--seed', '3'])); await page.evaluate(() => { setView('plan'); PLAN.pls = new Set([-1]); PLAN.ids = []; }); };
const build = page => page.evaluate(() => { buildSet(); return PLAN.ids.map(id => { const t = state.tracks.get(id); return { id, bpm: t.bpm, cam: t.cam, artist: t.artist, genre: t.genre }; }); });
export default [
  { name: 'Abschnitte mit BPM-Bereich und Dauer; BPM-Kurve; Energiekurve abschaltbar', fn: async ({ page, url }) => {
    await setup(page, url);
    await page.evaluate(() => { PLAN.secs = [{ name: 'Langsam', min: 20, bpmLo: 110, bpmHi: 122, e: 2, key: 'any', w: 200 }, { name: 'Schnell', min: 20, bpmLo: 136, bpmHi: 150, e: 5, key: 'any', w: 200 }]; });
    const ids = await build(page); const T = await page.evaluate(() => planTimes().map(x => x.s + x.L / 2));
    const first = ids.filter((x, i) => T[i] < 20 * 60), last = ids.filter((x, i) => T[i] >= 20 * 60);
    assert(first.filter(x => x.bpm <= 123).length >= first.length * 0.8, 'Abschnitt 1 langsam: ' + first.map(x => x.bpm));
    assert(last.filter(x => x.bpm >= 135).length >= last.length * 0.8, 'Abschnitt 2 schnell: ' + last.map(x => x.bpm));
    assert(Math.abs(await page.evaluate(() => planTimes().reduce((a, x) => a + x.L, 0)) - 40 * 60) < 6 * 60, 'Dauer aus den Abschnitten');
    await page.evaluate(() => { PLAN.secs = []; PLAN.bpmTpl = 'rise'; PLAN.bpmPts = Array.from({ length: CN }, (_, j) => 116 + 24 * j / (CN - 1)); PLAN.min = 60; });
    const r = await build(page); const half = Math.floor(r.length / 2), avg = a => a.reduce((x, y) => x + y.bpm, 0) / a.length;
    assert(avg(r.slice(half)) > avg(r.slice(0, half)) + 6, 'BPM-Kurve steigt');
    await page.evaluate(() => { PLAN.bpmPts = null; PLAN.eOn = false; }); await build(page);
    assert(await page.evaluate(() => PLAN.ids.length > 3), 'ohne Energiekurve trotzdem ein Set');
  } },
  { name: 'Must-plays (irgendwo, Position, Bereich) und Fixieren', fn: async ({ page, url }) => {
    await setup(page, url);
    const pick = await page.evaluate(() => { const ids = poolIds(); return [ids[5], ids[40], ids[77]]; });
    await page.evaluate(p => { const k = id => mKey(state.tracks.get(id)); PLAN.must = [{ k: k(p[0]), mode: 'any' }, { k: k(p[1]), mode: 'pos', i: 3 }, { k: k(p[2]), mode: 'range', lo: 6, hi: 8 }]; }, pick);
    await build(page); const ids = await page.evaluate(() => PLAN.ids);
    assert(ids.includes(pick[0]), 'irgendwo'); eq(ids.indexOf(pick[1]), 2, 'Position 3'); const r = ids.indexOf(pick[2]); assert(r >= 5 && r <= 7, 'Bereich 6–8: ' + (r + 1));
  } },
  { name: 'Regeln: max. BPM-Sprung, Key-Varianten, Artist-Abstand, Regel-Profil speichern/laden', fn: async ({ page, url }) => {
    await setup(page, url);
    await page.evaluate(() => { RU().bpm.max = 3; RU().bpm.str = 200; PLAN.tol = 2; });
    let r = await build(page); const jumps = r.slice(1).map((x, i) => Math.abs(x.bpm - r[i].bpm));
    assert(jumps.filter(j => j > 3).length <= 1, 'max. Sprung meist eingehalten: ' + jumps.map(j => j.toFixed(1)));
    await page.evaluate(() => { PLAN.rules = null; RU().key.str = 200; RU().key.pm1 = 0; RU().key.diag = 0; RU().key.ab = 0; });
    const off0 = await page.evaluate(ids => ids.slice(1).filter((x, i) => ['+1', '−1', 'A↔B', 'diagonal'].includes(keyRel0(parseKey(ids[i].cam), parseKey(x.cam)).k)).length, r);
    r = await build(page); const off = await page.evaluate(ids => ids.slice(1).filter((x, i) => ['+1', '−1', 'A↔B', 'diagonal'].includes(keyRel0(parseKey(ids[i].cam), parseKey(x.cam)).k)).length, r);
    assert(off < off0 || off <= 1, `abgeschaltete Key-Varianten seltener: vorher ${off0}, jetzt ${off}`);
    await page.evaluate(() => { window.prompt = () => 'Streng'; }); await page.click('summary:has-text("Mehr Optionen")').catch(() => {}); await page.evaluate(() => { PLAN.tab = 'rul'; PLAN.open.v = true; renderPlan(); });
    await page.click('[data-p=ruleSave]'); await page.click('[data-p=ruleReset]'); eq(await page.evaluate(() => RU().key.pm1), 1, 'Standard');
    await page.click('[data-p="ruleLoad:0"]'); eq(await page.evaluate(() => [RU().key.pm1, RU().key.str]), [0, 200], 'Profil geladen');
    await page.click('[data-p=undo]'); eq(await page.evaluate(() => RU().key.pm1), 1, 'rückgängig');
  } },
];
