// USB-Stick (export.pdb + ANLZ) laden, mit der Collection verknüpfen, analysieren, exportieren.
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { FX, openApp, expectNoErrors, selectPlaylist, analyze, grabDownload, golden, enableAndConfirmCues, stickSnapshot } from './helpers.js';

const STICK = path.join(FX, 'stick', 'JAILRSTICK');

test('Mini-Stick laden: Playlists, Grid und Cues aus export.pdb und ANLZ', async ({ page }) => {
  const errors = await openApp(page);
  await page.setInputFiles('#inDir', STICK);
  await page.waitForFunction(() => window.APP.source === 'usb' && window.APP.tracks.size === 3);
  // zweite Library (OneLibrary, verschlüsselt) wird gelesen und mit export.pdb verglichen
  await expect(page.locator('#toasts .toast').filter({ hasText: 'Beide stimmen überein: 3 Tracks, 2 Playlists' })).toHaveCount(1);
  expect(await page.evaluate(() => window.APP.oneLib)).toMatchObject({ same: true, tracks: [3, 3], playlists: [2, 2], device: 'JAILRSTICK' });
  const s = await page.evaluate(() => {
    const A = window.APP;
    return {
      vol: A.volName,
      pls: A.playlists.map((p) => [...p.folder, p.name].join('/') + ':' + p.ids.join(',')),
      tracks: [...A.tracks.values()].map((t) => ({ id: t.id, title: t.title, artist: t.artist, key: t.keyName, bpm: t.bpm, rating: t.rating, file: !!t.file, tempos: t.tempos.slice(0, 1), marks: t.marks, pwav: (t.pwav || []).length })),
    };
  });
  expect(s.vol).toBe('JAILRSTICK');
  expect(s.pls).toEqual(['Fixtures/Stick Set:2,1,3', 'Nur einer:3']);
  expect(s.tracks.map((t) => t.title)).toEqual(['Klick 128', 'Klick 132 eigene Cues', 'Klick 126 – Bässe & Höhen']);
  expect(s.tracks.every((t) => t.file)).toBe(true);
  const t2 = s.tracks.find((t) => t.id === '2');
  expect(t2.tempos).toEqual([{ t: 0.05, bpm: 132, beat: 1 }]);
  expect(t2.marks.map((m) => [m.num, m.type, m.start, m.end])).toEqual([[0, 0, 29.141, null], [2, 0, 72.777, null], [-1, 0, 0.05, null], [-1, 4, 101.868, 103.686]]);
  expect(t2.rating).toBe(153);
  expect(s.tracks.find((t) => t.id === '3').artist).toBe('Jürgen Fixture');
  // jedes Feld, wie die App den Stick sieht (festgehalten vor dem Umzug auf den Stick-Adapter)
  golden('stick-load.json', JSON.stringify(await stickSnapshot(page), null, 1) + '\n');

  // Ohne Collection darf der XML-Export nicht einfach Stick-Pfade schreiben
  await selectPlaylist(page, 'Stick Set');
  await analyze(page);
  await enableAndConfirmCues(page);
  await page.locator('#viewSw [data-view="export"]').click();
  await page.locator('#expv [data-x="xml"]').click();
  await expect(page.locator('#modal')).toContainText('Erst deine Collection-XML laden');
  await expect(page.locator('#xGo')).toBeDisabled();
  await page.keyboard.press('Escape');

  // Collection dazu: jeder Stick-Track wird seinem Eintrag in der Library zugeordnet
  await page.setInputFiles('#inXml', path.join(FX, 'collection.xml'));
  await page.waitForFunction(() => window.APP.lib && [...window.APP.tracks.values()].every((t) => t.libT));
  const out = await page.evaluate(() => [...window.APP.tracks.values()].map((t) => t.id + '→' + t.outId));
  expect(out).toEqual(['1→101', '2→103', '3→106']);
  golden('stick-linked.json', JSON.stringify(await stickSnapshot(page), null, 1) + '\n');

  await page.locator('#viewSw [data-view="export"]').click();
  await page.locator('#expv [data-x="xml"]').click();
  const dl = await grabDownload(page, () => page.locator('#xGo').click());
  const xml = dl.buf.toString('utf8');
  expect(xml).not.toContain('/Volumes/');
  expect(xml).toContain('Location="file://localhost/Users/dj/Music/JAILR%20Fixtures/Klick%20132%20eigene%20Cues.wav"');
  expect([...xml.matchAll(/<TRACK Key="(\d+)"/g)].map((m) => m[1])).toEqual(['103', '101', '106']);
  golden('export-stick-set.xml', xml);
  await expectNoErrors(page, errors);
});
