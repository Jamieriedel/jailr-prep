// Mehrere Tracks auf einmal bearbeiten: Leiste für die Auswahl, „für alle“ bei einem Hinweis, Vorschau und Rückgängig.
import { test, expect } from '@playwright/test';
import { openApp, loadCollection, connectMusic, selectPlaylist, analyze, expectNoErrors } from './helpers.js';

const manualOf = (page, ids) => page.evaluate((xs) => xs.map((i) => JSON.parse(JSON.stringify(window.APP.tracks.get(i).manual || {}))), ids);

test('Leiste ab zwei markierten Tracks: Cues, Energie, Bestätigen mit Vorschau, Rückgängig', async ({ page }) => {
  const errors = await openApp(page);
  await loadCollection(page); await connectMusic(page); await selectPlaylist(page, 'Warm-up'); await analyze(page);
  const ids = await page.evaluate(() => window.APP.view.filter((id) => window.APP.tracks.get(id).analysis).slice(0, 3));
  expect(ids.length).toBe(3);
  const bar = page.locator('#selBar');
  await expect(bar).toBeHidden();

  // markieren wie am Rechner: Klick, dann ⌘/Strg-Klick
  await page.locator(`#main tr.r[data-id="${ids[0]}"]`).click();
  await expect(bar).toBeHidden();
  for (const id of ids.slice(1)) await page.locator(`#main tr.r[data-id="${id}"]`).click({ modifiers: ['ControlOrMeta'] });
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('3 ausgewählt');

  await bar.locator('[data-bulk="off"]').click();
  expect((await manualOf(page, ids)).map((m) => m.cue)).toEqual([false, false, false]);
  await bar.locator('[data-bulk="on"]').click();
  expect((await manualOf(page, ids)).map((m) => m.cue)).toEqual([true, true, true]);

  await bar.locator('[data-bulke]').selectOption('5');
  expect((await manualOf(page, ids)).map((m) => m.E)).toEqual([5, 5, 5]);
  await page.locator('body').press('ControlOrMeta+z');
  expect((await manualOf(page, ids)).map((m) => m.E)).toEqual([undefined, undefined, undefined]);

  // Taste 2 setzt die Energie für alle markierten
  await page.locator('body').press('2');
  expect((await manualOf(page, ids)).map((m) => m.E)).toEqual([2, 2, 2]);
  await bar.locator('[data-bulke]').selectOption('0');
  expect((await manualOf(page, ids)).map((m) => m.E)).toEqual([undefined, undefined, undefined]);

  // Bestätigen zeigt erst die Vorschau
  await bar.locator('[data-bulk="confirm"]').click();
  await expect(page.locator('#modal [data-act="bulkGo"]')).toBeVisible();
  await expect(page.locator('#modal h2')).toContainText('3 Tracks');
  await page.locator('#modal [data-act="bulkGo"]').click();
  expect((await manualOf(page, ids)).map((m) => !!m.ok)).toEqual([true, true, true]);
  await page.locator('body').press('ControlOrMeta+z');
  expect((await manualOf(page, ids)).map((m) => !!m.ok)).toEqual([false, false, false]);

  await bar.locator('[data-selclear]').click();
  await expect(bar).toBeHidden();
  await expectNoErrors(page, errors);
});

test('Hinweis-Filter: „für alle“ wirkt nur auf Tracks mit genau diesem Hinweis', async ({ page }) => {
  const errors = await openApp(page);
  await loadCollection(page); await connectMusic(page); await selectPlaylist(page, 'Warm-up'); await analyze(page);
  await page.locator('#filt [data-f="warn"]').click();
  const chip = page.locator('#warnK [data-wk]').first();
  await chip.click();
  const k = await chip.getAttribute('data-wk');
  const all = page.locator(`#warnK [data-bk="${k}"]`);
  await expect(all).toBeVisible();
  await all.click();
  if (await page.locator('#modal [data-act="bulkGo"]').isVisible()) await page.locator('#modal [data-act="bulkGo"]').click();
  // danach hat kein Track der Playlist diesen Hinweis mehr als ersten offenen Punkt
  await expect(page.locator(`#warnK [data-wk="${k}"]`)).toHaveCount(0);
  await page.locator('body').press('ControlOrMeta+z');
  await expect(page.locator(`#warnK [data-wk="${k}"]`)).toHaveCount(1);
  await expectNoErrors(page, errors);
});

test('Gain pro Track: im Detail −/+/Vorschlag, für die Auswahl angleichen, Rückgängig', async ({ page }) => {
  const errors = await openApp(page);
  await loadCollection(page); await connectMusic(page); await selectPlaylist(page, 'Warm-up'); await analyze(page);
  const ids = await page.evaluate(() => window.APP.view.filter((id) => window.APP.tracks.get(id).analysis).slice(0, 3));
  const gains = () => manualOf(page, ids).then((ms) => ms.map((m) => m.gain));
  await page.locator(`#main tr.r[data-id="${ids[0]}"]`).click();
  const facts = page.locator('#dFacts');
  await facts.locator('[data-gn="0.5"]').click();
  await facts.locator('[data-gn="0.5"]').click();
  await facts.locator('[data-gn="-0.5"]').click();
  expect((await gains())[0]).toBe(0.5);
  await expect(page.locator(`#main tr.r[data-id="${ids[0]}"] .gn.own`)).toHaveText('+0.5');
  await facts.locator('[data-gn="reset"]').click();
  expect((await gains())[0]).toBeUndefined();

  // Lautstärke künstlich verschieben, damit es einen Vorschlag gibt
  await page.evaluate((xs) => { const ts = xs.map((i) => window.APP.tracks.get(i)); ts[1].analysis.lufs -= 4; ts[2].analysis.lufs += 5; }, ids);
  await page.locator(`#main tr.r[data-id="${ids[1]}"]`).click();
  await page.locator(`#main tr.r[data-id="${ids[0]}"]`).click({ modifiers: ['ControlOrMeta'] });
  await page.locator(`#main tr.r[data-id="${ids[2]}"]`).click({ modifiers: ['ControlOrMeta'] });
  const fit = page.locator('#selBar [data-bulk="gainfit"]');
  await expect(fit).toBeVisible();
  await fit.click();
  await page.locator('#modal [data-act="bulkGo"]').click();
  const g = await gains();
  expect(g[1]).toBeGreaterThanOrEqual(3); expect(g[2]).toBeLessThanOrEqual(-3);
  // kein Hinweis „Lautheit prüfen“ mehr, die Korrektur gleicht es aus
  await page.locator('#filt [data-f="all"]').click();
  expect(await page.locator(`#main tr.r[data-id="${ids[1]}"] .st`).textContent()).not.toContain('Lautheit');
  await page.locator('body').press('ControlOrMeta+z');
  expect(await gains()).toEqual([undefined, undefined, undefined]);
  await expectNoErrors(page, errors);
});
