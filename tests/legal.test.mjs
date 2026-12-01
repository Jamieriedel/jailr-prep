// A4/A7: Anzeige sichtbar gekennzeichnet, Rechtslinks vollständig, rekordbox-Menüs in beiden Sprachen, Entwürfe klar markiert.
import fs from 'node:fs';
import path from 'node:path';
import { assert, eq } from './run.mjs';
import { open } from './helpers.mjs';
export default [
  { name: 'hinoko als „Anzeige“ sichtbar, Links zu Impressum/Datenschutz/Nutzungsbedingungen', fn: async ({ page, url }) => {
    await open(page, url);
    const ad = await page.$eval('.hin .adtag', e => ({ t: e.textContent, vis: e.offsetWidth > 0 }));
    eq(ad, { t: 'Anzeige', vis: true }, 'Anzeige');
    const links = await page.$$eval('.foot-legal a', a => a.map(x => x.textContent));
    eq(links, ['Impressum', 'Datenschutz', 'Nutzungsbedingungen'], 'Links');
    await page.click('[data-lang=en]');
    eq(await page.textContent('.hin .adtag'), 'Ad', 'Ad (EN)');
  } },
  { name: 'rekordbox-Menünamen in beiden Sprachen', fn: async ({ page, url }) => {
    await open(page, url);
    await page.evaluate(() => openModal('guide', { n: 1, total: 1, name: 'X', mode: 'new', file: { name: 'JAILR Prep.xml', fresh: true } }));
    const t = await page.textContent('#modal');
    for (const k of ['Voreinstellungen → Betrachten → Layout', 'Preferences → View → Layout', 'In Sammlung importieren', 'Import To Collection', 'Wiedergabeliste importieren', 'Import Playlist']) assert(t.includes(k), k);
  } },
  { name: 'Rechtstext-Entwürfe sind als ENTWURF markiert und nicht im Deploy', fn: async ({ ROOT }) => {
    const d = path.join(ROOT, 'legal-entwurf');
    for (const f of ['datenschutz.html', 'nutzungsbedingungen.html']) assert(fs.readFileSync(path.join(d, f), 'utf8').includes('ENTWURF – von Jamie zu prüfen'), f);
    for (const f of ['privacy.html', 'terms.html']) assert(fs.readFileSync(path.join(d, f), 'utf8').includes('DRAFT – Jamie to review'), f);
    assert(!fs.readFileSync(path.join(ROOT, 'scripts/deploy.sh'), 'utf8').includes('legal-entwurf'), 'Deploy kopiert keine Entwürfe');
  } },
];
