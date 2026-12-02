// P4: Filter-/Ähnlichkeits-Engine – Library-Filter, Suche über alle Playlists, Merkliste, Ähnliche Tracks, Planer-Quelle und Rahmen.
import { assert, eq } from './run.mjs';
import { open, loadXml, genXml } from './helpers.mjs';
import { loadGolden } from './cues.test.mjs';
export default [
  { name: 'Filter, Suche über alle Playlists, Merkliste', fn: async ({ page, url }) => {
    await open(page, url); await loadXml(page, genXml('match.xml', ['--n', '80']));
    const n0 = await page.evaluate(() => state.view.length);
    await page.click('#btnFlt'); await page.fill('[data-f=bpmLo]', '120'); await page.fill('[data-f=bpmHi]', '130');
    await page.waitForFunction(() => state.view.every(id => { const b = state.tracks.get(id).bpm; return b >= 120 && b <= 130; }), null, { timeout: 5000 }).catch(() => {});
    const r = await page.evaluate(() => state.view.map(id => state.tracks.get(id).bpm)); assert(r.length < n0 && r.every(b => b >= 120 && b <= 130), 'BPM-Filter');
    await page.selectOption('[data-f=keyComp]', '8A'); assert(await page.evaluate(() => state.view.every(id => ['8A', '7A', '9A', '8B'].includes(state.tracks.get(id).cam))), 'Key-kompatibel');
    await page.click('[data-f=reset]'); eq(await page.evaluate(() => state.view.length), n0, 'zurückgesetzt');
    await page.keyboard.press('Escape');
    const other = await page.evaluate(() => { const inPl = new Set(state.playlists[0].ids); return [...state.tracks.values()].find(t => !inPl.has(t.id)).title; });
    await page.fill('#q', other); eq(await page.evaluate(() => state.view.length), 0, 'nicht in dieser Playlist');
    await page.click('#qAll'); assert(await page.evaluate(() => state.view.length) >= 1, 'in allen Playlists gefunden');
    await page.fill('#q', ''); await page.evaluate(() => { state.qAll = false; state.focus = state.view[0]; renderAll(); document.activeElement.blur(); });
    await page.keyboard.press('m'); await page.click('[data-pl="-2"]'); eq(await page.evaluate(() => state.view.length), 1, 'Merkliste');
    await page.reload(); await page.waitForFunction(() => typeof S === 'object'); eq(await page.evaluate(() => S.stars.length), 1, 'Merkliste gespeichert');
  } },
  { name: 'Ähnliche Tracks: Score, Gewichte, ins Set; Planer mit Anzahl, Merkliste, Ausschluss', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    const m = await page.evaluate(() => findMatches(state.tracks.get('1'), { n: 5 }).map(x => [x.t.title, x.s, x.why]));
    eq(m.length, 2, 'zwei Kandidaten'); assert(m.every(x => x[1] >= 0 && x[1] <= 100), 'Score 0–100');
    eq(await page.evaluate(() => findMatches(state.tracks.get('1'), { w: { bpm: 1 } })[0].t.title), 'groove122.wav', 'nur BPM: 122 liegt näher an 126 als 132');
    await page.evaluate(() => { state.focus = '1'; renderAll(); }); await page.click('[data-act=match]');
    await page.waitForSelector('#modal .mi'); await page.click('#modal [data-mset]'); eq(await page.evaluate(() => PLAN.ids.length), 1, 'ins Set');
    await page.evaluate(() => { closeModal(); toggleStar(state.tracks.get('2'), true); toggleStar(state.tracks.get('3'), true); setView('plan'); PLAN.pls = new Set([-2]); PLAN.ids = []; PLAN.frame = 'count'; PLAN.count = 2; buildSet(); });
    eq(await page.evaluate(() => PLAN.ids.sort()), ['2', '3'], 'Merkliste als Quelle, Anzahl 2');
    await page.click('[data-excl="2"]'); await page.evaluate(() => buildSet());
    assert(await page.evaluate(() => !PLAN.ids.includes('2')), 'ausgeschlossen bleibt draußen');
  } },
];
