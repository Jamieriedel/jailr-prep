// V4: mehrere Tracks auf einmal bearbeiten – Leiste für die Auswahl, „Für alle übernehmen“ bei einem Hinweis, mit Vorschau und Rückgängig.
import { assert, eq } from './run.mjs';
import { loadGolden } from './cues.test.mjs';
export default [
  { name: 'Leiste erscheint ab zwei markierten Tracks; Cues, Energie, Merkliste für alle', fn: async ({ page, url }) => {
    await page.setViewportSize({ width: 1280, height: 900 }); await loadGolden(page, url);
    assert(await page.isHidden('#selBar'), 'ohne Auswahl versteckt');
    await page.evaluate(() => { state.sel = new Set(['1', '2', '3']); updateSel(); });
    assert(await page.isVisible('#selBar'), 'Leiste sichtbar'); assert(/3 ausgewählt/.test(await page.textContent('#selBar')), 'Anzahl');
    await page.click('#selBar [data-bulk=on]'); eq(await page.evaluate(() => ['1', '2', '3'].map(id => cuesOn(state.tracks.get(id)))), [true, true, true], 'Cues an');
    await page.selectOption('#selBar [data-bulke]', '5'); eq(await page.evaluate(() => ['1', '2', '3'].map(id => stars(state.tracks.get(id)))), [5, 5, 5], 'Energie 5');
    await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press('Control+z');
    assert(await page.evaluate(() => ['1', '2', '3'].every(id => !state.tracks.get(id).manual?.E)), 'Energie rückgängig');
    await page.click('#selBar [data-bulk=confirm]'); await page.waitForSelector('#modal [data-act=bulkGo]');
    assert(/3 Tracks/.test(await page.textContent('#modal h2')), 'Vorschau nennt Anzahl'); await page.click('#modal [data-act=bulkGo]');
    eq(await page.evaluate(() => ['1', '2', '3'].map(id => !!state.tracks.get(id).manual?.ok)), [true, true, true], 'bestätigt');
    await page.click('#selBar [data-bulk=star]'); eq(await page.evaluate(() => ['1', '2', '3'].every(id => isStar(state.tracks.get(id)))), true, 'Merkliste');
    await page.click('#selBar [data-selclear]'); assert(await page.isHidden('#selBar'), 'aufgehoben');
  } },
  { name: 'Grid und Key für alle: nur betroffene Tracks, Key geht in den Export, Rückgängig', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    const r = await page.evaluate(() => {
      // two tracks with a forced grid hint, one with a different library key
      const ts = ['1', '2', '3'].map(id => state.tracks.get(id)), gs = gridState;
      window.gridState = t => t.id === '3' ? [] : [{ k: 'off', l: 'Grid daneben' }];
      ts[2].cam = ts[2].cam === '1A' ? '2B' : '1A'; ts[2].keyRaw = ts[2].cam;
      const g = bulkIds('grid', ['1', '2', '3']), k = bulkIds('key', ['1', '2', '3']);
      bulkRun('grid', ['1', '2', '3']); const on = ts.map(t => !!t.manual?.grid);
      bulkRun('key', ['3']); const key = [ts[2].keyRaw, CAM2KEY[keyInfo(ts[2]).cam]];
      const xml = buildXmlDoc(exportCtx()); undo(); const back = ts[2].keyRaw;
      window.gridState = gs; return { g, k, on, key, inXml: xml.includes(`Tonality="${key[1]}"`), back };
    });
    eq(r.g, ['1', '2'], 'Grid nur für betroffene'); eq(r.on, [true, true, false], 'Grid gesetzt'); assert(r.k.includes('3'), 'Key-Abweichung erkannt');
    eq(r.key[0], r.key[1], 'Key übernommen'); assert(r.inXml, 'Key im Export'); assert(r.back !== r.key[1], 'Rückgängig stellt Key zurück');
  } },
];
