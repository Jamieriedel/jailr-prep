// Speicher im Browser: Analysen und bestätigte Cues überleben ein Neuladen. Datenbank wie in v4.0 (jailr-prep, Version 3).
import { test, expect } from '@playwright/test';
import { prepared, loadCollection, expectNoErrors } from './helpers.js';

test('Analysen und eigene Eingaben bleiben nach dem Neuladen erhalten', async ({ page }) => {
  const errors = await prepared(page, 'Warm-up');
  const before = await page.evaluate(() => Object.fromEntries([...window.APP.tracks.values()].filter((t) => t.analysis).map((t) => [t.id, !!(t.manual && t.manual.ok)])));
  expect(Object.keys(before).length).toBeGreaterThan(2);
  expect(Object.values(before).every(Boolean)).toBe(true);

  await page.reload();
  await expect(page.locator('#btnSrc')).toBeVisible();
  await loadCollection(page);
  await expect.poll(() => page.evaluate(() => [...window.APP.tracks.values()].filter((t) => t.status === 'done').length)).toBe(Object.keys(before).length);
  const after = await page.evaluate(() => Object.fromEntries([...window.APP.tracks.values()].filter((t) => t.analysis).map((t) => [t.id, !!(t.manual && t.manual.ok)])));
  expect(after).toEqual(before);

  const db = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('jailr-prep'); r.onsuccess = () => { res({ v: r.result.version, stores: [...r.result.objectStoreNames].sort() }); r.result.close(); }; }));
  expect(db).toEqual({ v: 3, stores: ['analysis', 'handles', 'manual', 'sets'] });
  await expectNoErrors(page, errors);
});
