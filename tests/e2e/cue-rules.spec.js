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
  await adj.locator('.adjmore summary').click(); // Regeln, Kopplung und Rezepte sind eingeklappt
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
  await adj.locator('.adjmore summary').click(); // Regeln, Kopplung und Rezepte sind eingeklappt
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

  await page.locator('#viewSw [data-view="export"]').click();
  await page.locator('#expv [data-x="xml"]').click();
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
  await adj.locator('.adjmore summary').click(); // Regeln, Kopplung und Rezepte sind eingeklappt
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

test('Cue-Paare koppeln: A liegt 8 Takte vor B, B verschieben zieht A mit, für markierte Tracks', async ({ page }) => {
  const errors = await prepared(page, 'Warm-up');
  const ids = await page.evaluate(() => [...window.APP.tracks.values()].filter((t) => t.analysis).map((t) => t.id));
  const id = ids[0];
  const manual = (i = id) => page.evaluate((x) => JSON.parse(JSON.stringify(window.APP.tracks.get(x).manual || {})), i);
  await page.locator(`#main tr.r[data-id="${id}"]`).click();
  await page.locator('#dActs [data-act="adj"], [data-act="adj"]').first().click();
  const adj = page.locator('#dAdj');
  await adj.locator('.adjmore summary').click(); // Regeln, Kopplung und Rezepte sind eingeklappt
  await page.locator('[data-jump="B"]').click();
  await adj.locator('[data-cp="8"]').click();
  expect((await manual()).rule.A).toEqual({ a: 'B', o: -32 });
  await expect(adj.locator('.cphint')).toContainText('Setz B, A wandert mit');
  // B einen Takt vor: A geht mit
  const kn = () => adj.locator('.adjrow .nm .kn').first().textContent();
  const b0 = await kn();
  await adj.locator('[data-mv="1"]').click();
  await expect(adj.locator('.adjrow .nm .kn').first()).not.toHaveText(b0);
  await page.locator('[data-jump="A"]').click();
  await expect(adj.locator('[data-cp="8"]')).toHaveClass(/on/);
  const m = await manual();
  expect(m.B).toBeGreaterThan(0);
  expect(m.A).toBeUndefined();
  // Aus: Kopplung weg
  await adj.locator('[data-cp="0"]').click();
  expect((await manual()).rule?.A).toBeUndefined();
  // G/H-Paar für zwei markierte Tracks auf einmal
  await page.locator(`#main tr.r[data-id="${ids[1]}"]`).click({ modifiers: ['ControlOrMeta'] });
  await expect.poll(() => page.evaluate(() => window.APP.sel.size)).toBe(2);
  if (await adj.isHidden()) await page.locator('#dActs [data-act="adj"], [data-act="adj"]').first().click();
  await page.locator('[data-jump="G"]').click();
  await adj.locator('#cpMany').check();
  await adj.locator('[data-cp="16"]').click();
  for (const i of ids.slice(0, 2)) expect((await manual(i)).rule?.F).toEqual({ a: 'G', o: -64 });
  await expectNoErrors(page, errors);
});

test('Mein Cue-Stil in den Einstellungen: wird Standard-Rezept, ohne D/F, zurück auf Automatik', async ({ page }) => {
  const errors = await prepared(page, 'Warm-up');
  const S = () => page.evaluate(() => JSON.parse(localStorage.getItem('jailr-prep-settings') || '{}'));
  await page.locator('#btnSettings').click();
  await page.locator('#yA').selectOption('16');
  await page.locator('#yG').selectOption('32');
  await page.locator('label.switch:has(#yTr)').click();
  await expect(page.locator('#yTr')).not.toBeChecked();
  await expect(page.locator('#modal h3', { hasText: 'Mein Cue-Stil' })).toContainText('aktiv');
  let s = await S();
  expect(s.recipe).toBe('ustil');
  expect(s.recipes.find((x) => x.id === 'ustil').rule).toEqual({ A: { a: 'B', o: -64 }, F: { a: 'G', o: -128 } });
  expect(s.skip).toEqual(['D', 'X']);
  await page.keyboard.press('Escape');

  // im Track: A hängt an B, D ist nicht gesetzt
  const id = await page.evaluate(() => [...window.APP.tracks.values()].find((t) => t.analysis).id);
  await page.locator(`#main tr.r[data-id="${id}"]`).click();
  await expect(page.locator(`#main tr.r[data-id="${id}"] .cb.D`)).toHaveClass(/none/);
  await page.locator('[data-act="adj"]').first().click();
  await page.locator('[data-jump="A"]').click();
  await expect(page.locator('#dAdj [data-cp="16"]')).toHaveClass(/on/);

  // alles zurück auf Automatik: kein eigenes Rezept mehr
  await page.locator('#btnSettings').click();
  await page.locator('#yA').selectOption('auto');
  await page.locator('#yG').selectOption('auto');
  await page.locator('label.switch:has(#yTr)').click();
  await expect(page.locator('#yTr')).toBeChecked();
  s = await S();
  expect(s.recipe).toBe('auto');
  expect(s.recipes).toEqual([]);
  expect(s.skip).toEqual([]);
  await expectNoErrors(page, errors);
});
