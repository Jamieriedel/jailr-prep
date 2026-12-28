// „Rechtliches“ (Verkaufsreife, Arbeitsplan P4): Marken-Hinweis, Datenschutz-Satz, Lizenzen der fremden Bestandteile, Version.
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors } from './helpers.js';

test('Rechtliches zeigt Marken, Datenschutz, Lizenzhinweise und Version', async ({ page }) => {
  const errors = await openApp(page);
  await page.locator('[data-legal]:visible').first().click();
  const m = page.locator('#modal');
  await expect(m.locator('h2')).toHaveText('Rechtliches');
  await expect(m).toContainText('Marken ihrer jeweiligen Inhaber');
  await expect(m).toContainText('verlassen es nicht');
  await expect(m).toContainText('SIL Open Font License');
  await expect(m).toContainText('pyrekordbox, © 2022–2025 Dylan Jones, MIT-Lizenz');
  await expect(m).toContainText(/WAVR \d+\.\d+ · Analyse v\d+/);
  await expectNoErrors(page, errors);
});
