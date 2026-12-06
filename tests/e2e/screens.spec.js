// Screenshot-Tests: halten das Aussehen der Kernansichten fest (Desktop 1440×900 und iPad quer 1194×834).
// Gewollte Änderungen am Aussehen: mit `npx playwright test screens --update-snapshots` neu schreiben und die Bilder im PR zeigen.
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { FX, manifest, openApp, prepared, expectNoErrors } from './helpers.js';

const SHOT = { animations: 'disabled', caret: 'hide', threshold: 0.02, maxDiffPixelRatio: 0.002, stylePath: path.resolve('tests/e2e/screens.css') };

const SIZES = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, hasTouch: false },
  { name: 'ipad', viewport: { width: 1194, height: 834 }, hasTouch: true },
];

for (const s of SIZES) {
  test.describe(s.name, () => {
    test.use({ viewport: s.viewport, hasTouch: s.hasTouch });

    test(`${s.name}: Start ohne Library`, async ({ page }) => {
      const errors = await openApp(page);
      await expect(page).toHaveScreenshot(`${s.name}-start.png`, SHOT);
      await expectNoErrors(page, errors);
    });

    test(`${s.name}: Tracks mit Detail und Set-Planer`, async ({ page }) => {
      const errors = await prepared(page, 'Warm-up');
      await page.mouse.move(0, 0);
      await expect(page).toHaveScreenshot(`${s.name}-tracks.png`, SHOT);
      await page.locator('#viewSw [data-view="plan"]').click();
      await page.locator('#plan [data-p="build"]').first().click();
      await page.waitForFunction(() => document.querySelectorAll('#plan .pi[data-id]').length > 0);
      await page.mouse.move(0, 0);
      await expect(page).toHaveScreenshot(`${s.name}-plan.png`, SHOT);
      await expectNoErrors(page, errors);
    });
  });
}

test('desktop: Set Master mit Aufnahme', async ({ page }) => {
  const m = manifest().recording;
  const errors = await openApp(page);
  await page.locator('#viewSw [data-view="master"]').click();
  await page.keyboard.press('Escape');
  await page.setInputFiles('#inSm', [path.join(FX, m.wav), path.join(FX, m.cue)]);
  await page.waitForFunction(() => document.querySelector('#master #smCv'), null, { timeout: 120_000 });
  await page.mouse.move(0, 0);
  await expect(page).toHaveScreenshot('desktop-master.png', SHOT);
  await expectNoErrors(page, errors);
});
