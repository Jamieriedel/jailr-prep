// Service Worker: neue Version wird erkannt, Hinweis „Neu laden“, danach läuft die neue Version, alte Caches sind weg.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { assert, eq } from './run.mjs';
import { TMP } from './helpers.mjs';
function copyDist(ROOT, dir) { fs.mkdirSync(dir, { recursive: true }); for (const f of fs.readdirSync(path.join(ROOT, 'dist'))) fs.copyFileSync(path.join(ROOT, 'dist', f), path.join(dir, f)); }
// a "new deploy": other build version in page and worker, CSP hash recomputed like build.py does
function bump(dir, from, to) {
  let h = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').split(from).join(to);
  const sc = h.match(/<script>([\s\S]*?)<\/script>/)[1];
  h = h.replace(/script-src 'sha256-[^']+'/, `script-src 'sha256-${crypto.createHash('sha256').update(sc).digest('base64')}'`);
  fs.writeFileSync(path.join(dir, 'index.html'), h);
  fs.writeFileSync(path.join(dir, 'sw.js'), fs.readFileSync(path.join(dir, 'sw.js'), 'utf8').split(from).join(to));
}
export default [
  { name: 'Neue Version: Hinweis, Neu laden, alte Caches gelöscht', fn: async ({ page, srv, url, ROOT }) => {
    const dir = path.join(TMP, 'sw-site'); copyDist(ROOT, dir); srv.dir = dir;
    try {
      await page.goto(url + '?notour');
      const v1 = await page.evaluate(() => BUILD);
      await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(async () => { await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }); });
      eq(await page.evaluate(() => caches.keys()), ['jailr-prep-' + v1], 'Cache v1');
      const v2 = v1.replace(/-.*/, '-testneu1');
      bump(dir, v1, v2);
      await page.evaluate(() => UPD.reg.update());
      await page.waitForSelector('#upd', { timeout: 15000 });
      assert(/Neue Version/.test(await page.textContent('#upd')), 'Text');
      eq(await page.evaluate(() => BUILD), v1, 'vor dem Klick noch alte Version');
      await Promise.all([page.waitForEvent('load', { timeout: 15000 }), page.click('#updGo')]);
      await page.waitForFunction(() => typeof BUILD === 'string');
      eq(await page.evaluate(() => BUILD), v2, 'nach dem Neu laden neue Version');
      await page.waitForFunction(v => caches.keys().then(k => k.join() === 'jailr-prep-' + v), v2, { timeout: 10000 });
      assert(!(await page.$('#upd')), 'kein Hinweis mehr');
    } finally { srv.dir = null; }
  } },
  { name: 'Offline: letzte Version kommt aus dem Cache', fn: async ({ page, ctx, srv, url, ROOT }) => {
    const dir = path.join(TMP, 'sw-off'); copyDist(ROOT, dir); srv.dir = dir;
    try {
      await page.goto(url + '?notour');
      await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(async () => { await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }); });
      await ctx.setOffline(true);
      await page.reload();
      assert(await page.isVisible('.hero h1'), 'App offline sichtbar');
      await ctx.setOffline(false);
    } finally { srv.dir = null; }
  } },
];
