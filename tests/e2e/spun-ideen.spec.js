// Ideen aus dem Vergleich mit SPUN: Key-passende Tracks leuchten im Deck-Browser grün, Wellenform-Farben zum Auswählen.
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors } from './helpers.js';

test('Deck-Browser: passende Tonart grün, Wellenform-Farbe wählbar und gespeichert', async ({ page }) => {
  const errors = await openApp(page);
  await page.locator('#main [data-act="demo"]').click();
  await page.waitForFunction(() => window.APP.tracks.size === 6 && [...window.APP.tracks.values()].every((t) => t.status === 'done'), null, { timeout: 120_000 });
  await page.locator('[data-view="decks"]').click();
  await expect(page.locator('.dkr')).toHaveCount(6);
  await expect(page.locator('.dkr.kf')).toHaveCount(0); // ohne geladenen Track leuchtet nichts

  // Nachtbus (Am = 8A) laden: Kantine (Em = 9A) und Hallenbad (Dm = 7A) passen, Treppenhaus (Bm = 10A) nicht
  await page.locator('.dkr', { hasText: 'Nachtbus' }).locator('[data-ld="1"]').click();
  await page.waitForFunction(() => window.DECKS[0].buf && window.DECKS[0].wave);
  await expect(page.locator('.dkr.kf')).toHaveCount(3); // Nachtbus selbst (gleicher Key) + zwei Nachbarn
  for (const t of ['Kantine', 'Hallenbad', 'Nachtbus']) await expect(page.locator('.dkr', { hasText: t })).toHaveClass(/\bkf\b/);
  for (const t of ['Treppenhaus', 'Lagerhalle', 'Morgengrau']) await expect(page.locator('.dkr', { hasText: t })).not.toHaveClass(/\bkf\b/);

  // Ohne Keylock und mit +6 % klingt der Track einen Halbton höher (8A → 3A): die Markierung zieht nach
  await page.evaluate(() => { const d = window.DECKS[0]; d.keylock = false; });
  await page.evaluate(() => { window.DECKS[0].rate = Math.pow(2, 1 / 12); });
  await expect(page.locator('.dkr.kf')).toHaveCount(0); // 3A: keiner der Demo-Tracks (5A–10A) liegt daneben
  await page.evaluate(() => { const d = window.DECKS[0]; d.keylock = true; d.rate = 1; });
  await expect(page.locator('.dkr.kf')).toHaveCount(3);

  // Wellenform-Farbe: Farbenblind wählen, wird gespeichert und nach dem Neuladen wieder gewählt
  await page.locator('.dkopt > summary').click();
  await page.locator('[data-wc]').selectOption('cvd');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('jailr-decks')).wc)).toBe('cvd');
  await expect(page.locator('.dkwcl i').first()).toHaveAttribute('style', /rgb\(0,114,178\)/);
  await page.reload();
  await page.locator('#main [data-act="demo"]').click(); // Demo-Library wird nicht gespeichert, also neu laden
  await page.waitForFunction(() => window.APP.tracks.size === 6, null, { timeout: 120_000 });
  await page.locator('[data-view="decks"]').click();
  await expect(page.locator('#decks')).toBeVisible();
  await page.locator('.dkopt > summary').click();
  await expect(page.locator('[data-wc]')).toHaveValue('cvd');
  await expectNoErrors(page, errors);
});
