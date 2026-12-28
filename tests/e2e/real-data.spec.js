// Jamies echte, anonymisierte Collection (tests/fixtures/real/collection-anon.xml). Ohne die Datei wird der Test übersprungen.
import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors, loadCollection, golden } from './helpers.js';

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

  // Genau so eingelesen wie v4.0: jedes Grid, jeder Cue, jede Playlist. Die Golden File kommt vom Stand auf main (v4.0).
  const snap = await page.evaluate(() => {
    const A = window.APP;
    return {
      playlists: A.playlists.map((p) => ({ depth: p.folder.length, ids: p.ids })),
      tracks: [...A.tracks.values()].map((t) => ({
        id: t.id, ext: (t.path || '').split('.').pop().slice(0, 5), dur: t.dur, bpm: t.bpm, key: t.keyName, rating: t.rating,
        tempos: t.tempos, marks: t.marks.map((m) => [m.num, m.type, m.start, m.end ?? null, m.name || '']),
      })),
    };
  });
  golden('real-collection.json', JSON.stringify(snap) + '\n');
  await expectNoErrors(page, errors);
});
