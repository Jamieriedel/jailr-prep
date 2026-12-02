// V1: große Collection – Planer mit 480 Minuten ohne Absturz und ohne eingefrorene Seite, Export, Analyse ohne großen Fingerabdruck im Speicher.
import { assert, eq } from './run.mjs';
import { open, loadXml, genXml } from './helpers.mjs';
import { loadGolden } from './cues.test.mjs';
export default [
  { name: 'Planer: 3000 Tracks, 480 Minuten, mit Hinweis statt Einfrieren', fn: async ({ page, url }) => {
    await open(page, url); await loadXml(page, genXml('big3000.xml', ['--n', '3000', '--seed', '7']));
    const t0 = Date.now();
    await page.evaluate(() => { setView('plan'); PLAN.pls = new Set([-1]); PLAN.min = 480; buildSet(); });
    assert(await page.isVisible('#busy'), 'Hinweis „Set wird gebaut“');
    await page.waitForFunction(() => !PLAN.busy && PLAN.ids.length > 0, null, { timeout: 60000 });
    const ms = Date.now() - t0, [n, tot] = await page.evaluate(() => [PLAN.ids.length, planTimes().reduce((a, x) => a + x.L, 0)]);
    assert(ms < 20000, 'dauert ' + ms + ' ms'); assert(Math.abs(tot - 480 * 60) < 15 * 60, 'Länge ' + Math.round(tot / 60) + ' min'); assert(n > 60, n + ' Tracks');
    assert(await page.isHidden('#busy'), 'Hinweis wieder weg');
    const x = await page.evaluate(() => { setView('prep'); state.cur = -1; renderAll(); openModal('xml'); const cx = exportCtx(), s = buildXmlDoc(cx); return [cx.plans.length, selfCheckXml(s, cx).length]; });
    eq(x, [3000, 0], 'Export der ganzen Collection');
  } },
  { name: 'Analyse: Fingerabdruck nur in der Datenbank, Cues gleich, Detail lädt ihn nach', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    const r = await page.evaluate(() => [...state.tracks.values()].map(t => [!!t.analysis.bf, !!t.analysis.sp, !!t.analysis.uq]));
    eq(r, [[false, true, true], [false, true, true], [false, true, true]], 'schlank im Speicher');
    await page.evaluate(() => { state.focus = '1'; renderAll(); });
    await page.waitForFunction(() => !!bRows(state.tracks.get('1').analysis), null, { timeout: 10000 });
  } },
  { name: 'Hinweis nach unerwartetem Beenden', fn: async ({ page, url }) => {
    await open(page, url); await page.evaluate(() => addEventListener('pagehide', () => localStorage.setItem('jp-alive', String(Date.now())))); // simulates a tab that never closed normally
    await page.goto(url + '?notour'); await page.waitForFunction(() => /unerwartet beendet/.test(document.querySelector('#toasts').textContent), null, { timeout: 5000 });
  } },
];
