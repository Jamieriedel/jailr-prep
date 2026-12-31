// Cues setzen als Hauptfunktion: Pads auf die Welle ziehen, ab einem Cue 16/32 Takte weiter, entfernen, Doppelklick, Export.
import { test, expect } from '@playwright/test';
import { prepared, expectNoErrors, grabDownload } from './helpers.js';

const manualOf = (page, id) => page.evaluate((i) => JSON.parse(JSON.stringify(window.APP.tracks.get(i).manual || {})), id);
/** Pad auf eine Stelle der Welle ziehen (f = Anteil der Breite). */
async function dragPad(page, k, sel, f, { drop = true } = {}) {
  const p = await page.locator(`[data-jump="${k}"]`).boundingBox(), w = await page.locator(sel).boundingBox();
  await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2);
  await page.mouse.down();
  await page.mouse.move(p.x + p.width / 2 + 12, p.y + p.height / 2 + 12);
  await page.mouse.move(w.x + w.width * f, w.y + w.height / 2, { steps: 4 });
  if (drop) await page.mouse.up();
}
async function open(page) {
  const errors = await prepared(page, 'Warm-up');
  const id = await page.evaluate(() => [...window.APP.tracks.values()].find((t) => t.analysis && t.title.startsWith('Klick 126')).id);
  await page.locator(`#main tr.r[data-id="${id}"]`).click();
  return { errors, id };
}

test('Freies Pad C auf die Welle ziehen, dann mit +8 Takten D und E setzen, Rückgängig', async ({ page }) => {
  const { errors, id } = await open(page);
  const nb = await page.evaluate((i) => window.APP.tracks.get(i).analysis.rms.length, id);
  await dragPad(page, 'H1', '#tl', 0.25, { drop: false });
  await expect(page.locator('.padghost')).toHaveText('C');
  await expect(page.locator('#tlTip')).toContainText('C · Takt');
  await page.mouse.up();
  await expect(page.locator('.padghost')).toHaveCount(0);
  let m = await manualOf(page, id);
  expect(m.H1).toBeGreaterThan(0);
  expect(Math.abs(m.H1 / nb - 0.25)).toBeLessThan(0.08);
  expect(Number.isInteger(m.H1)).toBe(true);
  const c = m.H1;
  // C ist gewählt, das Ziel ist D
  const adj = page.locator('#dAdj');
  await expect(adj.locator('.adjrow .nm').first()).toContainText('C –');
  await expect(adj.locator('.nxrow').first()).toContainText('Ab C weiter');
  await expect(adj.locator('[data-nt].on')).toHaveText('D');
  await adj.locator('[data-nx="8"]').click();
  expect((await manualOf(page, id)).D).toBe(c + 8);
  // jetzt geht es ab D weiter: E, per Taste N mit demselben Abstand
  await expect(adj.locator('.nxrow').first()).toContainText('Ab D weiter');
  await page.keyboard.press('n');
  expect((await manualOf(page, id)).H2).toBe(c + 16);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await manualOf(page, id)).H2).toBeUndefined();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await manualOf(page, id)).H1).toBeUndefined();
  await expectNoErrors(page, errors);
});

test('Pad neben der Welle loslassen ändert nichts, ein Tippen wählt nur aus, Ziel frei wählbar', async ({ page }) => {
  const { errors, id } = await open(page);
  const cues = async () => { const { ok, cue, ...m } = await manualOf(page, id); return m; };
  const p = await page.locator('[data-jump="B"]').boundingBox();
  await page.mouse.move(p.x + 20, p.y + 20); await page.mouse.down(); await page.mouse.move(p.x + 20, p.y - 120, { steps: 3 }); await page.mouse.up();
  expect(await cues()).toEqual({});
  await page.locator('[data-jump="H2"]').click();
  await expect(page.locator('[data-jump="H2"]')).toHaveClass(/sel/);
  await expect(page.locator('#dAdj')).toContainText('nicht gesetzt');
  await expect(page.locator('#dAdj .nxto')).toContainText('setzt E');
  expect(await cues()).toEqual({});
  // A gewählt, Ziel C statt B
  await page.locator('[data-jump="A"]').click();
  await page.locator('#dAdj [data-nt="H1"]').click();
  await page.locator('#dAdj [data-nx="16"]').click();
  const m = await manualOf(page, id), a = m.H1 - 16;
  expect(m.B).toBeUndefined();
  expect(a).toBeGreaterThanOrEqual(0);
  await expectNoErrors(page, errors);
});

test('Entfernen, Doppelklick, Zoom und Export: C als Hot Cue ohne Loop, B fehlt', async ({ page }) => {
  const { errors, id } = await open(page);
  const adj = page.locator('#dAdj');
  // B entfernen (Knopf), H lässt sich nicht entfernen
  await page.locator('[data-jump="B"]').click();
  await adj.locator('[data-hx]').click();
  expect((await manualOf(page, id)).off).toEqual(['B']);
  await expect(page.locator('[data-jump="B"]')).toHaveClass(/off/);
  await page.locator('[data-jump="G"]').click();
  await expect(adj.locator('[data-hx]')).toHaveCount(0);
  await page.keyboard.press('Delete');
  await expect(page.locator('#toasts .toast').last()).toContainText('H braucht jeder Track');
  // C per Doppelklick, ohne Loop
  await page.locator('[data-jump="H1"]').click();
  const w = await page.locator('#tl').boundingBox();
  await page.mouse.dblclick(w.x + w.width * 0.3, w.y + w.height * 0.6);
  await expect.poll(async () => (await manualOf(page, id)).H1).toBeGreaterThan(0);
  await adj.locator('[data-hb="0"]').click();
  expect((await manualOf(page, id)).H1B).toBe(0);
  // E in den Zoom ziehen: rastet auf Beats
  await dragPad(page, 'H2', '#tlz', 0.8);
  const e = (await manualOf(page, id)).H2;
  expect(e).toBeGreaterThan(0);
  expect(Number.isInteger(e * 4)).toBe(true);

  await page.locator('#viewSw [data-view="export"]').click();
  await page.locator('#expv [data-x="xml"]').click();
  const dl = await grabDownload(page, () => page.locator('#xGo').click());
  const track = dl.buf.toString('utf8').split('<TRACK ').find((x) => x.includes('Klick 126'));
  expect(track).toMatch(/<POSITION_MARK Name="Highlight 1" Type="0" Start="[\d.]+" Num="2"/);
  expect(track).toMatch(/<POSITION_MARK Name="Highlight 2 16 Beats" Type="4" Start="[\d.]+" End="[\d.]+" Num="4"/);
  expect(track).not.toContain('Name="Bass Swap"');
  await expectNoErrors(page, errors);
});

test('Abspielposition: Shift+B setzt B, Marker ziehen hält D vor F', async ({ page }) => {
  const { errors, id } = await open(page);
  await page.locator('[data-jump="A"]').click();          // spielt ab A
  await expect(page.locator('#plState')).toHaveText('läuft');
  await page.keyboard.press('Shift+B');
  await expect.poll(async () => (await manualOf(page, id)).B).toBeGreaterThanOrEqual(0);
  await page.keyboard.press('Control+z');
  // F ganz nach vorn: D rückt davor
  await dragPad(page, 'X', '#tl', 0.2);
  const m = await manualOf(page, id);
  expect(m.X).toBeGreaterThan(0);
  const d = await page.locator('[data-jump="D"] .t').textContent(), f = await page.locator('[data-jump="X"] .t').textContent();
  const s = (x) => x.split(':').reduce((a, b) => a * 60 + +b, 0);
  expect(s(d)).toBeLessThan(s(f));
  await expectNoErrors(page, errors);
});

test('Erst das Set, dann die Cues: Liste in Set-Reihenfolge, davor und danach, Übergang anhören', async ({ page }, info) => {
  const errors = await prepared(page, 'Warm-up');
  await page.locator('#btnSet').click();
  await expect(page.locator('#plan .pi[data-id]')).toHaveCount(4);
  const order = await page.locator('#plan .pi').evaluateAll((e) => e.map((x) => x.dataset.id));
  const title = (id) => page.evaluate((i) => window.APP.tracks.get(i).title, id);
  // Cues setzen für den zweiten Track des Sets
  await page.locator('#plan .pi').nth(1).hover();
  await page.locator('#plan .pi').nth(1).locator('[data-cues]').click();
  expect(await page.evaluate(() => [window.APP.cur, window.APP.focus, window.APP.view.join()])).toEqual([-2, order[1], order.join()]);
  const ctx = page.locator('#dSet');
  await expect(page.locator('#btnSet')).toBeHidden(); // würde das Set neu sortieren
  await expect(ctx.locator('.scnow')).toContainText('2');
  await expect(ctx.locator('[data-go]').first()).toContainText(await title(order[0]));
  await expect(ctx.locator('[data-go]').last()).toContainText(await title(order[2]));
  await page.screenshot({ path: info.outputPath('set.png') });
  // Cue setzen geht hier wie sonst, der Streifen bleibt
  await dragPad(page, 'H1', '#tl', 0.25);
  expect((await manualOf(page, order[1])).H1).toBeGreaterThan(0);
  // Übergang anhören und stoppen
  await ctx.locator('[data-hear="2"]').click();
  await expect(ctx.locator('[data-hear="2"]')).toHaveClass(/on/);
  await ctx.locator('[data-hear="2"]').click();
  await expect(ctx.locator('[data-hear="2"]')).not.toHaveClass(/on/);
  // weiter zum nächsten Track, am Ende steht das auch da
  await ctx.locator('[data-go]').last().click();
  expect(await page.evaluate(() => window.APP.focus)).toBe(order[2]);
  await page.keyboard.press('ArrowDown');
  await expect(ctx).toContainText('Das Set endet hier');
  // Export schlägt das Set vor, in der normalen Playlist gibt es keinen Streifen
  await page.locator('#viewSw [data-view="export"]').click();
  await expect(page.locator('#expv [data-scope="set"]')).toHaveClass(/on/);
  await page.locator('#prepSw [data-view="prep"]').click();
  await page.locator('#side .pl', { hasText: 'Warm-up' }).last().click();
  await page.locator(`#main tr.r[data-id="${order[1]}"]`).click();
  await expect(ctx).toBeHidden();
  await expectNoErrors(page, errors);
});

test('Set-Liste folgt dem Planer: umsortiert, dann geleert; am Handy passt der Streifen', async ({ page }, info) => {
  const errors = await prepared(page, 'Warm-up');
  await page.locator('#btnSet').click();
  await page.locator('[data-p="cues"]').click();
  const view = () => page.evaluate(() => window.APP.view.join());
  const before = await view();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#dSet')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('handy.png') });
  await page.setViewportSize({ width: 1440, height: 900 });
  // im Planer die Rangfolge ändern und neu sortieren
  await page.locator('#prepSw [data-view="plan"]').click();
  const rows = page.locator('#plan .pi');
  await page.locator('.plv .mv[data-lu="1"]').click();
  await page.locator('[data-p="build"]').click();
  const now = await rows.evaluateAll((e) => e.map((x) => x.dataset.id).join());
  expect(now.split(',').sort()).toEqual(before.split(',').sort());
  await page.locator('#prepSw [data-view="prep"]').click();
  expect(await view()).toBe(now);
  // Set leeren: die Liste verschwindet, statt leer stehen zu bleiben
  await page.locator('#prepSw [data-view="plan"]').click();
  await page.locator('[data-menu="pMenu"]').click();
  await page.locator('[data-p="clear"]').click();
  await page.locator('#prepSw [data-view="prep"]').click();
  await expect(page.locator('#side [data-pl="-2"]')).toHaveCount(0);
  expect(await page.evaluate(() => [window.APP.cur, window.APP.view.length])).toEqual([-1, 6]);
  await expectNoErrors(page, errors);
});

test('Klick auf die Cue-Felder in der Liste öffnet „Cues setzen“ und ändert nichts', async ({ page }) => {
  const errors = await prepared(page, 'Warm-up');
  const id = await page.evaluate(() => [...window.APP.tracks.values()].find((t) => t.analysis && t.title.startsWith('Klick 126')).id);
  const before = await manualOf(page, id), row = page.locator(`#main tr.r[data-id="${id}"]`);
  await page.keyboard.press('Escape');
  await expect(page.locator('#detail')).toBeHidden();
  // gesetzter Cue: Editor offen, G gewählt, Cues bleiben an, nichts spielt
  await row.locator('[data-ck="F"]').click();
  await expect(page.locator('body')).toHaveClass(/cueing/);
  await expect(row).toHaveClass(/focus/);
  await expect(page.locator('#dAdj .adjrow .nm').first()).toContainText('G –');
  await expect(page.locator('body')).not.toHaveClass(/playing/);
  // freies Feld: C ist gewählt und wartet auf seine Stelle
  await row.locator('[data-ck="H1"]').click();
  await expect(page.locator('#dAdj')).toContainText('C');
  expect(await page.evaluate(() => window.APP.focus)).toBe(id);
  expect(await manualOf(page, id)).toEqual(before);
  // Ausschalten geht weiter über den Schalter im Detail, wieder an über „+ Cues“ in der Zeile
  await page.locator('#detail [data-act="cues"]').click();
  expect((await manualOf(page, id)).cue).toBe(false);
  await row.locator('[data-cue]').click();
  expect((await manualOf(page, id)).cue).toBe(true);
  // mit ⌘/Strg bleibt es eine Mehrfachauswahl
  await page.locator('#main tr.r').first().locator('.ti').click();
  const n = await page.evaluate(() => window.APP.sel.size);
  await page.locator('#main tr.r').last().locator('[data-ck="A"]').click({ modifiers: ['ControlOrMeta'] });
  expect(await page.evaluate(() => window.APP.sel.size)).toBe(n + 1);
  await expectNoErrors(page, errors);
});
