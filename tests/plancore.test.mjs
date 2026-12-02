// C9-Fundament: jeder Schritt rückgängig/wiederholbar, Varianten nebeneinander mit Vergleich, Versionsverlauf, alles bleibt nach Neuladen.
import { assert, eq } from './run.mjs';
import { open, loadXml, genXml } from './helpers.mjs';
const S = page => page.evaluate(() => ({ ids: PLAN.ids.join(), min: PLAN.min, tol: PLAN.tol, vars: PLAN.vars.map(v => v.name), vi: PLAN.vi }));
export default [
  { name: 'Undo/Redo für Einstellungen und Reihenfolge, Varianten, Vergleich, Verlauf, Persistenz', fn: async ({ page, url }) => {
    const xml = genXml('plan.xml', ['--n', '60']);
    await open(page, url); await loadXml(page, xml);
    await page.evaluate(() => { setView('plan'); PLAN.pls = new Set([-1]); });
    await page.click('[data-p=build]'); const a0 = await S(page); assert(a0.ids.split(',').length > 5, 'Set gebaut');
    await page.fill('#pMin', '90'); await page.dispatchEvent('#pMin', 'change'); eq((await S(page)).min, 90, 'Dauer geändert');
    await page.click('[data-p=undo]'); eq((await S(page)).min, a0.min, 'Undo Dauer');
    await page.click('.pvars [data-p=redo]'); eq((await S(page)).min, 90, 'Redo Dauer');
    await page.click(`[data-rm="${a0.ids.split(',')[1]}"]`); assert((await S(page)).ids !== a0.ids, 'entfernt');
    await page.click('[data-p=undo]'); eq((await S(page)).ids, a0.ids, 'Undo Entfernen');
    await page.click('[data-p=varcopy]'); eq((await S(page)).vars, ['A', 'B'], 'Variante B'); eq((await S(page)).vi, 1, 'B aktiv');
    await page.evaluate(() => { PLAN.seed = 7; buildSet(); }); const b = await S(page); assert(b.ids !== a0.ids, 'B anders');
    await page.click('[data-p=varcmp]'); assert(/Variante A[\s\S]*Variante B/.test(await page.textContent('#modal')), 'Vergleich');
    await page.click('[data-vgo="0"]'); eq((await S(page)).ids, a0.ids, 'zurück zu A');
    await page.waitForTimeout(500); await page.reload(); await page.waitForFunction(() => typeof state === 'object'); await loadXml(page, xml);
    await page.waitForFunction(() => PLAN.vars.length === 2);
    eq(await S(page), { ...a0, min: 90, vars: ['A', 'B'], vi: 0 }, 'nach Neuladen alles da');
    await page.evaluate(() => setView('plan')); await page.click('[data-p=hist]');
    const n = await page.$$eval('[data-vh]', b => b.length); assert(n >= 3, 'Verlauf: ' + n);
    await page.click(`[data-vh="0"]`); assert((await S(page)).ids !== a0.ids || (await S(page)).min !== 90, 'alter Stand wiederhergestellt');
    await page.click('[data-p=undo]'); eq((await S(page)).min, 90, 'Wiederherstellen ist rückgängig machbar');
  } },
];
