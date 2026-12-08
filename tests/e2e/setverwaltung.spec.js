// Set-Verwaltung: Übergänge bewerten und notieren (gilt in jedem Set), Versionen beim Speichern unter gleichem Namen.
import { test, expect } from '@playwright/test';
import { prepared, expectNoErrors } from './helpers.js';

const save = async (page) => {
  await page.locator('#plan [data-menu="pMenu"]').click();
  await page.locator('#plan [data-p="save"]').click();
  await expect(page.locator('#toasts .toast').last()).toContainText('gespeichert');
};

test('Set-Planer: Übergang bewerten, Notiz, Versionen', async ({ page }) => {
  const errors = await prepared(page, 'Warm-up');
  await page.locator('#viewSw [data-view="plan"]').click();
  await page.locator('#plan [data-p="build"]').first().click();
  await page.waitForFunction(() => document.querySelectorAll('#plan .ptr').length > 0);
  const tr = page.locator('#plan .ptr').first();
  const score = +(await tr.locator('.psc').textContent());

  // Daumen hoch: Score steigt, Begründung nennt es
  await tr.locator('[data-v="1"]').click();
  await expect(page.locator('#plan .ptr').first().locator('[data-v="1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#plan .ptr').first()).toContainText('von dir gemocht');
  expect(+(await page.locator('#plan .ptr').first().locator('.psc').textContent())).toBeGreaterThan(score);

  // Daumen runter: Warnung
  await page.locator('#plan .ptr').first().locator('[data-v="-1"]').click();
  await expect(page.locator('#plan .ptr').first()).toContainText('Von dir abgelehnt');

  // Notiz
  page.once('dialog', (d) => d.accept('Echo-Out auf der 1'));
  await page.locator('#plan .ptr').first().locator('[data-trn]').click();
  await expect(page.locator('#plan .ptr').first().locator('[data-trn]')).toHaveText('Echo-Out auf der 1');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('jailr-prep-settings')).pairs);
  expect(Object.values(stored)).toEqual([{ r: -1, n: 'Echo-Out auf der 1' }]);

  // Versionen: speichern, umbauen, unter gleichem Namen speichern
  await page.locator('#pName').fill('Probe');
  await page.locator('#pName').dispatchEvent('change');
  await save(page);
  const first = await page.locator('#plan .pi[data-id]').evaluateAll((els) => els.map((e) => e.dataset.id));
  await page.locator('#plan .pi[data-id]').last().locator('[data-rm]').click();
  await save(page);
  await page.locator('#plan .pmore summary').click();
  const sel = page.locator('#plan select[data-ver="Probe"]');
  await expect(sel.locator('option')).toHaveCount(2);
  await sel.selectOption('0');
  await expect(page.locator('#toasts .toast').last()).toContainText('Ältere Version');
  expect(await page.locator('#plan .pi[data-id]').evaluateAll((els) => els.map((e) => e.dataset.id))).toEqual(first);

  await expectNoErrors(page, errors);
});
