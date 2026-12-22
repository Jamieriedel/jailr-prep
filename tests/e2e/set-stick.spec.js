// „Set auf den Stick“ (Stufe 3, Beta): das Set aus dem Set-Planer als neue Playlist in die export.pdb des Sticks
// und in die OneLibrary (exportLibrary.db, CDJ-3000X und neuere).
// Geprüft wird, was danach wirklich auf der „Platte“ liegt: alte Playlists und Tracks unverändert, neue Playlist in Set-Reihenfolge,
// Sicherung vorhanden und gleich dem Original, Zurückspielen stellt den alten Stand her, geänderte Datei nach der Vorschau → Abbruch.
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { FX, manifest, openApp, expectNoErrors, loadCollection, connectMusic, selectPlaylist } from './helpers.js';
import { sandbox, installFakeFs } from './fake-fs.js';
import { RB } from '../../src/core/formats/rekordbox-pdb.js';
import { decryptOneLibrary, readOneLibrary, compareLibraries } from '../../src/core/formats/onelibrary.js';

const PDB = 'JAILRSTICK/PIONEER/rekordbox/export.pdb', ONE = 'JAILRSTICK/PIONEER/rekordbox/exportLibrary.db';
const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const toast = (page, re) => expect(page.locator('#toasts .toast').filter({ hasText: re }).first()).toBeVisible({ timeout: 30_000 });

async function setup(page) {
  const m = manifest();
  const fake = await installFakeFs(page, sandbox({ JAILRSTICK: path.join(FX, m.stickActive.dir) }));
  const errors = await openApp(page, { pickers: true });
  await loadCollection(page);
  await connectMusic(page);
  await selectPlaylist(page, 'Alle');
  await page.locator('#prepSw [data-view="plan"]').click();
  await page.locator('#plan [data-p="build"]').first().click();
  await page.waitForFunction(() => document.querySelectorAll('#plan .pi[data-id]').length === 6); // 6 Tracks in der Collection, 3 davon auf dem Stick
  await page.locator('#pName').fill('Stick Set'); // gibt es auf dem Stick schon → „Stick Set (2)“
  await page.locator('#pName').dispatchEvent('change');
  return { fake, errors };
}

async function preview(page, fake) {
  await page.locator('#plan [data-menu="pEx"]').click();
  fake.pick('dir', 'JAILRSTICK');
  await page.locator('#plan [data-p="stick"]').click();
  await expect(page.locator('#modal h2')).toHaveText('Set auf den Stick');
}

test('Set auf den Stick: Vorschau, Sicherung, Rücklesen, alte Playlists bleiben, Sicherung zurückspielen', async ({ page }) => {
  const { fake, errors } = await setup(page);
  const before = fake.read(PDB), old = RB.parse(ab(before)), oneBefore = fake.read(ONE), oneOld = readOneLibrary(await decryptOneLibrary(ab(oneBefore)));
  const order = await page.evaluate(() => [...document.querySelectorAll('#plan .pi[data-id]')].map((e) => window.APP.tracks.get(e.dataset.id).title));

  await preview(page, fake);
  await expect(page.locator('#modal .sub')).toContainText('„Stick Set (2)“');
  expect((await page.locator('#modal .sum b').allTextContents()).map(Number)).toEqual([3, 3]);
  await expect(page.locator('#modal details summary')).toHaveText('3 Tracks fehlen in der Playlist');
  await expect(page.locator('#modal .body')).toContainText('Die Playlist kommt in beide');
  await expect(page.locator('#modal .note.warn')).toHaveCount(0);
  await page.locator('#modal [data-act="stkSetGo"]').click();
  await toast(page, /Playlist „Stick Set \(2\)“ mit 3 Tracks ist auf dem Stick \(export\.pdb und OneLibrary\)\. Sicherung/);

  const now = RB.parse(ab(fake.read(PDB)));
  expect(now.tracks).toEqual(old.tracks);
  for (const x of old.tree) expect(now.tree).toContainEqual(x);
  for (const e of old.entries) expect(now.entries).toContainEqual(e);
  const pl = now.tree.find((x) => x.name === 'Stick Set (2)');
  expect(pl).toMatchObject({ parent: 0, folder: false });
  const got = now.entries.filter((e) => e.pl === pl.id).sort((a, b) => a.idx - b.idx).map((e) => now.tracks.find((t) => t.id === e.track).title);
  expect(got).toEqual(order.filter((t) => old.tracks.some((x) => x.title === t)));
  // Es ändern sich nur der Kopf (Seite 0), bisher leere Seiten und bei alten Seiten höchstens der Zeiger auf die nächste Seite (0x0c)
  const nb = fake.read(PDB), ps = before.readUInt32LE(4), pg = (b, p) => b.subarray(p * ps, (p + 1) * ps);
  for (let p = 1; p < before.length / ps; p++) {
    const o = pg(before, p), n = pg(nb, p);
    if (o.every((x) => x === 0)) continue;
    const diff = [...o.keys()].filter((i) => o[i] !== n[i]);
    expect(diff.every((i) => i >= 0x0c && i < 0x10), `Seite ${p}: ${diff.slice(0, 5)}`).toBe(true);
  }

  // OneLibrary: alte Daten unverändert, neue Playlist gleich wie in der export.pdb
  const oneNow = readOneLibrary(await decryptOneLibrary(ab(fake.read(ONE))));
  expect(oneNow.tracks).toEqual(oneOld.tracks);
  for (const x of oneOld.tree) expect(oneNow.tree).toContainEqual(x);
  const cmp = compareLibraries(now, oneNow);
  expect(cmp.diffs).toEqual([]);

  const stamps = fs.readdirSync(fake.file('JAILRSTICK/WAVR/Stick-Sicherung'));
  expect(stamps.length).toBe(1);
  expect(fake.read(`JAILRSTICK/WAVR/Stick-Sicherung/${stamps[0]}/PIONEER/rekordbox/export.pdb`).equals(before)).toBe(true);
  expect(fake.read(`JAILRSTICK/WAVR/Stick-Sicherung/${stamps[0]}/PIONEER/rekordbox/exportLibrary.db`).equals(oneBefore)).toBe(true);

  // Zurückspielen über den bekannten Weg (Exportieren → Cues auf den Stick → Sicherung zurückspielen)
  await page.locator('#prepSw [data-view="prep"]').click();
  await page.locator('#viewSw [data-view="export"]').click();
  await page.locator('#expv [data-x="stick"]').click();
  fake.pick('dir', 'JAILRSTICK');
  await page.locator('#modal [data-act="stkRestore"]').click();
  await expect(page.locator('#modal')).toContainText('2 Dateien. Damit sind die Playlists wieder wie vorher.');
  await page.locator('#modal [data-act="stkRestoreGo"]').click();
  await toast(page, /2 Dateien zurückgespielt/);
  expect(fake.read(PDB).equals(before)).toBe(true);
  expect(fake.read(ONE).equals(oneBefore)).toBe(true);
  await expectNoErrors(page, errors);
});

test('Set auf den Stick: export.pdb ändert sich nach der Vorschau → nichts wird geschrieben', async ({ page }) => {
  const { fake, errors } = await setup(page);
  await preview(page, fake);
  const changed = Buffer.from(fake.read(PDB)); changed[0x14] ^= 1; // z. B. rekordbox hat inzwischen exportiert
  fs.writeFileSync(fake.file(PDB), changed);
  await page.locator('#modal [data-act="stkSetGo"]').click();
  await toast(page, /hat sich seit der Vorschau geändert/);
  expect(fake.read(PDB).equals(changed)).toBe(true);
  expect(fs.existsSync(fake.file('JAILRSTICK/WAVR/Stick-Sicherung'))).toBe(false);
  await expectNoErrors(page, errors);
});
