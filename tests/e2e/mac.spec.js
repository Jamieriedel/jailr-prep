// WAVR als Mac-App: Cue-Werkzeuge passen auf ein 13"-MacBook, Installieren ist auffindbar, Tasten wie in Mac-Apps, Fenster ohne Titelleiste.
import { test, expect } from '@playwright/test';
import { openApp, prepared, expectNoErrors } from './helpers.js';

// Fenstergrößen der installierten App: Bildschirm minus Menüleiste, Titelleiste und Dock
for (const [name, width, height] of [['MacBook Air 13"', 1440, 790], ['MacBook Pro 14"', 1512, 860]]) {
  test(`${name}: Welle, Lupe und Cue-Werkzeuge ohne Scrollen, auch in der Set-Liste`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = await prepared(page, 'Warm-up');
    await page.locator('#btnSet').click();
    await page.locator('[data-p="cues"]').click();
    await expect(page.locator('#dSet')).toBeVisible();
    const bottom = await page.locator('.status').evaluate((e) => e.getBoundingClientRect().top);
    for (const sel of ['#tl', '#tlz', '#dAdj .nxrow >> nth=0', '#dAdj .nxrow >> nth=1']) {
      const b = await page.locator(sel).boundingBox();
      expect(b.y + b.height, sel).toBeLessThanOrEqual(bottom);
    }
    // ein aktiver Filter bleibt sichtbar, sonst fehlen Tracks ohne Erklärung
    await expect(page.locator('#filt')).toBeHidden();
    await page.evaluate(() => document.querySelector('#filt [data-f="done"]').click());
    await expect(page.locator('#filt')).toBeVisible();
    await expectNoErrors(page, errors);
  });
}

test('Installieren: Knopf auf der Startseite, Anleitung passt zum Browser, nach dem Laden nur noch im Hilfe-Menü', async ({ page }) => {
  const errors = await openApp(page);
  await page.locator('#btnInstTop').click();
  await expect(page.locator('#modal')).toContainText('Kein App Store nötig');
  await expect(page.locator('#modal h3').first()).toHaveText('Chrome');
  await page.keyboard.press('Escape');
  // meldet der Browser, dass er installieren kann, geht der Knopf direkt dorthin
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = () => { window.__prompted = true; };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    dispatchEvent(e);
  });
  await page.locator('#btnInstTop').click();
  expect(await page.evaluate(() => window.__prompted)).toBe(true);
  await page.evaluate(() => dispatchEvent(new Event('appinstalled')));
  await expect(page.locator('#btnInstTop')).toBeHidden();
  await expectNoErrors(page, errors);
});

test('Manifest ist gültig, Tasten ⌘, und ⌘F', async ({ page }) => {
  const errors = await prepared(page, 'Warm-up');
  await expect(page.locator('#btnInstTop')).toBeHidden();
  const cdp = await page.context().newCDPSession(page);
  const m = await cdp.send('Page.getAppManifest');
  expect(m.errors).toEqual([]);
  expect(JSON.parse(m.data).display_override).toEqual(['window-controls-overlay', 'standalone']);
  await page.keyboard.press('Meta+f');
  await expect(page.locator('#q')).toBeFocused();
  await page.keyboard.press('Meta+,');
  await expect(page.locator('#modal h2')).toHaveText('Einstellungen');
  await expectNoErrors(page, errors);
});

// Der echte Fenstermodus lässt sich im Test nicht einschalten. Deshalb: gleiche CSS-Regeln, Titelleisten-Maße wie auf dem Mac eingesetzt.
test('Installiertes Fenster (nachgestellt): nichts unter den drei Punkten, Kopfzeile verschiebt das Fenster, ⌘3 öffnet Export', async ({ page }, info) => {
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q === '(display-mode: window-controls-overlay)' ? { matches: true, addEventListener() {}, addListener() {} } : real(q));
  });
  await page.setViewportSize({ width: 1440, height: 822 });
  const errors = await prepared(page, 'Warm-up');
  const css = await page.evaluate(() => [...document.styleSheets].flatMap((s) => [...s.cssRules])
    .filter((r) => r.media && r.media.mediaText.includes('window-controls-overlay') && !r.media.mediaText.includes('max-width'))
    .flatMap((r) => [...r.cssRules].map((x) => x.cssText)).join('\n'));
  expect(css).toContain('titlebar-area-height');
  await page.addStyleTag({ content: css.replace(/env\(titlebar-area-x,\s*0px\)/g, '80px').replace(/env\(titlebar-area-height,\s*0px\)/g, '33px').replace(/env\(titlebar-area-width,\s*100vw\)/g, '1240px') });
  // links oben 80 × 33 px gehören macOS, rechts 120 px den Chrome-Knöpfen
  const first = await page.locator('#viewSw button').first().boundingBox(), help = await page.locator('header [data-menu="helpMenu"]').boundingBox();
  expect(first.y).toBeGreaterThanOrEqual(33);
  expect(help.x + help.width).toBeLessThanOrEqual(1320);
  const region = (sel) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).getPropertyValue('app-region') || getComputedStyle(e).getPropertyValue('-webkit-app-region'));
  expect(await region('header')).toBe('drag');
  expect(await region('#btnSettings')).toBe('no-drag');
  await expect(page.locator('#btnInst')).toHaveJSProperty('hidden', true);
  await page.screenshot({ path: info.outputPath('fenster.png') });
  await page.keyboard.press('Meta+3');
  await expect(page.locator('#expv')).toBeVisible();
  await expectNoErrors(page, errors);
});
