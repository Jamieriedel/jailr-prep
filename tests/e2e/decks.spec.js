// Deck-Modus: zwei Decks mit der Demo-Library laden, abspielen, Sync, Hot Cue, Loop, Beat Jump, Controller.
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors } from './helpers.js';

test('Decks: laden, Play, Sync, Pads, Loop, Beat Jump und Controller', async ({ page }) => {
  await page.addInitScript(() => {
    const input = { name: 'DDJ-FLX4', state: 'connected', onmidimessage: null };
    window.__out = []; // was die App an den Controller schickt (LEDs)
    const acc = { inputs: new Map([['in', input]]), outputs: new Map([['out', { send: (b) => window.__out.push([...b]) }]]), onstatechange: null };
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => acc, configurable: true });
    window.__midi = (...b) => input.onmidimessage && input.onmidimessage({ data: new Uint8Array(b) });
    // letzter gesendeter Wert einer LED (Status, Note)
    window.__led = (st, n) => { const m = window.__out.filter((b) => b[0] === st && b[1] === n).pop(); return m ? m[2] : null; };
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
  await page.locator('.dk[data-d="2"] [data-tg="sync"]').click();
  expect(await D(() => window.DECKS[1].rate)).toBeCloseTo(126 / 128, 3);
  await expect(page.locator('.dk[data-d="2"] .dkb')).toHaveText('126.0');
  await expect(page.locator('.dk[data-d="2"] .dkp')).toHaveText('-1.6 %');
  await expect(page.locator('.dk[data-d="1"]')).toHaveClass(/on/);

  // Pad D springt auf Hot Cue D
  const ctD = await D(() => window.DECKS[0].ct.D);
  await page.locator('.dk[data-d="1"] [data-pad="D"]').click();
  // Quantize hält die Phase im Beat: Position liegt ab dem Cue höchstens einen Beat (plus Laufzeit) dahinter
  const dD = (await D(() => window.DECKS[0].at)) - ctD;
  expect(dD).toBeGreaterThan(-0.05);
  expect(dD).toBeLessThan(60 / 126 + 0.5);

  // Loop 8 Beats, wieder aus
  await page.locator('.dk[data-d="1"] [data-loop="8"]').click();
  const lp = await D(() => window.DECKS[0].loop);
  expect(lp[1] - lp[0]).toBeCloseTo((8 * 60) / 126, 2);
  await page.locator('.dk[data-d="1"] [data-loop="0"]').click();
  expect(await D(() => window.DECKS[0].loop)).toBeNull();

  // Deck 1 stoppen, Beat Jump +4 Beats
  await page.locator('.dk[data-d="1"] [data-play]').click();
  await page.waitForTimeout(300);
  const p0 = await D(() => window.DECKS[0].at);
  await page.locator('.dk[data-d="1"] [data-jump="1"]').click();
  await page.waitForTimeout(300);
  expect(await D(() => window.DECKS[0].at) - p0).toBeCloseTo((4 * 60) / 126, 2);

  // Controller: Play links startet Deck 1, Crossfader ganz links, Tempo-Fader ganz oben = −8 %
  await page.evaluate(() => window.__midi(0x90, 0x0b, 127));
  await expect.poll(() => D(() => window.DECKS[0].on)).toBe(true);
  // LED-Rückmeldung: Play links an, Sync rechts an, Pads mit Hot Cue an, leere Pads aus
  const led = (st, n) => page.evaluate(([st, n]) => window.__led(st, n), [st, n]);
  await expect.poll(() => led(0x90, 0x0b)).toBe(127);
  await expect.poll(() => led(0x91, 0x58)).toBe(127);
  const pads = await page.locator('.dk[data-d="1"] [data-pad]').evaluateAll((els) => els.map((e) => !e.hasAttribute('data-empty')));
  expect(pads.length).toBe(8);
  for (let i = 0; i < 8; i++) expect(await led(0x97, i)).toBe(pads[i] ? 127 : 0);
  await page.evaluate(() => window.__midi(0x90, 0x0b, 127));
  await expect.poll(() => led(0x90, 0x0b)).toBe(0);
  await page.evaluate(() => window.__midi(0x90, 0x0b, 127));
  await expect.poll(() => led(0x90, 0x0b)).toBe(127);
  await page.evaluate(() => { window.__midi(0xb6, 0x1f, 0); window.__midi(0xb0, 0x00, 127); window.__midi(0xb0, 0x20, 127); });
  expect(await D(() => window.DECKS[0].rate)).toBeCloseTo(0.92, 3);
  // Laden auf ein laufendes Deck wird verweigert
  await page.locator('.dkr', { hasText: 'Nachtbus' }).locator('[data-ld="1"]').click();
  await expect(page.locator('.dk[data-d="1"] .dkt b')).toHaveText('Treppenhaus');
  await expectNoErrors(page, errors);
});

test('Performance: Keylock, Hot Cue setzen, Was passt, Aufnahme in Set Master', async ({ page }) => {
  await page.addInitScript(() => {
    const input = { name: 'DDJ-FLX4', state: 'connected', onmidimessage: null };
    const acc = { inputs: new Map([['in', input]]), outputs: new Map(), onstatechange: null };
    Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => acc, configurable: true });
    window.__midi = (...b) => input.onmidimessage && input.onmidimessage({ data: new Uint8Array(b) });
    localStorage.setItem('jailr-ctrl-on', '1');
  });
  const errors = await openApp(page);
  await page.locator('#main [data-act="demo"]').click();
  await page.waitForFunction(() => window.APP.tracks.size === 6 && [...window.APP.tracks.values()].every((t) => t.status === 'done'), null, { timeout: 120_000 });
  await page.locator('[data-view="decks"]').click();
  const D = (fn) => page.evaluate(fn);
  // Keylock und Quantize sind von Anfang an an
  await expect(page.locator('[data-q]')).toHaveClass(/on/);
  await expect(page.locator('.dk[data-d="1"] [data-tg="keylock"]')).toHaveClass(/on/);
  await page.locator('.dkr', { hasText: 'Treppenhaus' }).locator('[data-ld="1"]').click();
  await page.waitForFunction(() => window.DECKS[0].buf);
  await page.locator('.dk[data-d="1"] [data-tg="keylock"]').click();
  expect(await D(() => window.DECKS[0].keylock)).toBe(false);

  // Aufnahme starten, Deck 1 spielt, Aufnahme stoppen → WAV mit Trackliste
  await page.locator('[data-rec]').click();
  await page.locator('.dk[data-d="1"] [data-play]').click();
  await page.waitForFunction(() => window.DECKS.dk.rec && window.DECKS.dk.rec.frames / 44100 > 1, null, { timeout: 30_000 });
  expect(await D(() => window.DECKS[0].at)).toBeGreaterThan((await D(() => window.DECKS[0].cue)) + 0.8);

  // Shift + Pad A am Controller setzt Hot Cue A an der aktuellen Stelle (auf den Beat gerastet)
  const a0 = await D(() => window.DECKS[0].ct.A);
  await page.evaluate(() => { window.__midi(0x90, 0x3f, 127); window.__midi(0x97, 0x00, 127); window.__midi(0x90, 0x3f, 0); });
  await expect.poll(() => D(() => window.DECKS[0].ct.A)).not.toBeCloseTo(a0, 1);
  expect(Math.abs((await D(() => window.DECKS[0].ct.A)) - (await D(() => window.DECKS[0].at)))).toBeLessThan(1);

  // Was passt: Liste sortiert nach Punkten zum laufenden Track
  await page.locator('#dkMatch').click();
  await expect(page.locator('.dkr')).toHaveCount(5);
  const sc = await page.locator('.dkr .sc').allTextContents();
  expect(sc.map(Number)).toEqual([...sc.map(Number)].sort((a, b) => b - a));

  await page.waitForFunction(() => window.DECKS.dk.rec.frames / 48000 > 6, null, { timeout: 60_000 }); // Set Master braucht mindestens 5 Sekunden Audio
  await page.locator('[data-rec]').click();
  await expect(page.locator('[data-rec-sm]')).toBeVisible();
  const rec = await D(() => ({ n: window.DECKS.dk.recDone.n, size: window.DECKS.dk.recDone.wav.size, sec: window.DECKS.dk.recDone.sec }));
  expect(rec.n).toBe(1);
  expect(rec.sec).toBeGreaterThan(1);
  expect(rec.size).toBeGreaterThan(44 + 44100 * 4);
  await page.locator('.dk[data-d="1"] [data-play]').click();
  await page.locator('[data-rec-sm]').click();
  await expect(page.locator('#master')).toBeVisible();
  await expect(page.locator('#master')).toContainText('WAVR Mix', { timeout: 60_000 }); // Set Master liest und analysiert die Aufnahme erst
  await expectNoErrors(page, errors);
});

test('Latenz-Ausgleich: Anzeige läuft dem Audio-Thread um die eingestellte Latenz hinterher', async ({ page }) => {
  const errors = await openApp(page);
  await page.locator('#main [data-act="demo"]').click();
  await page.waitForFunction(() => window.APP.tracks.size === 6 && [...window.APP.tracks.values()].every((t) => t.status === 'done'), null, { timeout: 120_000 });
  await page.locator('[data-view="decks"]').click();
  await page.locator('.dkr', { hasText: 'Treppenhaus' }).locator('[data-ld="1"]').click();
  await page.waitForFunction(() => window.DECKS[0].buf && window.DECKS[0].wave);
  const D = (fn) => page.evaluate(fn);

  // ohne Korrektur: Anzeige = Audio-Thread minus das, was der Browser meldet (headless meist 0)
  await page.locator('.dkopt > summary').click(); // Latenz steckt im Menü „Audio“
  await expect(page.locator('[data-lat]')).toBeVisible();
  await page.locator('[data-lat]').fill('300');
  await page.locator('.dkbrh b').click(); // Klick daneben schließt das Menü
  await expect(page.locator('.dkpop')).toBeHidden();
  expect(await D(() => JSON.parse(localStorage.getItem('jailr-decks')).lat)).toBe(300);
  await page.locator('.dk[data-d="1"] [data-play]').click();
  // direkt nach dem Start steht die Anzeige noch (der Ton ist noch unterwegs)
  const s = await D(() => [window.DECKS[0].at, window.DECKS[0].heard]);
  expect(s[0] - s[1]).toBeLessThanOrEqual(0.31);
  await page.waitForTimeout(800);
  const [at, heard] = await D(() => [window.DECKS[0].at, window.DECKS[0].heard]);
  expect(at - heard).toBeGreaterThan(0.29);
  expect(at - heard).toBeLessThan(0.6);
  // gestoppt: keine Verschiebung
  await page.locator('.dk[data-d="1"] [data-play]').click();
  await page.waitForFunction(() => !window.DECKS[0].on);
  expect(await D(() => window.DECKS[0].at - window.DECKS[0].heard)).toBe(0);
  // Wert bleibt nach Neuladen
  await page.reload();
  await page.waitForFunction(() => window.DECKS);
  expect(await D(() => window.DECKS.dk.lat)).toBe(300);
  await expectNoErrors(page, errors);
});

// Performance am Handy (22.12.2026): Bühnenansicht ohne Kopfzeile und Tabs, hochkant ein Deck, „Anzeige“ für den Controller.
test('Performance am Handy: hochkant ein Deck, Anzeige-Modus, quer beide Decks, Modus-Menü', async ({ page }) => {
  const errors = await openApp(page);
  await page.setViewportSize({ width: 402, height: 874 });
  await page.locator('#main [data-act="demo"]').click();
  await page.waitForFunction(() => window.APP.tracks.size === 6 && [...window.APP.tracks.values()].every((t) => t.status === 'done'), null, { timeout: 120_000 });
  await page.locator('#viewSw [data-view="decks"]').click();
  await expect(page.locator('#rail')).toBeHidden(); // ganzer Bildschirm für die Decks
  await expect(page.locator('header')).toBeHidden();
  const box = await page.locator('#decks').boundingBox();
  expect(box.y).toBeLessThanOrEqual(1);
  expect(box.height).toBeGreaterThanOrEqual(873);
  // hochkant: ein Deck, Laden auf Deck 2 zeigt Deck 2
  await expect(page.locator('.dk[data-d="1"]')).toBeVisible();
  await expect(page.locator('.dk[data-d="2"]')).toBeHidden();
  await page.locator('.dkr', { hasText: 'Lagerhalle' }).locator('[data-ld="2"]').click();
  await expect(page.locator('.dk[data-d="2"]')).toBeVisible();
  await expect(page.locator('.dk[data-d="1"]')).toBeHidden();
  await expect(page.locator('.dk[data-d="2"] .dkt b')).toHaveText('Lagerhalle');
  await page.locator('[data-one="1"]').click();
  await expect(page.locator('.dk[data-d="1"]')).toBeVisible();
  // Anzeige: beide Decks, keine Touch-Bedienung, bleibt gemerkt
  await page.locator('[data-disp]').click();
  await expect(page.locator('#decks')).toHaveClass(/disp/);
  await expect(page.locator('.dk[data-d="1"]')).toBeVisible();
  await expect(page.locator('.dk[data-d="2"]')).toBeVisible();
  await expect(page.locator('.dk[data-d="1"] [data-play]')).toBeHidden();
  await expect(page.locator('.dkmix')).toBeHidden();
  await expect(page.locator('.dk[data-d="2"] .psrem')).toBeVisible();
  // Player-Bildschirm: eigene Wellenform pro Deck, BPM groß, Countdown zum nächsten Cue in Takten
  await expect(page.locator('.dk[data-d="2"] .ps .psw')).toBeVisible();
  await expect(page.locator('.dk[data-d="2"] .psb')).toHaveText('128.0');
  await expect(page.locator('.dk[data-d="2"] .psbn')).toContainText('bis'); // Takte bis zum nächsten Cue, mit Namen
  await expect(page.locator('.dk[data-d="2"] .psletters span')).not.toHaveCount(0); // Cue-Buchstaben über der Übersicht
  await expect(page.locator('#dkZoom')).toBeHidden(); // gemeinsame Wellenform nur am Rechner
  // quer: ein Deck als ganzer Bildschirm, das andere als Streifen darüber, alles ohne Scrollen sichtbar
  await page.setViewportSize({ width: 874, height: 402 });
  await expect(page.locator('.dk[data-d="1"] .psother')).toBeVisible();
  await expect(page.locator('.dk[data-d="2"]')).toBeHidden();
  const num = await page.locator('.dk[data-d="1"] .psnum').boundingBox();
  expect(num.y + num.height).toBeLessThanOrEqual(402);
  await expect(page.locator('#rail')).toBeHidden();
  await page.locator('[data-disp]').click(); // zurück auf Touch
  await expect(page.locator('#decks')).not.toHaveClass(/disp/);
  // Modus-Menü in der Deck-Leiste führt zurück zu Prep
  await page.locator('.dkmodes > summary').click();
  await page.locator('[data-mode-go="prep"]').click();
  await expect(page.locator('#main')).toBeVisible();
  await expect(page.locator('#decks')).toBeHidden();
  await expectNoErrors(page, errors);
});
