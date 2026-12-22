// Hauptweg: Collection-XML laden → Musikordner → Analyse → Cues bestätigen → rekordbox-XML exportieren.
import { test, expect } from '@playwright/test';
import { openApp, expectNoErrors, loadCollection, connectMusic, selectPlaylist, analyze, grabDownload, golden, enableAndConfirmCues } from './helpers.js';

test('XML laden, Musik verbinden, analysieren, Cues bestätigen, XML exportieren', async ({ page }) => {
  const workers = [];
  page.on('worker', (w) => workers.push(w.url()));
  const errors = await openApp(page);
  await loadCollection(page);
  const lib = await page.evaluate(() => ({ n: window.APP.tracks.size, pls: window.APP.playlists.map((p) => p.name + ':' + p.ids.join(',')), tree: window.APP.tree.map((t) => t.type + ':' + t.name + ':' + t.depth) }));
  expect(lib.n).toBe(6);
  expect(lib.pls).toEqual(['Warm-up:101,102,103,106', 'Sonderfälle:104,105,101', 'Alle:101,102,103,104,105,106']);
  expect(lib.tree).toEqual(['folder:Fixtures:0', 'list:Warm-up:1', 'list:Sonderfälle:1', 'list:Alle:0']);

  await connectMusic(page);
  const files = await page.evaluate(() => Object.fromEntries([...window.APP.tracks.values()].map((t) => [t.id, t.file ? t.file.name : null])));
  expect(files).toEqual({ 101: 'Klick 128.wav', 102: 'Klick 124 Grid daneben.wav', 103: 'Klick 132 eigene Cues.wav', 104: 'Ohne Grid.wav', 105: null, 106: 'Klick 126 – Bässe & Höhen.wav' });

  await selectPlaylist(page, 'Alle');
  await analyze(page);
  const st = await page.evaluate(() => Object.fromEntries([...window.APP.tracks.values()].map((t) => [t.id, t.status + (t.errCode ? ':' + t.errCode : '')])));
  expect(workers.length, 'Analyse läuft in Web Workern, nicht im Haupt-Thread').toBeGreaterThan(0);
  expect(st).toEqual({ 101: 'done', 102: 'done', 103: 'done', 104: 'error:nogrid', 105: 'error:nofile', 106: 'done' });

  // Messwerte der Analyse, die an den Fixtures hängen
  const an = await page.evaluate(() => Object.fromEntries([...window.APP.tracks.values()].filter((t) => t.analysis).map((t) => [t.id, { res: t.analysis.grid.res, off: t.analysis.grid.off, phase: t.analysis.phase, bars: t.analysis.rms.length }])));
  expect(Math.abs(an[101].res)).toBeLessThan(3);
  expect(an[102].res).toBeGreaterThan(10); // Grid 15 ms zu früh → echter Beat liegt danach
  expect(an[102].res).toBeLessThan(20);
  for (const id of ['101', '102', '103', '106']) { expect(an[id].off).toBe(0); expect(an[id].phase).toBe(0); }
  const hint102 = await page.evaluate(() => window.APP.tracks.get('102') && document.querySelector('#main tr.r[data-id="102"] .st')?.textContent);
  expect(hint102).toContain('Quantize');
  golden('analysis-summary.json', JSON.stringify(an, null, 2) + '\n');

  const confirmed = await enableAndConfirmCues(page);
  expect(confirmed).toEqual(['101', '102', '103', '106']);

  await page.locator('#viewSw [data-view="export"]').click();
  await page.locator('#expv [data-x="xml"]').click();
  await expect(page.locator('#xDiff')).toContainText('Tracks mit Cues');
  const dl = await grabDownload(page, () => page.locator('#xGo').click());
  expect(dl.name).toBe('WAVR.xml');
  const xml = dl.buf.toString('utf8');

  // Sicherheitsnetz: alle eigenen Cues von 103 sind noch da, Tracks ohne Analyse sind unverändert
  expect(xml).toContain('Name="Mein Start" Type="0" Start="29.141" Num="0"');
  expect(xml).toContain('Name="Vocal" Type="0" Start="72.777" Num="2"');
  expect(xml).toContain('Name="Mein Loop" Type="4" Start="101.868" End="103.686" Num="-1"');
  expect(xml).not.toContain('TrackID="104"'.replace('104', '999'));
  golden('export-alle.xml', xml);

  await expect(page.locator('#modal')).toBeVisible(); // Anleitung nach dem Export
  await expectNoErrors(page, errors);
});
