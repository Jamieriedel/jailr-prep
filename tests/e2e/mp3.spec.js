// MP3: rekordbox zählt das Encoder-Delay mit, der Browser schneidet es ab. Die App muss den Versatz erkennen (25 ms bei LAME).
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { FX, manifest, openApp, expectNoErrors, loadCollection, connectMusic, analyze } from './helpers.js';

test('MP3-Versatz wird gemessen, Grid gilt als richtig', async ({ page }) => {
  const m = manifest();
  test.skip(!m.mp3, 'MP3-Fixture fehlt (ffmpeg mit libmp3lame nicht installiert)');
  const errors = await openApp(page);
  await loadCollection(page, path.join(FX, m.mp3.xml));
  await connectMusic(page, path.join(FX, 'mp3'));
  await analyze(page);
  const g = await page.evaluate(() => { const t = window.APP.tracks.get('201'); return { status: t.status, off: t.analysis.grid.off, res: t.analysis.grid.res, q: t.analysis.grid.q }; });
  expect(g.status).toBe('done');
  expect(Math.round(g.off * 1000 * 100) / 100).toBe(-m.mp3.encoderDelayMs);
  expect(Math.abs(g.res)).toBeLessThan(3);
  await expect(page.locator('#main tr.r[data-id="201"] .st')).not.toContainText('Quantize');
  await expectNoErrors(page, errors);
});
