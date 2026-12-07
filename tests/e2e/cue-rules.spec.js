// Cues über Anker und Abstände: Rezept wählen, Abstand ändern, Handkorrektur macht den Cue fest, Undo, Neuladen.
import { test, expect } from '@playwright/test';
import { prepared, loadCollection, expectNoErrors, grabDownload } from './helpers.js';

test('Rezept und Regeln im Anpassen-Bereich', async ({ page }) => {
  const errors = await prepared(page, 'Warm-up');
  const id = await page.evaluate(() => [...window.APP.tracks.values()].find((t) => t.analysis).id);
  const manual = () => page.evaluate((i) => JSON.parse(JSON.stringify(window.APP.tracks.get(i).manual || {})), id);
  await page.locator(`#main tr.r[data-id="${id}"]`).click();
  await page.locator('#dActs [data-act="adj"], [data-act="adj"]').first().click();
  const adj = page.locator('#dAdj');
  await expect(adj.locator('[data-rcp="auto"]')).toHaveClass(/on/);

  // H wählen, Rezept „Standard“: H am Outro-Start, G 64 Beats davor
  await page.locator('[data-jump="G"]').click();
  await adj.locator('[data-rcp="standard"]').click();
  await expect(adj.locator('[data-rcp="standard"]')).toHaveClass(/on/);
  await expect(adj.locator('.rst.rule')).toContainText('Outro-Start');
  expect((await manual()).rule.F).toEqual({ a: 'G', o: -64 });

  // G wählen und auf 32 Beats vor H stellen
  await page.locator('[data-jump="F"]').click();
  await adj.locator('[data-ro="-32"]').click();
  expect((await manual()).rule.F).toEqual({ a: 'G', o: -32 });
  await expect(adj.locator('.rst.rule')).toContainText('−32 Beats (8 Takte)');
  await expect(adj.locator('[data-rcp="standard"]')).not.toHaveClass(/on/);

  // von Hand verschieben: G wird fest, „An Regel hängen“ holt es zurück
  await adj.locator('[data-mv="1"]').click();
  await expect(adj.locator('.rst.fix')).toBeVisible();
  expect((await manual()).F).toBeGreaterThan(0);
  await adj.locator('[data-rx="attach"]').click();
  await expect(adj.locator('.rst.rule')).toBeVisible();
  expect((await manual()).F).toBeUndefined();

  // Anker verschieben: H folgt dem Outro-Start
  await page.locator('[data-jump="G"]').click();
  const h0 = await adj.locator('.adjrow .nm .kn').first().textContent();
  await adj.locator('[data-am="-8"]').click();
  await expect(adj.locator('.adjrow .nm .kn').first()).not.toHaveText(h0);
  expect((await manual()).anc.outro).toBeGreaterThan(0);

  // Undo nimmt den letzten Schritt zurück
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await manual()).anc).toBeUndefined();

  // bleibt nach dem Neuladen erhalten
  const before = await manual();
  await expect.poll(() => page.evaluate((k) => new Promise((res) => {
    const r = indexedDB.open('jailr-prep');
    r.onsuccess = () => { const all = r.result.transaction('manual').objectStore('manual').getAll(); all.onsuccess = () => { res(all.result.some((m) => m && m.rule && m.rule.F && m.rule.F.o === -32 && !m.anc)); r.result.close(); }; };
  }))).toBe(true);
  await page.reload();
  await expect(page.locator('#btnSrc')).toBeVisible();
  await loadCollection(page);
  await expect.poll(() => manual()).toEqual(before);

  await expectNoErrors(page, errors);
});

test('Highlight-Loops auf C und E landen als Hot-Cue-Loop im XML', async ({ page }) => {
  const errors = await prepared(page, 'Warm-up');
  const id = await page.evaluate(() => [...window.APP.tracks.values()].find((t) => t.analysis && t.title.startsWith('Klick 126')).id);
  await page.locator(`#main tr.r[data-id="${id}"]`).click();
  await page.locator('[data-act="adj"]').first().click();
  const adj = page.locator('#dAdj');
  // C ist frei: Pad zeigt nichts, Anpassen bietet „An Erster Drop hängen“
  await page.locator('[data-jump="H1"]').click();
  await expect(adj).toContainText('nicht gesetzt');
  await adj.locator('[data-rx="new"]').click();
  await adj.locator('[data-hb="8"]').click();
  // E über das Rezept
  await page.locator('[data-jump="H2"]').click();
  await adj.locator('[data-rcp="kurz"]').click();
  const m = await page.evaluate((i) => window.APP.tracks.get(i).manual, id);
  expect(m.rule.H1).toEqual({ a: 'drop1', o: 0 });
  expect(m.H1B).toBe(8);           // die Loop-Länge ist eine eigene Einstellung, das Rezept lässt sie stehen

  await page.locator('#btnExport').click();
  await page.locator('#exportMenu [data-act="xml"]').click();
  const dl = await grabDownload(page, () => page.locator('#xGo').click());
  const xml = dl.buf.toString('utf8');
  const track = xml.split('<TRACK ').find((x) => x.includes('Klick 126'));
  expect(track).toMatch(/<POSITION_MARK Name="Highlight 1 8 Beats" Type="4" Start="[\d.]+" End="[\d.]+" Num="2"/);
  expect(track).toMatch(/<POSITION_MARK Name="Highlight 2 16 Beats" Type="4" Start="[\d.]+" End="[\d.]+" Num="4"/);
  await expectNoErrors(page, errors);
});

test('Standard-Rezept aus den Einstellungen, eigenes Rezept speichern und löschen', async ({ page }) => {
  const errors = await prepared(page, 'Warm-up');
  const S = () => page.evaluate(() => JSON.parse(localStorage.getItem('jailr-prep-settings') || '{}'));
  await page.locator('#btnSettings').click();
  await page.locator('#sRcp').selectOption('kurz');
  await page.keyboard.press('Escape');
  expect((await S()).recipe).toBe('kurz');

  const id = await page.evaluate(() => [...window.APP.tracks.values()].find((t) => t.analysis).id);
  const manual = () => page.evaluate((i) => JSON.parse(JSON.stringify(window.APP.tracks.get(i).manual || {})), id);
  await page.locator(`#main tr.r[data-id="${id}"]`).click();
  await page.locator('[data-act="adj"]').first().click();
  const adj = page.locator('#dAdj');
  await page.locator('[data-jump="F"]').click();
  await expect(adj.locator('.rrow .nm .rst', { hasText: 'Standard' })).toBeVisible();
  await expect(adj.locator('[data-rcp="kurz"]')).toHaveClass(/on/);
  expect((await manual()).rule).toBeUndefined();

  // eine Regel ändern: der Track übernimmt das ganze Standard-Rezept und weicht in G ab
  await adj.locator('[data-ro="-96"], [data-ro="-64"]').first().click();
  const r = (await manual()).rule;
  expect(Object.keys(r).sort()).toEqual(['A', 'B', 'D', 'F', 'G', 'H1', 'H2', 'X']);
  expect(r.F).toEqual({ a: 'G', o: -64 });

  // als eigenes Rezept merken, erscheint dann als Knopf
  await adj.locator('[data-rsave="ask"]').click();
  await adj.locator('#rcpName').fill('Mein Techno');
  await adj.locator('[data-rsave="1"]').click();
  await expect(adj.locator('[data-rcp^="u"]')).toHaveText('Mein Techno');
  await expect(adj.locator('[data-rcp^="u"]')).toHaveClass(/on/);
  expect((await S()).recipes.map((x) => x.name)).toEqual(['Mein Techno']);

  // wieder löschen
  await page.locator('#btnSettings').click();
  await page.locator('#modal [data-rdel]').click();
  await expect.poll(async () => (await S()).recipes).toEqual([]);
  await expectNoErrors(page, errors);
});
