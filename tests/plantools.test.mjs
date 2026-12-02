// C7/C8/C10 + phrasengenaue Übergänge: ab hier / pro Abschnitt neu, Platzhalter, filterbare Vorschläge, Übergangslänge aus dem Intro,
// Einstieg, Technik und Notiz (bleiben gespeichert), m3u8 und druckbares Set-Sheet.
import fs from 'node:fs';
import { assert, eq } from './run.mjs';
import { open, loadXml, genXml } from './helpers.mjs';
import { loadGolden } from './cues.test.mjs';
export default [
  { name: 'Ab hier neu, Abschnitt neu, Platzhalter füllen, Vorschläge filtern', fn: async ({ page, url }) => {
    await open(page, url); await loadXml(page, genXml('tools.xml', ['--n', '150', '--seed', '5']));
    await page.evaluate(() => { setView('plan'); PLAN.pls = new Set([-1]); PLAN.min = 60; buildSet(); });
    const a = await page.evaluate(() => PLAN.ids.slice());
    await page.evaluate(i => { PLAN.sel = i; PLAN.seed = 9; buildSet(0, 0, { keep: 4, keepSel: 1 }); }, a[3]);
    const b = await page.evaluate(() => PLAN.ids.slice()); eq(b.slice(0, 4), a.slice(0, 4), 'Anfang bleibt'); assert(b.join() !== a.join(), 'Rest neu');
    await page.evaluate(() => { PLAN.secs = [{ name: 'A', min: 30, key: 'any', w: 100 }, { name: 'B', min: 30, key: 'any', w: 100 }]; PLAN.seed = 11; renderPlan(); });
    await page.click('[data-menu=pMenu]'); await page.click('[data-p="secBuild:1"]');
    const c = await page.evaluate(() => { const T = planTimes(); return PLAN.ids.map((id, i) => [id, T[i].s + T[i].L / 2 < 1800]); });
    for (const [id, inA] of c) if (inA) assert(b.includes(id) && b.indexOf(id) === c.findIndex(x => x[0] === id), 'Abschnitt A unverändert');
    await page.evaluate(() => { PLAN.sel = PLAN.ids[2]; renderPlan(); }); await page.click('[data-p=gapAdd]');
    eq(await page.evaluate(() => PLAN.gaps.length), 1, 'Platzhalter'); assert(await page.isVisible('.pgap'), 'sichtbar');
    const n0 = await page.evaluate(() => PLAN.ids.length); await page.click('.pgap [data-p=fillGaps]');
    eq(await page.evaluate(() => [PLAN.ids.length, PLAN.gaps.length]), [n0 + 1, 0], 'gefüllt');
    await page.evaluate(() => { PLAN.sel = PLAN.ids[0]; renderPlan(); }); await page.click('[data-sf=key]');
    const ok = await page.evaluate(() => { const T = planTimes(), tot = T.reduce((x, y) => x + y.L, 0), p = state.tracks.get(PLAN.ids[0]); return suggest(0, planCtx(), T, tot, 'next').every(x => keyCompat(p.key, x.t.key)); });
    assert(ok, 'Filter „passender Key“');
  } },
  { name: 'Übergang: Länge aus dem Intro in ganzen Phrasen, Einstieg ab A, Technik/Notiz gespeichert, Set-Sheet, m3u8', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    await page.evaluate(() => { setView('plan'); PLAN.pls = new Set([-1]); PLAN.ids = ['2', '1', '3']; renderPlan(); });
    const m = await page.evaluate(() => { const X = state.tracks.get('2'), Y = state.tracks.get('1'), a = MIX.plan(X, Y, {}), b = MIX.plan(X, Y, { entry: 'A' }); return [a.L, a.src, introBars(Y), b.L]; });
    eq(m.slice(0, 3), [16, 'intro', 16], 'Länge = Intro (16 Takte = 2 Phrasen)'); assert(m[3] >= 8, 'ab A');
    await page.evaluate(() => { MIX.i = 1; MIX.o[MIX.key(1)] = { tech: 'echo', note: 'Vocal erst nach dem Break' }; planSave(); renderPlan(); });
    assert(/Echo-Out/.test(await page.textContent('.ptr[data-tr="1"]')), 'Technik in der Liste');
    await page.waitForTimeout(500); await page.reload(); await page.waitForFunction(() => typeof state === 'object');
    await loadGolden(page, url); await page.waitForFunction(() => PLAN.ids.length === 3);
    eq(await page.evaluate(() => txOf(1)), { tech: 'echo', note: 'Vocal erst nach dem Break' }, 'nach Neuladen da');
    await page.evaluate(() => { window.print = () => { window.__printed = document.querySelector('#printSheet').innerText; }; printSheet(true); });
    await page.waitForFunction(() => window.__printed); const sh = await page.evaluate(() => window.__printed);
    assert(/groove122[\s\S]*techno126[\s\S]*short132/.test(sh) && /Vocal erst nach dem Break/.test(sh) && /Echo-Out/.test(sh), 'Set-Sheet mit Notiz');
    await page.evaluate(() => { window.__printed = null; printSheet(false); }); await page.waitForFunction(() => window.__printed);
    assert(!/Vocal erst/.test(await page.evaluate(() => window.__printed)), 'ohne Notizen');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { setView('plan'); document.querySelector('[data-p=m3u]').click(); })]);
    assert(fs.readFileSync(await dl.path(), 'utf8').startsWith('#EXTM3U'), 'm3u8');
  } },
];
