// Set Master: kurze Aufnahme mit Lücke und CUE → Analyse, Rendern, WAV + Report + CUE.
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { FX, manifest, openApp, expectNoErrors, grabDownload, golden } from './helpers.js';

test('Set Master: Aufnahme analysieren, Lücke finden, rendern, CUE schreiben', async ({ page }) => {
  const m = manifest().recording;
  const errors = await openApp(page);
  await page.locator('#viewSw [data-view="master"]').click();
  await expect(page.locator('#modalBg')).toHaveClass(/on/); // Einführung beim ersten Öffnen
  await page.keyboard.press('Escape');
  await page.setInputFiles('#inSm', [path.join(FX, m.wav), path.join(FX, m.cue)]);
  await page.waitForFunction(() => document.querySelector('#master #smCv'), null, { timeout: 120_000 });
  const gaps = await page.locator('#master [data-gap]').evaluateAll((els) => els.map((e) => +e.dataset.gap));
  expect(gaps.length).toBe(1);
  expect(Math.abs(gaps[0] - m.gapAt)).toBeLessThan(0.3);

  const wav = await grabDownload(page, () => page.locator('#master [data-sa="go"]').click());
  expect(wav.name).toBe('REC 2026-12-01 MASTER.wav');
  expect(wav.buf.subarray(0, 4).toString()).toBe('RIFF');
  expect(wav.buf.subarray(8, 12).toString()).toBe('WAVE');
  await page.waitForFunction(() => document.querySelector('#master [data-sa="report"]'));

  const cue = await grabDownload(page, () => page.locator('#master [data-sa="cue"]').click());
  expect(cue.name).toBe('REC 2026-12-01 MASTER.cue');
  golden('setmaster.cue', cue.buf.toString('utf8'));
  const rep = await grabDownload(page, () => page.locator('#master [data-sa="report"]').click());
  // Report enthält Laufzeit des Renderns, deshalb nur die festen Zeilen vergleichen
  expect(rep.buf.toString('utf8')).toContain('LUFS');
  golden('setmaster.wav.json', JSON.stringify({ bytes: wav.buf.length, sha256: (await import('node:crypto')).createHash('sha256').update(wav.buf).digest('hex') }, null, 1) + '\n');
  await expectNoErrors(page, errors);
});
