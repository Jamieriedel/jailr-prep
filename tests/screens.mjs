// Screenshots Desktop + Mobil als Regressionsbasis bzw. für Berichte: node tests/screens.mjs <label> [scale]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { serve } from './run.mjs';
import { open } from './helpers.mjs';
import { loadGolden } from './cues.test.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const label = process.argv[2] || 'aktuell', scale = +(process.argv[3] || 1);
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'docs', 'screens', label);
fs.mkdirSync(OUT, { recursive: true });
const srv = await serve(), br = await chromium.launch();
const shots = async (name, ctxOpt, lang) => {
  const ctx = await br.newContext({ ...ctxOpt, locale: lang }), page = await ctx.newPage();
  const snap = async n => { await page.waitForTimeout(400); await page.evaluate(() => { document.querySelector('#toasts').innerHTML = ''; }); await page.screenshot({ path: path.join(OUT, `${name}-${n}.png`) }); };
  await open(page, srv.url); await snap('1-start');
  await loadGolden(page, srv.url); await page.evaluate(() => { state.focus = [...state.tracks.keys()][0]; renderAll(); }); await snap('2-tracks');
  await page.evaluate(() => { setView('plan'); PLAN.pls = new Set([-1]); PLAN.min = 10; buildSet(); }); await snap('3-planer');
  await page.evaluate(() => setView('master')); await page.evaluate(() => closeModal()); await snap('4-master');
  await ctx.close();
};
await shots('desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: scale }, 'de-DE');
await shots('mobil', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: scale }, 'de-DE');
if (process.env.LANGS) await shots('desktop-en', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: scale }, 'en-US');
await br.close(); srv.close(); console.log('Screenshots in', OUT);
