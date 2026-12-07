// Controller über MIDI: ein simulierter DDJ-FLX4 (Web MIDI als Attrappe) verbindet sich, bestätigt die Vorlage,
// lernt einen Knopf um und steuert die Demo-Library (Track wählen, vorhören, Hot Cues).
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors } from './helpers.js';

async function fakeMidi(page) {
  await page.addInitScript(() => {
    const input = { name: 'DDJ-FLX4', state: 'connected', onmidimessage: null };
    const acc = { inputs: new Map([['in', input]]), outputs: new Map(), onstatechange: null };
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => acc, configurable: true });
    window.__midi = (...b) => input.onmidimessage && input.onmidimessage({ data: new Uint8Array(b) });
  });
}
const send = (page, ...b) => page.evaluate((b) => window.__midi(...b), b);

test('Controller: verbinden, Vorlage bestätigen, anlernen, Demo steuern', async ({ page }) => {
  await fakeMidi(page);
  const errors = await openApp(page);
  await page.locator('#main [data-act="demo"]').click();
  await page.waitForFunction(() => window.APP.tracks.size === 6 && [...window.APP.tracks.values()].every((t) => t.status === 'done'), null, { timeout: 120_000 });

  await page.locator('#btnSettings').click();
  await page.locator('[data-ctl]').click();
  await expect(page.locator('#ctlBody')).toContainText('0 von 49 geprüft');
  await page.locator('[data-c="conn"]').click();
  await expect(page.locator('#ctlBody')).toContainText('DDJ-FLX4');

  // Play links (Note 0B, Kanal 1) kommt an → geprüft
  await send(page, 0x90, 0x0b, 127);
  await expect(page.locator('tr[data-a="d1.play"]')).toContainText('geprüft');
  await expect(page.locator('#ctlBody')).toContainText('1 von 49 geprüft');

  // Sync links anlernen: der Controller schickt etwas anderes als die Vorlage
  await page.locator('[data-learn="d1.sync"]').click();
  await expect(page.locator('.ctllearn')).toContainText('Sync');
  await send(page, 0x90, 0x60, 127);
  await send(page, 0x90, 0x60, 0);
  await expect(page.locator('tr[data-a="d1.sync"] td.m')).toHaveText('Note 60 · Kanal 1');
  await expect(page.locator('.ctllearn')).toHaveCount(0);

  // Crossfader anlernen: 14 Bit (CC 1F + CC 3F)
  await page.locator('[data-learn="xf"]').click();
  for (const v of [10, 20, 30]) { await send(page, 0xb6, 0x1f, v); await send(page, 0xb6, 0x3f, 5); }
  await expect(page.locator('tr[data-a="xf"] td.m')).toHaveText('CC 1F · Kanal 7');

  // bleibt nach dem Neuladen
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('jailr-ctrl')));
  expect(saved.ctl.find((c) => c.a === 'd1.sync')).toEqual({ a: 'd1.sync', m: 'n:0:96', k: 'btn', ok: true });
  expect(saved.ctl.find((c) => c.a === 'xf').k).toBe('abs14');

  // Dialog zu: der Controller steuert die App
  await page.locator('#modal [data-close]').last().click();
  await send(page, 0xb6, 0x40, 1); // Browser eins runter → erster Track
  await send(page, 0xb6, 0x40, 1); // → zweiter
  await expect.poll(() => page.evaluate(() => window.APP.focus)).toBe(await page.evaluate(() => window.APP.view[1]));
  await send(page, 0x96, 0x46, 127); // Laden Deck 1 → vorhören ab A
  await expect.poll(() => page.evaluate(() => document.body.classList.contains('playing'))).toBe(true);
  await send(page, 0x90, 0x0b, 127); // Play → stopp
  await expect.poll(() => page.evaluate(() => document.body.classList.contains('playing'))).toBe(false);
  await send(page, 0x97, 0x00, 127); // Pad 1 → Hot Cue A
  await expect.poll(() => page.evaluate(() => document.body.classList.contains('playing'))).toBe(true);
  await expectNoErrors(page, errors);
});

test('Controller ohne Web MIDI: klare Ansage statt Fehler', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'requestMIDIAccess', { value: undefined, configurable: true }));
  const errors = await openApp(page);
  await page.locator('#btnSettings').click();
  await page.locator('[data-ctl]').click();
  await expect(page.locator('#ctlBody .note.warn')).toContainText('kein MIDI');
  await expect(page.locator('[data-c="wiz"]')).toBeDisabled();
  await expectNoErrors(page, errors);
});
