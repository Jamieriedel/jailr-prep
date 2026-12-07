// Deck-Modus: zwei Decks mit der Demo-Library laden, abspielen, Sync, Hot Cue, Loop, Beat Jump, Controller.
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors } from './helpers.js';

test('Decks: laden, Play, Sync, Pads, Loop, Beat Jump und Controller', async ({ page }) => {
  await page.addInitScript(() => {
    const input = { name: 'DDJ-FLX4', state: 'connected', onmidimessage: null };
    const acc = { inputs: new Map([['in', input]]), outputs: new Map(), onstatechange: null };
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => acc, configurable: true });
    window.__midi = (...b) => input.onmidimessage && input.onmidimessage({ data: new Uint8Array(b) });
    localStorage.setItem('jailr-ctrl-on', '1'); // verbindet sich beim Start
  });
  const errors = await openApp(page);
  await page.locator('#main [data-act="demo"]').click();
  await page.waitForFunction(() => window.APP.tracks.size === 6 && [...window.APP.tracks.values()].every((t) => t.status === 'done'), null, { timeout: 120_000 });
  await page.locator('[data-view="decks"]').click();
  await expect(page.locator('#decks')).toBeVisible();
  await expect(page.locator('#main')).toBeHidden();
  await expect(page.locator('.dkr')).toHaveCount(6);

  const D = (fn) => page.evaluate(fn);
  await page.locator('.dkr', { hasText: 'Treppenhaus' }).locator('[data-ld="1"]').click();
  await page.locator('.dkr', { hasText: 'Lagerhalle' }).locator('[data-ld="2"]').click();
  await page.waitForFunction(() => window.DECKS.every((d) => d.buf && d.wave));
  await expect(page.locator('.dk[data-d="1"] .dkt b')).toHaveText('Treppenhaus');
  await expect(page.locator('.dk[data-d="2"] .dkb')).toHaveText('128.0');

  // Play beide, Sync auf Deck 2 → 126 BPM
  await page.locator('.dk[data-d="1"] [data-play]').click();
  await page.locator('.dk[data-d="2"] [data-play]').click();
  await page.locator('.dk[data-d="2"] [data-sync]').click();
  expect(await D(() => window.DECKS[1].rate)).toBeCloseTo(126 / 128, 3);
  await expect(page.locator('.dk[data-d="2"] .dkb')).toHaveText('126.0');
  await expect(page.locator('.dk[data-d="2"] .dkp')).toHaveText('-1.6 %');
  await expect(page.locator('.dk[data-d="1"]')).toHaveClass(/on/);

  // Pad D springt auf Hot Cue D
  const ctD = await D(() => window.DECKS[0].ct.D);
  await page.locator('.dk[data-d="1"] [data-pad="D"]').click();
  expect(await D(() => window.DECKS[0].clk.at)).toBeCloseTo(ctD, 3);

  // Loop 8 Beats, wieder aus
  await page.locator('.dk[data-d="1"] [data-loop="8"]').click();
  const lp = await D(() => window.DECKS[0].loop);
  expect(lp[1] - lp[0]).toBeCloseTo((8 * 60) / 126, 2);
  await page.locator('.dk[data-d="1"] [data-loop="0"]').click();
  expect(await D(() => window.DECKS[0].loop)).toBeNull();

  // Deck 1 stoppen, Beat Jump +4 Beats
  await page.locator('.dk[data-d="1"] [data-play]').click();
  const p0 = await D(() => window.DECKS[0].clk.at);
  await page.locator('.dk[data-d="1"] [data-jump="1"]').click();
  expect(await D(() => window.DECKS[0].clk.at) - p0).toBeCloseTo((4 * 60) / 126, 2);

  // Controller: Play links startet Deck 1, Crossfader ganz links, Tempo-Fader ganz oben = −8 %
  await page.evaluate(() => window.__midi(0x90, 0x0b, 127));
  await expect.poll(() => D(() => window.DECKS[0].clk.on)).toBe(true);
  await page.evaluate(() => { window.__midi(0xb6, 0x1f, 0); window.__midi(0xb0, 0x00, 127); window.__midi(0xb0, 0x20, 127); });
  expect(await D(() => window.DECKS[0].rate)).toBeCloseTo(0.92, 3);
  // Laden auf ein laufendes Deck wird verweigert
  await page.locator('.dkr', { hasText: 'Nachtbus' }).locator('[data-ld="1"]').click();
  await expect(page.locator('.dk[data-d="1"] .dkt b')).toHaveText('Treppenhaus');
  await expectNoErrors(page, errors);
});
