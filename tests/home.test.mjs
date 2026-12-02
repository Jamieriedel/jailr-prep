// Startseite jederzeit erreichbar, nichts geht verloren; zuletzt geladene XML bleibt nach dem Neuladen.
import { assert, eq } from './run.mjs';
import { open, loadXml, genXml } from './helpers.mjs';
export default [
  { name: 'Logo → Startseite, „Weiter mit …“ zurück, Stand bleibt; nach Neuladen weiter mit letzter XML', fn: async ({ page, url }) => {
    const xml = genXml('home.xml', ['--n', '20', '--seed', '3']);
    await open(page, url); await loadXml(page, xml);
    await page.evaluate(() => { state.focus = state.order[2]; state.filter = 'all'; for (const t of state.tracks.values()) t.manual = { cue: true }; renderAll(); });
    const n = await page.evaluate(() => state.tracks.size);
    await page.click('#btnHome');
    assert(await page.isVisible('.hero'), 'Startseite sichtbar'); assert(await page.isHidden('#bar'), 'Leiste weg');
    assert(/Weiter mit/.test(await page.textContent('[data-act=resume]')), 'Weiter-Knopf');
    eq(await page.evaluate(() => document.querySelectorAll('#main .btn.primary').length), 1, 'ein Hauptknopf');
    await page.click('[data-act=resume]');
    assert(await page.isVisible('#tb'), 'Liste wieder da'); eq(await page.evaluate(() => [state.tracks.size, state.focus === state.order[2]]), [n, true], 'Stand erhalten');
    await page.evaluate(() => setView('plan')); await page.click('#btnHome'); assert(await page.isVisible('.hero') && await page.isHidden('#plan'), 'aus dem Planer zur Startseite');
    await page.waitForTimeout(400); await page.reload(); await page.waitForFunction(() => typeof state === 'object');
    await page.waitForSelector('[data-act=lastxml]'); await page.click('[data-act=lastxml]');
    await page.waitForFunction(n => state.tracks.size === n, n); assert(await page.isVisible('#tb'), 'nach Neuladen weiter');
  } },
];
