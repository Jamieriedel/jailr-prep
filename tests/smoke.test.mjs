import { assert, eq } from './run.mjs';
import { open, loadXml, genXml } from './helpers.mjs';
export default [
  { name: 'Startseite lädt ohne Fehler, CSP streng', fn: async ({ page, url }) => {
    await open(page, url);
    const csp = await page.$eval('meta[http-equiv="Content-Security-Policy"]', m => m.content);
    assert(/connect-src 'none'/.test(csp), 'connect-src muss none sein: ' + csp);
    assert(/default-src 'none'/.test(csp) && /script-src 'sha256-/.test(csp), 'CSP');
    assert(await page.isVisible('.hero h1'), 'Hero sichtbar');
  } },
  { name: 'Kein fetch/XHR möglich (CSP blockt)', allowErrors: true, fn: async ({ page, url }) => {
    await open(page, url);
    const r = await page.evaluate(async () => { try { await fetch('https://example.com'); return 'ok'; } catch (e) { return 'blocked'; } });
    eq(r, 'blocked', 'fetch');
  } },
  { name: 'rekordbox-XML laden: Tracks, Playlists, Ordner', fn: async ({ page, url }) => {
    await open(page, url);
    await loadXml(page, genXml('smoke.xml', ['--n', '60']));
    const r = await page.evaluate(() => ({ n: state.tracks.size, pl: state.playlists.map(p => [p.folder.join('/'), p.name, p.ids.length]) }));
    eq(r.n, 60, 'Tracks');
    eq(r.pl, [['Gigs', 'Samstag Ü30', 40], ['', 'All by Location', 20]], 'Playlists');
    await page.waitForSelector('#tb tr.r');
  } },
  { name: 'Mobil: Startseite und Liste bedienbar', ctx: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: 'de-DE' }, fn: async ({ page, url }) => {
    await open(page, url);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    assert(sw <= 391, 'kein horizontales Scrollen, scrollWidth=' + sw);
    await loadXml(page, genXml('smoke.xml', ['--n', '60']));
    await page.waitForSelector('#tb tr.r');
  } },
];
