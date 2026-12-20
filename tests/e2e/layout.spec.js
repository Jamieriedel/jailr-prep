// Layout: Ein geöffneter Track darf nichts abschneiden. Der Detailbereich scrollt selbst, die Trackliste darüber
// behält am Desktop eine Mindesthöhe, und Notizfeld und Tags sind auf jeder Bildschirmgröße erreichbar (Fehler vom 20.12.2026).
import { test, expect } from '@playwright/test';
import { prepared, expectNoErrors } from './helpers.js';

const SIZES = [
  { name: 'Laptop im Browser', viewport: { width: 1280, height: 650 } },
  { name: 'Laptop', viewport: { width: 1366, height: 768 } },
  { name: 'iPad quer', viewport: { width: 1180, height: 820 }, hasTouch: true },
  { name: 'iPad hoch', viewport: { width: 820, height: 1180 }, hasTouch: true },
  { name: 'Handy quer', viewport: { width: 844, height: 390 }, hasTouch: true },
  { name: 'Handy', viewport: { width: 390, height: 664 }, hasTouch: true },
];

for (const s of SIZES) {
  test.describe(s.name, () => {
    test.use({ hasTouch: !!s.hasTouch });

    test(`${s.name}: Track offen, nichts abgeschnitten`, async ({ page }) => {
      // Vorbereiten in Desktop-Größe (die Lade-Knöpfe der Tests sitzen dort), dann auf die Gerätegröße wechseln
      const errors = await prepared(page, 'Warm-up');
      await page.setViewportSize(s.viewport);
      const detail = page.locator('#detail');
      if (!(await detail.isVisible())) await page.locator('#main tr.r').first().click();
      await expect(detail).toBeVisible();
      const vh = s.viewport.height;
      const box = await detail.boundingBox();
      expect(box.y + box.height, 'Detail endet im sichtbaren Bereich').toBeLessThanOrEqual(vh + 1);
      // Was nicht passt, muss per Scrollen im Detail erreichbar sein, statt hinter dem Rand zu verschwinden
      const scroll = await detail.evaluate((d) => ({ sh: d.scrollHeight, ch: d.clientHeight, ov: getComputedStyle(d).overflowY }));
      if (scroll.sh > scroll.ch + 1) expect(['auto', 'scroll']).toContain(scroll.ov);
      const note = page.locator('#dNote');
      await note.scrollIntoViewIfNeeded();
      const nb = await note.boundingBox();
      const db = await detail.boundingBox();
      expect(nb.y, 'Notizfeld oben sichtbar').toBeGreaterThanOrEqual(db.y - 1);
      expect(nb.y + nb.height, 'Notizfeld unten sichtbar').toBeLessThanOrEqual(Math.min(db.y + db.height, vh) + 1);
      // Am Desktop-Layout bleibt die Liste sichtbar (mindestens 120px bzw. 18 % der Höhe)
      if (s.viewport.width > 760) {
        const mh = (await page.locator('#main').boundingBox()).height;
        expect(mh, 'Trackliste bleibt sichtbar').toBeGreaterThanOrEqual(Math.min(120, vh * 0.18) - 2);
      }
      await expectNoErrors(page, errors);
    });
  });
}
