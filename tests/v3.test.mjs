// V3: Details am Desktop schließbar und einklappbar, Esc schließt zuerst die Details, 1–5 setzt Energie, ? zeigt die Tastenkürzel.
import { assert, eq } from './run.mjs';
import { loadGolden } from './cues.test.mjs';
export default [
  { name: 'Details: X und Einklappen sichtbar, Esc schließt erst Details, dann Auswahl', fn: async ({ page, url }) => {
    await page.setViewportSize({ width: 1280, height: 900 }); await loadGolden(page, url);
    await page.evaluate(() => { state.focus = '1'; state.sel = new Set(['1', '2']); renderAll(); });
    assert(await page.isVisible('#dClose'), 'X sichtbar'); assert(await page.isVisible('#dMini'), 'Einklappen sichtbar');
    await page.click('#dMini'); assert(await page.isHidden('#tl'), 'eingeklappt'); assert(await page.isVisible('#dTitle'), 'Kopf bleibt');
    eq(await page.evaluate(() => S.dMini), true, 'gemerkt'); await page.keyboard.press('v'); assert(await page.isVisible('#tl'), 'mit V ausgeklappt');
    await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {}); await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Escape'); assert(await page.isHidden('#detail'), 'Esc schließt Details');
    eq(await page.evaluate(() => state.sel.size), 2, 'Auswahl bleibt'); await page.keyboard.press('Escape'); eq(await page.evaluate(() => state.sel.size), 0, 'zweites Esc hebt Auswahl auf');
    await page.evaluate(() => { state.focus = '1'; renderAll(); }); await page.click('#dClose'); assert(await page.isHidden('#detail'), 'X schließt');
  } },
  { name: 'Tasten 1–5 setzen Energie, auch für mehrere; ? zeigt Tastenkürzel', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    await page.evaluate(() => { state.focus = '1'; state.sel = new Set(['1']); renderAll(); document.activeElement.blur(); });
    await page.keyboard.press('4'); eq(await page.evaluate(() => stars(state.tracks.get('1'))), 4, 'ein Track');
    await page.evaluate(() => { state.sel = new Set(['2', '3']); updateSel(); });
    await page.keyboard.press('2'); eq(await page.evaluate(() => ['2', '3'].map(id => stars(state.tracks.get(id)))), [2, 2], 'mehrere');
    await page.keyboard.press('Control+z'); assert(await page.evaluate(() => ['2', '3'].every(id => !state.tracks.get(id).manual?.E)), 'rückgängig');
    await page.keyboard.press('?'); await page.waitForSelector('#modal .keys'); assert(/Energie als Sterne/.test(await page.textContent('#modal')), 'Übersicht');
    await page.click('#modal [data-act=guideOpen]'); await page.waitForFunction(() => /rekordbox/.test(document.querySelector('#modal h2')?.textContent || ''));
  } },
];
