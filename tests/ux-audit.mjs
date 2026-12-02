// UX-/Barrierefreiheits-Durchlauf: Kernaufgaben aus drei Perspektiven, Screenshots und axe-core-Prüfung je Bildschirm.
// node tests/ux-audit.mjs <label>   → docs/screens/<label>/… und docs/screens/<label>/axe.json
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { serve } from './run.mjs';
import { open, genXml, loadXml } from './helpers.mjs';
import { loadGolden } from './cues.test.mjs';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const label = process.argv[2] || 'ux', OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'docs', 'screens', label);
fs.mkdirSync(OUT, { recursive: true });
const srv = await serve(), br = await chromium.launch(), report = {};
const STEPS = [ // [persona, step name, setup]
  ['einsteiger', '1-start', async p => { await open(p, srv.url); }],
  ['einsteiger', '2-tour', async p => { await p.evaluate(() => openModal('tour', { i: 0 })); }],
  ['rekordbox', '3-geladen', async p => { await p.evaluate(() => closeModal()); await loadGolden(p, srv.url); await p.evaluate(() => { state.focus = null; renderAll(); }); }],
  ['rekordbox', '4-track', async p => { await p.evaluate(() => { state.focus = '1'; renderAll(); }); }],
  ['rekordbox', '5-export', async p => { await p.evaluate(() => { for (const t of state.tracks.values()) t.manual = { cue: true }; openModal('xml'); }); }],
  ['serato', '6-serato', async p => { await p.evaluate(() => { closeModal(); openModal('serato'); }); }],
  ['alle', '7-planer-leer', async p => { await p.evaluate(() => { closeModal(); setView('plan'); PLAN.ids = []; renderPlan(); }); }],
  ['alle', '8-planer-set', async p => { await p.evaluate(() => { PLAN.pls = new Set([-1]); PLAN.min = 10; buildSet(); }); }],
  ['alle', '9-master', async p => { await p.evaluate(() => { setView('master'); }); }],
  ['alle', '10-einstellungen', async p => { await p.evaluate(() => { closeModal(); setView('prep'); openModal('settings'); }); }],
];
for (const [dev, ctxo] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['mobil', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
  const ctx = await br.newContext({ ...ctxo, locale: 'de-DE' }), p = await ctx.newPage();
  for (const [who, name, fn] of STEPS) {
    await fn(p); await p.waitForTimeout(450); await p.evaluate(() => { const t = document.querySelector('#toasts'); if (t) t.innerHTML = ''; });
    await p.screenshot({ path: path.join(OUT, `${dev}-${name}.png`) });
    await p.addScriptTag({ content: AXE }).catch(() => p.evaluate(AXE));
    const r = await p.evaluate(async () => { const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'best-practice'], resultTypes: ['violations'] }); return r.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help, ex: v.nodes.slice(0, 3).map(n => n.target.join(' ')) })); }).catch(e => [{ id: 'axe-error', n: 0, help: e.message }]);
    report[`${dev}-${name}`] = r;
  }
  await ctx.close();
}
await br.close(); srv.close();
fs.writeFileSync(path.join(OUT, 'axe.json'), JSON.stringify(report, null, 1));
const sum = {}; for (const v of Object.values(report)) for (const x of v) { sum[x.id] = sum[x.id] || { impact: x.impact, n: 0, help: x.help }; sum[x.id].n += x.n; }
console.log(Object.entries(sum).sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `${String(v.n).padStart(4)}  ${k} (${v.impact}) – ${v.help}`).join('\n') || 'keine Verstöße');
