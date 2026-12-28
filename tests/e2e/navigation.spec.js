// Navigation (21.12.2026): Handy mit Tab-Leiste unten und Player darüber, iPad hochkant mit Playlists als Schublade.
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors, loadCollection } from './helpers.js';

test('Handy: Tabs unten, Player direkt darüber, nichts überlappt, Tab-Wechsel geht', async ({ page }) => {
  const errors = await openApp(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await loadCollection(page);
  const rail = await page.locator('#rail').boundingBox();
  expect(rail.y + rail.height).toBeGreaterThanOrEqual(844 - 1); // klebt am unteren Rand
  const player = await page.locator('#player').boundingBox();
  expect(player.y + player.height).toBeLessThanOrEqual(rail.y + 1); // Player liegt über den Tabs
  const status = await page.locator('#status').boundingBox();
  expect(status.y + status.height).toBeLessThanOrEqual(player.y + 1); // Statuszeile wird nicht verdeckt
  await expect(page.locator('#prepSw')).toBeVisible(); // Reiter Tracks/Set-Planer oben im Prep-Modus
  await page.locator('#prepSw [data-view="plan"]').click();
  await expect(page.locator('#prepSw [data-view="plan"]')).toHaveClass(/on/);
  await page.locator('#prepSw [data-view="prep"]').click();
  await expect(page.locator('#viewSw [data-view="prep"]')).toHaveClass(/on/);
  await expectNoErrors(page, errors);
});

test('iPad hochkant: Playlists als Schublade, Liste nutzt die volle Breite', async ({ page }) => {
  const errors = await openApp(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  await loadCollection(page);
  const main = await page.locator('#main').boundingBox();
  const rail = await page.locator('#rail').boundingBox();
  expect(main.x).toBeLessThanOrEqual(rail.x + rail.width + 1); // keine feste Playlist-Spalte dazwischen
  await page.locator('#btnSide').click();
  await expect(page.locator('body')).toHaveClass(/showside/);
  await expect(page.locator('#side')).toBeInViewport();
  await page.locator('#side [data-pl]').first().click(); // Playlist wählen schließt die Schublade
  await expect(page.locator('body')).not.toHaveClass(/showside/);
  await expectNoErrors(page, errors);
});

// Vier Modi (22.12.2026): Prep, Performance, Export, Master stehen für sich, die Kopfzeile passt sich an.
test('Vier Modi: Kopfzeile wechselt, Export ist eine eigene Seite, Modus bleibt gemerkt', async ({ page }) => {
  const errors = await openApp(page);
  await page.setViewportSize({ width: 1000, height: 800 }); // Reiter in der Kopfzeile; ab 1101 px siehe mac.spec.js
  await loadCollection(page);
  const modes = page.locator('#viewSw button');
  await expect(modes).toHaveText(['Prep', 'Performance', 'Export', 'Master']);
  await expect(page.locator('#btnAnalyze')).toBeVisible();
  await expect(page.locator('#prepSw')).toBeVisible();
  // Prep merkt sich den Reiter: Set-Planer → Export → zurück zu Prep landet im Set-Planer
  await page.locator('#prepSw [data-view="plan"]').click();
  await page.locator('#viewSw [data-view="export"]').click();
  await expect(page.locator('#expv')).toBeVisible();
  await expect(page.locator('#main')).toBeHidden();
  await expect(page.locator('#btnAnalyze')).toBeHidden();
  await expect(page.locator('#prepSw')).toBeHidden();
  await expect(page.locator('#viewSw [data-view="export"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#expv .excard')).not.toHaveCount(0);
  await expect(page.locator('#expv [data-x="xml"]')).toBeVisible();
  await expect(page.locator('#expv [data-x="stick"]')).toBeVisible();
  await page.locator('#viewSw [data-view="prep"]').click();
  await expect(page.locator('#plan')).toBeVisible();
  await expect(page.locator('#prepSw [data-view="plan"]')).toHaveClass(/on/);
  // Master blendet die Prep-Werkzeuge aus
  await page.locator('#viewSw [data-view="master"]').click();
  await expect(page.locator('#master')).toBeVisible();
  await expect(page.locator('#btnAnalyze')).toBeHidden();
  // Nach dem Neuladen öffnet WAVR wieder den letzten Modus, sobald die Library da ist
  await page.locator('#viewSw [data-view="export"]').click();
  await page.reload();
  await loadCollection(page);
  await expect(page.locator('#expv')).toBeVisible();
  await expectNoErrors(page, errors);
});
