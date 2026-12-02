// P8: „Nächster Schritt“-Leiste führt durch Musik → Analysieren → Cues prüfen → Speichern, Bereichs-Tutorials, Touch-Ziele.
import { assert, eq } from './run.mjs';
import { open } from './helpers.mjs';
import { loadGolden } from './cues.test.mjs';
export default [
  { name: 'Nächster Schritt: genau ein Hauptknopf, passt sich dem Stand an', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    const st = () => page.evaluate(() => [document.querySelector('#flow li.now')?.textContent, document.querySelectorAll('#flow .primary').length, document.querySelector('#flow .primary')?.dataset.flow]);
    let [now, n, act] = await st(); assert(/Cues prüfen/.test(now), now); eq([n, act], [1, 'cuesOn'], 'ein Hauptknopf');
    await page.click('#flow [data-flow=cuesOn]');
    [now, n, act] = await st(); eq([n, act], [1, 'xml'], 'dann speichern (ggf. mit Hinweis-Prüfung)');
    await page.click('#flow [data-flow=xml]'); assert(await page.isVisible('#modal'), 'Export-Dialog offen');
    await page.waitForFunction(() => document.querySelector('#modal').getAttribute('aria-labelledby') === 'modalTitle', null, { timeout: 3000 });
  } },
  { name: 'Tutorials pro Bereich jederzeit startbar', fn: async ({ page, url }) => {
    await open(page, url);
    for (const k of ['tracks', 'plan', 'master', 'export']) {
      await page.evaluate(k => openModal('tut', { k, i: 0 }), k);
      let steps = 0; while (await page.$('#modal [data-tutstep$=":' + (steps + 1) + '"]')) { await page.click('#modal [data-tutstep$=":' + (steps + 1) + '"]'); steps++; }
      assert(steps >= 2 && await page.isVisible('#modal [data-close]'), k); await page.click('#modal [data-close]');
    }
  } },
  { name: 'Touch: Knöpfe mindestens 44 px hoch, Mobil ohne Querscrollen', fn: async ({ browser, url }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), p = await ctx.newPage();
    await loadGolden(p, url);
    const small = await p.evaluate(() => [...document.querySelectorAll('header button, #flow button, .bar button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5 && !b.classList.contains('qm')).map(b => b.id || b.className));
    eq(small, [], 'zu kleine Ziele'); eq(await p.evaluate(() => document.documentElement.scrollWidth <= 390), true, 'kein Querscrollen');
    await ctx.close();
  } },
];
