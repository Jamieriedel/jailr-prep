// Konten bleiben ohne Server unsichtbar; „Problem melden“ nur mit Adresse, Mail mit Version, Browser und Problemliste.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { assert, eq } from './run.mjs';
import { TMP, open, loadXml, genXml } from './helpers.mjs';
export function variant(ROOT, name, patch) { // build with another config.json into its own folder
  const dir = path.join(TMP, name); fs.mkdirSync(dir, { recursive: true });
  const cfg = { ...JSON.parse(fs.readFileSync(path.join(ROOT, 'src/config.json'), 'utf8')), ...patch }, cf = path.join(dir, 'config.json');
  fs.writeFileSync(cf, JSON.stringify(cfg));
  execFileSync('python3', ['src/build.py', path.join(dir, 'index.html')], { cwd: ROOT, env: { ...process.env, JAILR_CONFIG: cf } });
  for (const f of fs.readdirSync(path.join(ROOT, 'dist'))) if (f !== 'index.html') fs.copyFileSync(path.join(ROOT, 'dist', f), path.join(dir, f));
  return dir;
}
export default [
  { name: 'Ohne Server: keine Konto-Oberfläche', fn: async ({ page, url }) => {
    await open(page, url);
    assert(!(await page.$('#btnAcc')), 'Konto-Knopf entfernt');
    await page.evaluate(() => openModal('account'));
    assert(!(await page.isVisible('#modalBg.on')), 'Konto-Dialog öffnet nicht');
    await page.evaluate(() => openModal('settings'));
    const txt = await page.textContent('#modal');
    assert(!/Konto|anmelden|Account/i.test(txt), 'Einstellungen ohne Konto');
    const body = await page.evaluate(() => document.body.innerText);
    assert(!/Konto|Anmelden/.test(body), 'nirgends Konto');
  } },
  { name: 'Ohne Support-Adresse: kein „Problem melden“', fn: async ({ page, url }) => {
    await open(page, url);
    assert(await page.$eval('#btnReport', b => b.hidden), 'versteckt');
    assert(!(await page.$('[data-report]')), 'kein Link');
  } },
  { name: 'Mit Adresse: Mail mit Version, Browser, CSV-Hinweis', fn: async ({ page, srv, url, ROOT }) => {
    srv.dir = variant(ROOT, 'rep', { support: 'support@example.test' });
    try {
      await open(page, url);
      await loadXml(page, genXml('rep.xml', ['--n', '12']));
      await page.click('[data-report]');
      await page.waitForSelector('#repDesc');
      await page.fill('#repDesc', 'Export bricht ab');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-rep=go]')]);
      // headless Chromium names downloads with non-ASCII names "download"; check the content instead
      const csv = fs.readFileSync(await dl.path(), 'utf8');
      assert(csv.startsWith('\ufeffTitel;Artist;Status;Problem;Was tun'), 'CSV-Inhalt');
      const mail = await page.evaluate(() => REP.mail('Export bricht ab', 'x.csv'));
      assert(mail.startsWith('mailto:support%40example.test?subject='), mail.slice(0, 60));
      const body = decodeURIComponent(mail.split('body=')[1]);
      for (const k of ['Export bricht ab', 'JAILR Prep 4.', 'Browser: Chrome', 'Tracks: 12', 'Anhang: x.csv']) assert(body.includes(k), 'fehlt: ' + k);
      assert(!/Users|Music|file:/.test(body), 'keine Pfade in der Mail');
      assert(await page.isVisible('#repAfter'), 'Text zum Kopieren');
      const csp = await page.$eval('meta[http-equiv="Content-Security-Policy"]', m => m.content);
      assert(/connect-src 'none'/.test(csp), 'CSP bleibt');
    } finally { srv.dir = null; }
  } },
];
