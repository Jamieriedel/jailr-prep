// Library pflegen (Stufe 2): Farbe, Tags und Notiz am Track, Suchsprache, Smart Playlists. Alles überlebt ein Neuladen.
import { test, expect } from '@playwright/test';
import { openApp, loadCollection, selectPlaylist, expectNoErrors } from './helpers.js';

const rows = (page) => page.locator('#main tbody tr.r');
const row = (page, title) => rows(page).filter({ hasText: title });

test('Farbe, Tags, Notiz, Suche und Smart Playlist', async ({ page }) => {
  const errors = await openApp(page);
  await loadCollection(page);
  await selectPlaylist(page, 'Alle');
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Harte Peaks' : undefined));

  // Track antippen, Farbe Rot, zwei Tags, Notiz
  await row(page, 'Klick 128').first().click();
  await page.locator('#dFoot [data-col="1"]').click();
  await expect(page.locator('#dFoot [data-col="1"]')).toHaveClass(/on/);
  await page.locator('#dTag').fill('#Peak, hart');
  await page.locator('#dTag').press('Enter');
  await expect(page.locator('#dFoot .dtg')).toHaveText(['#peak×', '#hart×']);
  await page.locator('#dNote').fill('Vocal ab 2:10');
  await page.locator('#dNote').blur();
  await expect(row(page, 'Klick 128').locator('.tcol')).toHaveCount(1);
  await expect(row(page, 'Klick 128').locator('.ttg')).toHaveText('#peak #hart');

  // Suchsprache
  await page.locator('#q').fill('#peak');
  await expect(rows(page)).toHaveCount(1);
  await page.locator('#q').fill('farbe:rot');
  await expect(rows(page)).toHaveCount(1);
  await page.locator('#q').fill('vocal');
  await expect(rows(page)).toHaveCount(1);
  await page.locator('#q').fill('bpm:schnell');
  await expect(page.locator('#qErr')).toContainText('bpm:schnell');
  await expect(page.locator('#qSave')).toBeHidden();
  await page.locator('#q').fill('bpm:120-126 -#peak');
  const n = await rows(page).count();
  expect(n).toBeGreaterThan(0);
  await expect(row(page, 'Klick 128')).toHaveCount(0);

  // Als Smart Playlist speichern: erscheint in der Seitenleiste und füllt sich selbst
  await page.locator('#q').fill('#peak');
  await page.locator('#qSave').click();
  const smart = page.locator('#side [data-smart="0"]');
  await expect(smart).toContainText('Harte Peaks');
  await expect(page.locator('#curPl')).toContainText('Harte Peaks');
  await expect(rows(page)).toHaveCount(1);
  await page.locator('#side [data-pl="-1"]').click();
  await row(page, 'Klick 124').first().click();
  await page.locator('#dTag').fill('peak');
  await page.locator('#dTag').press('Enter');
  await smart.click();
  await expect(rows(page)).toHaveCount(2);

  // Neu laden: alles noch da
  const inDb = () => page.evaluate(() => new Promise((res) => { const r = indexedDB.open('jailr-prep'); r.onsuccess = () => { const q = r.result.transaction('manual').objectStore('manual').getAll(); q.onsuccess = () => { res(q.result.filter((m) => m && m.tags).length); r.result.close(); }; }; }));
  await expect.poll(inDb).toBe(2);
  await page.reload();
  await loadCollection(page);
  await expect(page.locator('#side [data-smart="0"]')).toContainText('Harte Peaks');
  await page.locator('#side [data-smart="0"]').click();
  await expect(rows(page)).toHaveCount(2);
  await row(page, 'Klick 128').first().click();
  await expect(page.locator('#dNote')).toHaveValue('Vocal ab 2:10');
  await expect(page.locator('#dFoot [data-col="1"]')).toHaveClass(/on/);

  // Löschen der Smart Playlist lässt die Tracks in Ruhe
  await page.locator('#side [data-smartdel="0"]').click();
  await expect(page.locator('#side [data-smart]')).toHaveCount(0);
  await expect(page.locator('#curPl')).toContainText('Collection');
  await expectNoErrors(page, errors);
});

test('Track-Detail lässt sich am Rechner schließen: X-Knopf und Escape', async ({ page }) => {
  await openApp(page);
  await loadCollection(page);
  const row = page.locator('tbody tr.r').first();
  await row.click();
  await expect(page.locator('#detail')).toBeVisible();
  await expect(page.locator('#dClose')).toBeVisible();
  await page.locator('#dClose').click();
  await expect(page.locator('#detail')).toBeHidden();
  await row.click();
  await expect(page.locator('#detail')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#detail')).toBeHidden();
});
