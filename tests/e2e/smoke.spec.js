// Rundgang (Arbeitsplan P5): Demo laden, jede Ansicht und jeden Dialog ohne Kontext öffnen, an Handy- und Desktop-Breite.
// Fängt Konsolenfehler und Dialoge ohne Überschrift, die beim Umbau einzelner Stellen leicht durchrutschen.
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors } from './helpers.js';

for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`Rundgang ohne Fehler (${vp.width} px)`, async ({ page }) => {
    test.setTimeout(240_000);
    const errors = await openApp(page);
    await page.setViewportSize(vp);
    await page.evaluate(() => document.querySelector('[data-act="demo"]').click());
    await page.waitForFunction(() => window.APP && window.APP.tracks.size === 6 && ![...window.APP.tracks.values()].some((t) => t.status !== 'done'), null, { timeout: 200_000 });
    for (const v of ['plan', 'decks', 'export', 'master', 'prep']) {
      await page.evaluate((x) => document.querySelector(`[data-view="${x}"]`).click(), v);
      await page.waitForTimeout(300);
    }
    // Track wählen → Detail
    await page.evaluate(() => document.querySelector('#main tbody tr[data-id]').click());
    await page.waitForTimeout(300);
    const opens = {
      settings: () => document.querySelector('#btnSettings').click(),
      guide: () => document.querySelector('#btnHelp').click(),
      tour: () => document.querySelector('#btnTour').click(),
      legal: () => document.querySelector('[data-legal]').click(),
      ctrl: () => { document.querySelector('#btnSettings').click(); document.querySelector('#modal [data-ctl]').click(); },
      share: () => { document.querySelector('#viewSw [data-view="export"]').click(); document.querySelector('#expv [data-x="share"]').click(); },
    };
    for (const [kind, fn] of Object.entries(opens)) {
      await page.evaluate(`(${fn})()`);
      await expect(page.locator('#modalBg.on'), kind).toHaveCount(1);
      await expect(page.locator('#modal h2').first(), kind).not.toBeEmpty();
      await page.keyboard.press('Escape');
      await expect(page.locator('#modalBg.on'), kind).toHaveCount(0);
    }
    await expectNoErrors(page, errors);
  });
}
