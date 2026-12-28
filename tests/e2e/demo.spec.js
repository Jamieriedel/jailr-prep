// Demo-Library: ein Tipp auf „Demo ausprobieren“ erzeugt sechs Tracks im Gerät, lädt sie und analysiert sie.
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors, loadCollection, connectMusic } from './helpers.js';

test('Demo ausprobieren: ohne eigene Musik zur fertigen Analyse', async ({ page }) => {
  const errors = await openApp(page);
  const foreign = [];
  page.on('request', (r) => { if (!/^(data|blob):/.test(r.url()) && !new URL(r.url()).hostname.match(/^(127\.0\.0\.1|localhost)$/)) foreign.push(r.url()); });
  await page.locator('#main [data-act="demo"]').click();
  await page.waitForFunction(() => window.APP.tracks.size === 6 && [...window.APP.tracks.values()].every((t) => t.status === 'done'), null, { timeout: 120_000 });
  await expect(page.locator('#curPl')).toContainText('Demo-Set');
  await expect(page.locator('#main tr.r')).toHaveCount(6);
  const bpms = await page.evaluate(() => [...window.APP.tracks.values()].map((t) => t.bpm).sort());
  expect(bpms).toEqual([122, 124, 125, 126, 128, 130]);
  expect(foreign).toEqual([]);
  await expectNoErrors(page, errors);
});

test('Erster Besuch: kein Dialog, zwei klare Wege plus Demo; Tab ohne Tracks führt zum Laden und danach in den Tab', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('index.html');
  await page.waitForTimeout(1000);
  await expect(page.locator('#modalBg')).not.toHaveClass(/on/); // kein Tutorial von selbst
  await expect(page.locator('#main .path')).toHaveCount(2); // USB-Stick oder rekordbox-XML in zwei Schritten
  await expect(page.locator('#main [data-act="demo"]')).toBeVisible();
  await expect(page.locator('#side .src-row')).toHaveCount(2); // Quellen: Library und Musik
  await expect(page.locator('#btnAnalyze')).toBeHidden(); // nichts Graues ohne Funktion
  // Decks ohne Tracks: kein Abweisen, sondern die Wege, danach direkt in die Decks
  await page.locator('[data-view="decks"]').click();
  await expect(page.locator('#modal h2')).toContainText('Performance');
  await page.locator('#modal [data-act="demo"]').click();
  await expect(page.locator('#decks')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-view="decks"]')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('Library ohne Musik: deutlicher nächster Schritt, verschwindet nach dem Verbinden', async ({ page }) => {
  const errors = await openApp(page);
  await loadCollection(page);
  await expect(page.locator('#need')).toBeVisible();
  await expect(page.locator('#need')).toContainText('Musik verbinden');
  await expect(page.locator('#side .src-row.ok')).toContainText('collection');
  await expect(page.locator('#side .src-row.warn')).toContainText('Nicht verbunden');
  await connectMusic(page);
  await expect(page.locator('#need')).toBeHidden();
  await expect(page.locator('#side .src-row').nth(1)).toContainText('gefunden');
  await expectNoErrors(page, errors);
});
