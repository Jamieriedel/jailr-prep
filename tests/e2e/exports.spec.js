// Weitere Exporte: Serato-ZIP, Problemliste (CSV), Set-Planer (rekordbox-Playlist + m3u8).
import { test, expect } from '@playwright/test';
import { prepared, expectNoErrors, grabDownload, golden, unzip, zipJson } from './helpers.js';

test('Serato: Crates als ZIP ohne Cues', async ({ page }) => {
  const errors = await prepared(page, 'Warm-up');
  await page.locator('#viewSw [data-view="export"]').click();
  await page.locator('#expv [data-x="serato"]').click();
  await expect(page.locator('#modal')).toContainText('Nach Serato exportieren');
  const dl = await grabDownload(page, () => page.locator('#sGo').click());
  expect(dl.name).toBe('WAVR_Serato_2026-12-06.zip');
  const files = [...unzip(dl.buf).keys()].sort();
  expect(files).toEqual(['LIESMICH.txt', '_Serato_/Subcrates/Fixtures%%Warm-up.crate', '_Serato_/database V2']);
  const crate = unzip(dl.buf).get('_Serato_/Subcrates/Fixtures%%Warm-up.crate');
  // Crate-Pfade stehen als UTF-16BE drin
  const u16be = (x) => Buffer.from(x, 'utf16le').swap16();
  expect(crate.includes(u16be('Klick 126 – Bässe & Höhen.wav'))).toBe(true);
  golden('serato-warm-up.zip.json', zipJson(dl.buf));
  await expectNoErrors(page, errors);
});

test('Problemliste als CSV', async ({ page }) => {
  const errors = await prepared(page, 'Alle');
  await page.locator('#viewSw [data-view="export"]').click();
  const dl = await grabDownload(page, () => page.locator('#expv [data-x="csv"]').click());
  expect(dl.name).toBe('Problemliste_Alle_2026-12-06.csv');
  const csv = dl.buf.toString('utf8');
  expect(csv.startsWith('﻿Titel;Artist;Status;Problem;Was tun')).toBe(true);
  expect(csv).toContain('Ohne Grid;JAILR Fixture;Fehler;Fehler: Kein Beatgrid');
  expect(csv).toContain('Datei fehlt;JAILR Fixture;Fehler');
  expect(csv).toContain('Klick 124 Grid daneben;JAILR Fixture;Prüfen;Quantize prüfen');
  golden('problemliste-alle.csv', csv);
  await expectNoErrors(page, errors);
});

test('Set-Planer: Set vorschlagen, als rekordbox-Playlist und m3u8 exportieren', async ({ page }) => {
  const errors = await prepared(page, 'Warm-up');
  await page.locator('#prepSw [data-view="plan"]').click();
  await expect(page.locator('#plan')).toBeVisible();
  await page.locator('#plan [data-p="build"]').first().click();
  await page.waitForFunction(() => document.querySelectorAll('#plan .pi[data-id]').length > 0);
  const order = await page.locator('#plan .pi[data-id]').evaluateAll((els) => els.map((e) => e.dataset.id));
  expect(order.length).toBeGreaterThanOrEqual(2);
  golden('setplan-warm-up-order.json', JSON.stringify(order) + '\n');

  await page.locator('#plan [data-menu="pEx"]').click();
  await page.locator('#pEx [data-p="xml"]').click();
  await expect(page.locator('#modal')).toContainText('Set als rekordbox-Playlist');
  const dl = await grabDownload(page, () => page.locator('#modal [data-act="doPlanXml"]').click());
  const xml = dl.buf.toString('utf8');
  const keys = [...xml.matchAll(/<TRACK Key="(\d+)"/g)].map((m) => m[1]);
  expect(keys).toEqual(order);
  golden('setplan-warm-up.xml', xml);

  const m3u = await grabDownload(page, () => page.locator('#modal [data-act="m3u"]').click());
  expect(m3u.name.endsWith('.m3u8')).toBe(true);
  golden('setplan-warm-up.m3u8', m3u.buf.toString('utf8'));
  await expectNoErrors(page, errors);
});

// Export-Modus (22.12.2026): kommt man aus dem Set-Planer, exportiert die Export-Seite das Set, sonst die Playlist.
test('Export-Seite: Set aus dem Planer, gleiche XML wie im Planer, umschalten auf Playlist', async ({ page }) => {
  const errors = await prepared(page, 'Warm-up');
  await page.locator('#prepSw [data-view="plan"]').click();
  await page.locator('#plan [data-p="build"]').first().click();
  await page.waitForFunction(() => document.querySelectorAll('#plan .pi[data-id]').length > 0);
  const order = await page.locator('#plan .pi[data-id]').evaluateAll((els) => els.map((e) => e.dataset.id));
  await page.locator('#viewSw [data-view="export"]').click();
  await expect(page.locator('#expv [data-scope="set"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#expv [data-x="setstick"]')).toBeVisible();
  await page.locator('#expv [data-x="xml"]').click();
  await expect(page.locator('#modal')).toContainText('Set als rekordbox-Playlist');
  const dl = await grabDownload(page, () => page.locator('#modal [data-act="doPlanXml"]').click());
  expect([...dl.buf.toString('utf8').matchAll(/<TRACK Key="(\d+)"/g)].map((m) => m[1])).toEqual(order);
  await page.keyboard.press('Escape');
  await page.locator('#expv [data-x="share"]').click();
  await expect(page.locator('#modal')).toContainText('aus deinem Set');
  await page.keyboard.press('Escape');
  await page.locator('#expv [data-scope="pl"]').click();
  await expect(page.locator('#expv [data-scope="pl"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#expv [data-x="stick"]')).toBeVisible();
  await page.locator('#expv [data-x="share"]').click();
  await expect(page.locator('#modal')).not.toContainText('aus deinem Set');
  await expectNoErrors(page, errors);
});
