// Demo-Library: ein Tipp auf „Demo ausprobieren“ erzeugt sechs Tracks im Gerät, lädt sie und analysiert sie.
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors } from './helpers.js';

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

test('Erster Besuch: Demo direkt aus dem Tutorial starten', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto('index.html');
  await expect(page.locator('.tour')).toBeVisible();
  await page.locator('[data-tdemo]').click();
  await expect(page.locator('#modalBg')).not.toHaveClass(/on/);
  await page.waitForFunction(() => window.APP.tracks.size === 6, null, { timeout: 60_000 });
  expect(errors).toEqual([]);
});
