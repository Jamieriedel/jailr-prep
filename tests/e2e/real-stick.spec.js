// Jamies echter Stick (nur export.pdb, ohne Musik und ANLZ) gegen seine echte Collection.
// Beides liegt nur lokal in tests/fixtures/private/ (Titel und Pfade im Klartext, nicht im Repo). Ohne die Dateien wird der Test übersprungen.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors, stickSnapshot } from './helpers.js';

// Schnappschuss nur lokal (Klartext-Titel): beim ersten Lauf geschrieben, danach verglichen. Neu schreiben: Datei löschen.
const SNAP = 'tests/fixtures/private/real-stick-snapshot.json';
function privateGolden(obj) {
  const s = JSON.stringify(obj);
  if (!fs.existsSync(SNAP)) { fs.writeFileSync(SNAP, s); return; }
  expect(JSON.parse(s), 'App sieht den echten Stick anders als beim ersten Lauf').toEqual(JSON.parse(fs.readFileSync(SNAP, 'utf8')));
}

const STICK = 'tests/fixtures/private/stick';
const XML = 'tests/fixtures/private/rekordbox-2026-12-02.xml';

test('echter Stick: export.pdb lesen und mit der echten Collection verknüpfen', async ({ page }) => {
  test.skip(!fs.existsSync(STICK + '/PIONEER/rekordbox/export.pdb') || !fs.existsSync(XML), 'kein echter Stick-Export hinterlegt');
  const errors = await openApp(page);
  await page.setInputFiles('#inDir', STICK);
  await page.waitForFunction(() => window.APP.source === 'usb' && window.APP.tracks.size > 0);
  // warten, bis die App fertig gelesen hat (Anzahl bleibt 2 s gleich)
  let last = -1;
  for (let i = 0; i < 60; i++) { const n = await page.evaluate(() => window.APP.tracks.size + '|' + window.APP.playlists.length); if (n === last) break; last = n; await page.waitForTimeout(2000); }
  const stick = await page.evaluate(() => ({ n: window.APP.tracks.size, pls: window.APP.playlists.length, entries: window.APP.playlists.reduce((a, p) => a + p.ids.length, 0) }));
  await page.setInputFiles('#inXml', XML);
  await page.waitForFunction(() => window.APP.lib && window.APP.lib.n > 0, null, { timeout: 30_000 });
  const link = await page.evaluate(() => {
    const T = [...window.APP.tracks.values()], L = T.filter((t) => t.libT);
    return { linked: L.length, missing: T.length - L.length, uniq: new Set(L.map((t) => t.libT.id)).size, durOff: L.filter((t) => t.libT.dur && t.dur && Math.abs(t.libT.dur - t.dur) > 2).length };
  });
  console.log(`echter Stick: ${stick.n} Tracks, ${stick.pls} Playlists, ${stick.entries} Einträge; mit Collection verknüpft: ${link.linked}, nicht gefunden: ${link.missing}`);
  expect(link.uniq, 'kein Collection-Track doppelt vergeben').toBe(link.linked);
  expect(link.durOff, 'verknüpfte Tracks haben dieselbe Länge').toBe(0);
  privateGolden(await stickSnapshot(page));
  await expectNoErrors(page, errors);
});
