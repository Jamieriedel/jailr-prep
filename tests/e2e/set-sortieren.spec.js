// Ganze Playlist ins Set, ohne Dauer: Mehrfach-Sortierung, eigene Rangfolge, Rückgängig, Neuladen, Export als eigene Datei. Mit Jamies echter (anonymisierter) Collection.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { openApp, loadCollection, selectPlaylist, grabDownload, expectNoErrors } from './helpers.js';
import { sandbox, installFakeFs } from './fake-fs.js';

const REAL = path.resolve('tests/fixtures/real/collection-anon.xml');
const ids = (page) => page.locator('#plan .pi[data-id]').evaluateAll((e) => e.map((x) => x.dataset.id));
const bpms = (page, l) => page.evaluate((x) => x.map((id) => window.APP.tracks.get(id).bpm), l);
/** Größter Rückschritt im Tempo. */
const back = (b) => { let top = 0, r = 0; for (const x of b) { r = Math.max(r, top - x); top = Math.max(top, x); } return r; };

test('Playlist mit 111 Tracks: ein Klick, alle drin, immer härter, Reihenfolge steht genau so in der XML', async ({ page }) => {
  const errors = await openApp(page);
  await loadCollection(page, REAL);
  await selectPlaylist(page, 'Liste 1083');
  const all = await page.evaluate(() => [...new Set(window.APP.playlists[window.APP.cur].ids)]);
  expect(all.length).toBe(111);
  await page.locator('#btnSet').click();
  await expect(page.locator('#plan .pi[data-id]')).toHaveCount(111);
  await expect(page.locator('#pMin')).toHaveCount(0); // keine Dauer nötig
  await expect(page.locator('[data-pm="all"]')).toHaveText('Alle 111 Tracks');
  const hart = await ids(page);
  expect([...hart].sort()).toEqual([...all].sort());
  expect(back(await bpms(page, hart))).toBeLessThan(3);
  await expect(page.locator('#pOrd')).toContainText('BPM 148 → 170');

  // Vorlage wechseln sortiert sofort um, Rückgängig holt die Reihenfolge samt Ebenen zurück
  await page.locator('[data-op="genre"]').click();
  expect(await ids(page)).not.toEqual(hart);
  await expect(page.locator('.plv b')).toHaveText(['Genre', 'BPM', 'Energie', 'Tonart']);
  await page.locator('[data-p="undo"]').click();
  expect(await ids(page)).toEqual(hart);
  await expect(page.locator('.plv b')).toHaveText(['Intensität', 'Genre', 'Tonart']);

  // Eigene Rangfolge: Genre → Tonart → BPM → Energie
  await page.locator('[data-op="genre"]').click();
  await page.locator('[data-lu="3"]').click();
  await page.locator('[data-lu="2"]').click();
  await expect(page.locator('.plv b')).toHaveText(['Genre', 'Tonart', 'BPM', 'Energie']);
  await expect(page.locator('.plev')).toContainText('Eigene Reihenfolge');
  await page.locator('[data-ld="2"]').click(); // BPM fallend
  await expect(page.locator('[data-ld="2"]')).toHaveText('↓');
  await page.locator('[data-lx="3"]').click();
  await page.locator('#pLvAdd').selectOption('energy');
  await expect(page.locator('.plv b')).toHaveText(['Genre', 'Tonart', 'BPM', 'Energie']);
  await page.locator('[data-op="tempo"]').click();
  const tempo = await ids(page);
  expect(back(await bpms(page, tempo))).toBeLessThanOrEqual(1);

  // Fixierter Track behält beim Umsortieren seinen Platz
  await page.locator('#plan .pi').nth(4).hover();
  await page.locator('#plan .pi').nth(4).locator('[data-lock]').click();
  await page.locator('[data-op="hart"]').click();
  expect((await ids(page))[4]).toBe(tempo[4]);
  const final = await ids(page);

  // Export: eigene Datei, genau diese Reihenfolge
  await page.locator('#pName').fill('ANL Set');
  await page.locator('#pName').dispatchEvent('change');
  await page.locator('#plan [data-menu="pEx"]').click();
  await page.locator('#pEx [data-p="xml"]').click();
  await expect(page.locator('#modal')).toContainText('Überschreibt nichts');
  const dl = await grabDownload(page, () => page.locator('#modal [data-act="doPlanXml"]').click());
  expect(dl.name).toBe('WAVR ANL Set.xml');
  const xml = dl.buf.toString('utf8');
  expect([...xml.matchAll(/<TRACK Key="(\d+)"/g)].map((m) => m[1])).toEqual(final);
  const tone = (x) => new Map([...x.matchAll(/<TRACK\b[^>]*Location=[^>]*>/g)].map(([t]) => [t.match(/TrackID="(\d+)"/)[1], (t.match(/Tonality="([^"]*)"/) || [])[1]]));
  const src = tone(fs.readFileSync(REAL, 'utf8')), out = tone(xml);
  for (const id of final) expect(out.get(id), 'in der App Camelot, in der Datei bleibt die Schreibweise der Library').toBe(src.get(id));
  await page.keyboard.press('Escape');

  // Nach dem Neuladen ist alles noch da
  await page.waitForTimeout(500);
  await page.reload();
  await loadCollection(page, REAL);
  if (!(await page.locator('#plan').isVisible())) await page.locator('#prepSw [data-view="plan"]').click();
  await expect(page.locator('#plan .pi[data-id]')).toHaveCount(111);
  expect(await ids(page)).toEqual(final);
  await expect(page.locator('[data-op="hart"]')).toHaveAttribute('aria-pressed', 'true');
  await expectNoErrors(page, errors);
});

test('Nach Zeit und Kurve gibt es weiter, auch zusammen mit Sortieren', async ({ page }) => {
  const errors = await openApp(page);
  await loadCollection(page, REAL);
  await selectPlaylist(page, 'Liste 1083');
  await page.locator('#prepSw [data-view="plan"]').click();
  await expect(page.locator('#pMin')).toBeVisible(); // Vorgabe wie bisher: nach Zeit, mit Kurve
  await expect(page.locator('.plev')).toHaveCount(0);
  await page.locator('[data-po="sort"]').click();
  await page.locator('#plan [data-p="build"]').click();
  await page.locator('#pName').fill('Mein Name');
  await page.locator('#pName').dispatchEvent('change');
  const n = await page.locator('#plan .pi[data-id]').count();
  expect(n).toBeGreaterThan(8); expect(n).toBeLessThan(40);
  await page.locator('[data-po="curve"]').click();
  await expect(page.locator('[data-cv="warm"]')).toBeVisible();
  // Rückgängig dreht nur die Reihenfolge zurück, nicht den Namen
  await page.locator('[data-p="undo"]').click();
  await expect(page.locator('#pName')).toHaveValue('Mein Name');
  await page.locator('[data-pm="all"]').click();
  await page.locator('#plan [data-p="build"]').click();
  await expect(page.locator('#plan .pi[data-id]')).toHaveCount(111);
  // „Set aus Playlist“ ersetzt das Set. Rückgängig holt altes Set, Name und Playlist-Auswahl zurück, Wiederholen das neue.
  await page.locator('#prepSw [data-view="prep"]').click();
  await selectPlaylist(page, 'Liste 1079');
  await page.locator('#btnSet').click();
  await expect(page.locator('#pName')).toHaveValue('Liste 1079 Set');
  await page.locator('[data-p="undo"]').click();
  await expect(page.locator('#plan .pi[data-id]')).toHaveCount(111);
  await expect(page.locator('#pName')).toHaveValue('Mein Name');
  await page.locator('#plan [data-menu="pMenu"]').click();
  await page.locator('[data-p="redo"]').click();
  await expect(page.locator('#pName')).toHaveValue('Liste 1079 Set');
  await expectNoErrors(page, errors);
});

test('Keys stehen überall in Camelot, auch wenn die Library Abm schreibt', async ({ page }) => {
  const errors = await openApp(page);
  await loadCollection(page, REAL);
  const r = await page.evaluate(() => { const l = [...window.APP.tracks.values()]; return { classic: l.filter((t) => t.keyRaw && !/^\d+[AB]$/.test(t.keyRaw)).length, bad: l.filter((t) => t.keyRaw && !/^\d+[AB]$/.test(t.cam)).map((t) => t.keyRaw) }; });
  expect(r.classic).toBeGreaterThan(10);
  expect(r.bad).toEqual([]);
  await page.locator('#side [data-pl="-1"]').click();
  await page.locator('#q').fill('Titel 0001');
  const row = page.locator('tr.r', { hasText: 'Titel 0001' }).first();
  await expect(row.locator('.kc')).toHaveText('1A');
  await expect(row).not.toContainText('Abm');
  await expect(row.locator('.kc')).toHaveAttribute('title', 'Abm');
  await row.click();
  await expect(page.locator('#dFacts')).toContainText('1A');
  await expect(page.locator('#dFacts')).not.toContainText('Abm');
  await expectNoErrors(page, errors);
});

test('Set als eigene Datei: WAVR.xml bleibt unberührt, feste Datei geht auf Wunsch', async ({ page }) => {
  const fake = await installFakeFs(page, sandbox());
  const errors = await openApp(page, { pickers: true });
  await loadCollection(page, REAL);
  await selectPlaylist(page, 'Liste 1079');
  await page.locator('#btnSet').click();
  const open = async () => { await page.locator('#plan [data-menu="pEx"]').click(); await page.locator('#pEx [data-p="xml"]').click(); };
  const save = async () => { await page.locator('#modal [data-act="doPlanXml"]').click(); await expect(page.locator('#modal')).toContainText('geprüft'); await page.keyboard.press('Escape'); };
  // 1. feste Datei
  await open(); await page.locator('input[name="setfile"][value="fix"]').check(); await expect(page.locator('#xFile')).toBeVisible();
  fake.pick('save', 'rb/WAVR.xml'); await save();
  const fixed = fake.read('rb/WAVR.xml').toString('utf8');
  // 2. eigene Datei nach Umsortieren
  await page.locator('[data-op="key"]').click();
  await open(); await page.locator('input[name="setfile"][value="own"]').check();
  fake.pick('save', 'rb/WAVR Liste 1079 Set.xml'); await save();
  expect(fake.picks.map((p) => p.opt?.suggestedName)).toEqual(['WAVR.xml', 'WAVR Liste 1079 Set.xml']);
  expect(fake.read('rb/WAVR.xml').toString('utf8'), 'WAVR.xml unverändert').toBe(fixed);
  expect(fake.read('rb/WAVR Liste 1079 Set.xml').toString('utf8')).toContain('<DJ_PLAYLISTS');
  await expectNoErrors(page, errors);
});
