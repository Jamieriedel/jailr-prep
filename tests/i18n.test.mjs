// Zweisprachigkeit: Browser-Sprache als Standard, Umschalten in beide Richtungen ohne Reste, Nutzerdaten bleiben unberührt.
import fs from 'node:fs';
import path from 'node:path';
import { assert, eq } from './run.mjs';
import { open, loadXml, genXml } from './helpers.mjs';
const EN = { viewport: { width: 1440, height: 900 }, locale: 'en-US' };
const KNOWN = /^(Abm|Ebm|BPM|kbps|hinoko®|JAILR Prep.*|rekordbox.*|Test|Loop \{N\}:\{N\}|Version.*|\{N\}A → .*)$/; // names and units that stay as they are
export default [
  { name: 'Wörterbuch: Platzhalter passen', fn: async ({ ROOT }) => {
    const dir = path.join(ROOT, 'src/i18n'); let n = 0;
    for (const f of fs.readdirSync(dir)) for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')))) {
      n++; const c = (s, x) => s.split(x).length - 1;
      assert(c(v, '{Q}') === c(k, '{Q}'), `{Q} in „${k}“`);
      assert(c(v, '{N}') <= c(k, '{N}'), `{N} in „${k}“`);
      assert(v.trim() || k.trim() === '', `leer: ${k}`);
    }
    assert(n > 900, 'Einträge: ' + n);
  } },
  { name: 'Englischer Browser: App startet englisch', ctx: EN, fn: async ({ page, url }) => {
    await open(page, url);
    eq(await page.evaluate(() => document.documentElement.lang), 'en', 'lang');
    assert(/Every track ready for the mix/.test(await page.textContent('.hero h1')), 'Hero EN');
    assert(/Load rekordbox XML/.test(await page.textContent('.hero .row')), 'Knopf EN');
  } },
  { name: 'Deutscher Browser: App startet deutsch', fn: async ({ page, url }) => {
    await open(page, url);
    eq(await page.evaluate(() => document.documentElement.lang), 'de', 'lang');
    assert(/Jeder Track bereit/.test(await page.textContent('.hero h1')), 'Hero DE');
  } },
  { name: 'Umschalten DE → EN → DE ohne Reste, Wahl bleibt gespeichert', fn: async ({ page, url }) => {
    await open(page, url);
    await loadXml(page, genXml('i18n-t.xml', ['--n', '30'])); await page.waitForSelector('#tb tr.r'); await page.waitForTimeout(300);
    const de = await page.evaluate(() => document.body.innerText);
    await page.click('[data-lang=en]');
    const en = await page.evaluate(() => document.body.innerText);
    assert(/Analyse playlist/.test(en) && !/Playlist analysieren/.test(en), 'EN aktiv');
    assert(/Samstag Ü30/.test(en), 'Playlist-Name unverändert');
    const miss = (await page.evaluate(() => [...LANG.miss])).filter(x => !KNOWN.test(x) && !/[\/\\]|\.\w{2,4}$|\.xml|Samstag|Gigs/.test(x));
    eq(miss, [], 'fehlende Übersetzungen');
    await page.reload(); await page.waitForFunction(() => typeof LANG === 'object');
    eq(await page.evaluate(() => LANG.cur), 'en', 'gespeichert');
    await loadXml(page, genXml('i18n-t.xml', ['--n', '30'])); await page.waitForSelector('#tb tr.r'); await page.waitForTimeout(300);
    await page.evaluate(() => I18N.set('de'));
    const back = await page.evaluate(() => document.body.innerText);
    const nt = x => x.replace(/\d+ ms/g, '').replace(/\n[^\n]*geladen[^\n]*$/, ''); eq(nt(back), nt(de), 'wieder genau deutsch');
  } },
  { name: 'Track-Titel werden nie übersetzt', ctx: EN, fn: async ({ page, url, ROOT }) => {
    await open(page, url);
    const xml = fs.readFileSync(genXml('i18n-t.xml', ['--n', '30']), 'utf8').replace(/Name="[^"]*" Artist/, 'Name="Fertig" Artist');
    const f = path.join(path.dirname(genXml('i18n-t.xml')), 'i18n-title.xml'); fs.writeFileSync(f, xml);
    await page.setInputFiles('#inXml', f); await page.waitForSelector('.ttx .ti');
    assert(await page.evaluate(() => [...document.querySelectorAll('.ttx .ti')].some(e => e.textContent === 'Fertig')), 'Titel „Fertig“ bleibt');
  } },
];
