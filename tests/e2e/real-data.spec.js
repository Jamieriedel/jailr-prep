// Jamies echte, anonymisierte Collection (tests/fixtures/real/collection-anon.xml). Ohne die Datei wird der Test übersprungen.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors, loadCollection } from './helpers.js';

const REAL = 'tests/fixtures/real/collection-anon.xml';

test('echte Collection lädt vollständig', async ({ page }) => {
  test.skip(!fs.existsSync(REAL), 'keine echte Collection hinterlegt');
  const xml = fs.readFileSync(REAL, 'utf8');
  const nTracks = (xml.match(/<TRACK\b[^>]*\bLocation=/g) || []).length;
  const nLists = (xml.match(/<NODE\b[^>]*Type="1"/g) || []).length;
  const errors = await openApp(page);
  await loadCollection(page, REAL);
  const s = await page.evaluate(() => ({ n: window.APP.tracks.size, pls: window.APP.playlists.length, marks: [...window.APP.tracks.values()].reduce((a, t) => a + t.marks.length, 0), grids: [...window.APP.tracks.values()].filter((t) => t.tempos.length).length }));
  expect(s.n).toBe(nTracks);
  expect(s.pls).toBe(nLists);
  expect(s.marks).toBe((xml.match(/<POSITION_MARK\b/g) || []).length);
  console.log(`echte Collection: ${s.n} Tracks, ${s.pls} Playlists, ${s.marks} Cues, ${s.grids} mit Beatgrid`);
  await expectNoErrors(page, errors);
});
