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
  await expect(page.locator('#btnExport')).toContainText('Export'); // Knöpfe oben sind beschriftet
  await page.locator('#viewSw [data-view="plan"]').click();
  await expect(page.locator('#viewSw [data-view="plan"]')).toHaveClass(/on/);
  await page.locator('#viewSw [data-view="prep"]').click();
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
