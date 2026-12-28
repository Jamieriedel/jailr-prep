// Jamies Weg: eine Wiedergabeliste als XML, bearbeiten, danach die nächste XML laden. Nichts darf verloren gehen.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { openApp, loadCollection, grabDownload, expectNoErrors } from './helpers.js';

const REAL = path.resolve('tests/fixtures/real/collection-anon.xml');
/** XML mit nur einer Wiedergabeliste und nur deren Tracks, aus der echten Collection geschnitten. */
function onlyPlaylist(name, file) {
  const xml = fs.readFileSync(REAL, 'utf8'), node = xml.match(new RegExp(`<NODE Name="${name}" Type="1"[^>]*>[\\s\\S]*?</NODE>`))[0];
  const ids = new Set([...node.matchAll(/Key="(\d+)"/g)].map((m) => m[1]));
  const tracks = [...xml.matchAll(/<TRACK\s+TrackID="(\d+)"[\s\S]*?(?:<\/TRACK>|\/>(?=\s*<(?:TRACK|\/COLLECTION)))/g)].filter((m) => ids.has(m[1])).map((m) => m[0]);
  expect(tracks.length).toBe(ids.size);
  fs.writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>\n<DJ_PLAYLISTS Version="1.0.0"><PRODUCT Name="rekordbox" Version="7.2.20" Company="AlphaTheta"/><COLLECTION Entries="${tracks.length}">${tracks.join('\n')}</COLLECTION><PLAYLISTS><NODE Type="0" Name="ROOT" Count="1">${node}</NODE></PLAYLISTS></DJ_PLAYLISTS>`);
  return file;
}
const count = (page, n) => expect(page.locator('#plan .pi[data-id]')).toHaveCount(n);
const prep = (page) => page.locator('#prepSw [data-view="prep"]').click();
const reload = async (page, f, n) => { await page.setInputFiles('#inXml', f); await page.waitForFunction((k) => window.APP.tracks.size === k, n); await page.waitForTimeout(300); };

test('Eine Wiedergabeliste als XML: laden, Set, Export; nächste XML laden lässt das alte Set bestehen', async ({ page }, info) => {
  const a = onlyPlaylist('Liste 1080', info.outputPath('a.xml')), b = onlyPlaylist('Liste 1088', info.outputPath('b.xml'));
  const errors = await openApp(page);
  await loadCollection(page, a);
  expect(await page.evaluate(() => [window.APP.tracks.size, window.APP.playlists.length, window.APP.cur])).toEqual([90, 1, 0]);
  await page.locator('#btnSet').click();
  await count(page, 90);
  const order = await page.locator('#plan .pi').evaluateAll((e) => e.map((x) => x.dataset.id));
  await page.locator('#plan [data-menu="pEx"]').click();
  await page.locator('#pEx [data-p="xml"]').click();
  const dl = await grabDownload(page, () => page.locator('#modal [data-act="doPlanXml"]').click());
  expect([...dl.buf.toString('utf8').matchAll(/<TRACK Key="(\d+)"/g)].map((m) => m[1])).toEqual(order);
  await expect(page.locator('#modal h2')).toHaveText('Gespeichert');
  await page.keyboard.press('Escape');

  // Nächste Wiedergabeliste: das offene Set wird abgelegt, ein neues überschreibt es nicht
  await prep(page);
  await reload(page, b, 26);
  await expect(page.locator('#toasts .toast').filter({ hasText: 'Dein Set „Liste 1080 Set“' })).toHaveCount(1);
  await page.locator('#btnSet').click();
  await count(page, 26);
  await expect(page.locator('#pName')).toHaveValue('Liste 1088 Set');
  await page.waitForTimeout(500);

  // Zurück zur ersten: Set laden, gleiche Reihenfolge
  await prep(page);
  await reload(page, a, 90);
  await page.locator('#prepSw [data-view="plan"]').click();
  await page.locator('.pmore summary').click();
  await page.locator('[data-load="Liste 1080 Set"]').click();
  await count(page, 90);
  expect(await page.locator('#plan .pi').evaluateAll((e) => e.map((x) => x.dataset.id))).toEqual(order);

  // Dieselbe XML noch einmal: nichts wird doppelt abgelegt
  await reload(page, a, 90);
  await expect(page.locator('.psaved')).toHaveCount(2);
  await expectNoErrors(page, errors);
});

test('m3u8 und txt: Erklärung statt Fehler, Library bleibt', async ({ page }, info) => {
  const errors = await openApp(page);
  await loadCollection(page, REAL);
  const f = info.outputPath('liste.m3u8');
  fs.writeFileSync(f, '#EXTM3U\n#EXTINF:200,A - B\n/x.mp3\n');
  await page.setInputFiles('#inXml', f);
  await expect(page.locator('#toasts .toast').last()).toContainText('nur die Titelliste');
  expect(await page.evaluate(() => window.APP.tracks.size)).toBe(661);
  await expectNoErrors(page, errors);
});
