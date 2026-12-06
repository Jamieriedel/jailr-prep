// Meldungen in der Statuszeile: verdecken nichts, die letzte bleibt stehen, Fehler bleiben rot, „Verlauf“ zeigt die älteren.
import { test, expect } from '@playwright/test';
import { openApp, loadCollection, expectNoErrors } from './helpers.js';

test('Statuszeile: Meldungen verdecken nichts und bleiben im Verlauf', async ({ page }) => {
  const errors = await openApp(page);
  await expect(page.locator('#toasts')).toHaveText(''); // leer = „Bereit“ per CSS
  await loadCollection(page);
  const st = page.locator('#status');
  await expect(st.locator('.toast').last()).toBeVisible();

  // liegt unter dem Inhalt, nicht darüber
  const [s, m] = await Promise.all([st.boundingBox(), page.locator('#main').boundingBox()]);
  expect(s.y).toBeGreaterThanOrEqual(m.y + m.height - 1);

  // nur die neueste ist sichtbar, ältere im Verlauf (zwei echte Meldungen: Rückgängig/Wiederholen ohne Schritte)
  await page.locator('#main').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('Control+z');
  await expect(st.locator('.toast', { hasText: 'Nichts zum Rückgängigmachen' })).toBeVisible();
  await page.keyboard.press('Control+Shift+Z');
  await expect(st.locator('.toast', { hasText: 'Nichts zum Wiederholen' })).toBeVisible();
  await expect(st.locator('.toast', { hasText: 'Nichts zum Rückgängigmachen' })).toBeHidden();
  await page.locator('#stLog').click();
  await expect(page.locator('#stLog')).toHaveAttribute('aria-expanded', 'true');
  await expect(st.locator('.toast', { hasText: 'Nichts zum Rückgängigmachen' })).toBeVisible();
  await page.mouse.click(700, 300); // Klick daneben schließt
  await expect(page.locator('#stLog')).toHaveAttribute('aria-expanded', 'false');

  await expectNoErrors(page, errors);
});
