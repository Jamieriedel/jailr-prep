// P1: Song-Struktur – benannte Abschnitte mit Sicherheit, Korrektur per Klick und Drag, Hörprobe, Export als Memory Cues. Cues bleiben unverändert.
import fs from 'node:fs';
import { assert, eq } from './run.mjs';
import { loadGolden } from './cues.test.mjs';
const secs = (page, id = '1') => page.evaluate(id => sections(state.tracks.get(id)).map(x => [x.name, x.s, x.e]), id);
export default [
  { name: 'Abschnitte benannt, mit Sicherheit, Grenzen wie der synthetische Aufbau', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    eq(await secs(page), [['Intro', 0, 16], ['Drop 1', 16, 48], ['Break', 48, 56], ['Drop 2', 56, 88], ['Outro', 88, 105]], 'techno126');
    const c = await page.evaluate(() => sections(state.tracks.get('1')).map(x => x.conf)); assert(c.every(v => v >= 0 && v <= 1), 'Sicherheit 0–1');
    await page.evaluate(() => { state.focus = '1'; renderAll(); });
    eq(await page.$$eval('#dSec .secchip b', b => b.map(x => x.textContent)), ['Intro', 'Drop 1', 'Break', 'Drop 2', 'Outro'], 'Chips');
    assert(await page.$eval('#tb svg.spark rect', r => !!r), 'Mini-Leiste in der Liste');
  } },
  { name: 'Korrigieren: Chip-Editor und Drag im Band; Cues bleiben gleich; Hörprobe-Auswertung', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    const cues0 = await page.evaluate(() => JSON.stringify(computeCues(state.tracks.get('1'))));
    await page.evaluate(() => { state.focus = '1'; renderAll(); });
    await page.click('#dSec [data-sec="2"]'); await page.click('[data-secact="r"]'); await page.click('[data-secact="r"]');
    eq((await secs(page))[2], ['Break', 50, 56], 'Beginn +2 Takte');
    await page.selectOption('[data-secty="2"]', 'build'); eq((await secs(page))[2][0], 'Build-up', 'Art geändert');
    // drag the boundary Drop 2 → 4 bars later in the band under the waveform
    const g = await page.evaluate(() => { const g = tlGeom(), r = document.querySelector('#tl').getBoundingClientRect(); return { x0: r.left + g.x(barT(g.a, 56)), x1: r.left + g.x(barT(g.a, 60)), y: r.bottom - 6 }; });
    await page.mouse.move(g.x0, g.y); await page.mouse.down(); await page.mouse.move((g.x0 + g.x1) / 2, g.y, { steps: 3 }); await page.mouse.move(g.x1, g.y, { steps: 3 }); await page.mouse.up();
    eq((await secs(page))[3].slice(1), [60, 88], 'Drag verschiebt die Grenze');
    eq(await page.evaluate(() => JSON.stringify(computeCues(state.tracks.get('1')))), cues0.replace(/"manual":(true|false)/, m => m), 'Cue-Berechnung unberührt');
    await page.click('#dSec [data-sec="1"]'); await page.click('[data-secact="ok"]'); await page.click('#dSec [data-sec="4"]'); await page.click('[data-secact="bad"]');
    const r = await page.evaluate(() => { const r = secReview(); return [r.ok, r.bad, r.pct]; }); eq(r, [1, 1, 50], 'Hörprobe');
    await page.click('[data-secact="review"]'); const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-sr="csv"]')]);
    assert(fs.readFileSync(await dl.path(), 'utf8').includes('Hörprobe'), 'CSV');
    await page.evaluate(() => closeModal()); await page.click('[data-secact="auto"]'); eq((await secs(page))[2], ['Break', 48, 56], 'zurück auf automatisch');
  } },
  { name: 'Abschnitte als Memory Cues: benannt, kein Doppeln nach Re-Import, eigene bleiben', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    const r = await page.evaluate(() => { const p = cleanProfile({ ...profOf('jailr'), id: 'cs', secCues: 1 }); S.cueProfiles = [p]; setProfile('cs');
      const t = state.tracks.get('1'); t.manual = { cue: true, ok: true }; t.marks = [{ num: -1, type: 0, start: 5, end: null, name: 'Mein Vocal' }]; { const e = t.el.ownerDocument.createElement('POSITION_MARK'); for (const [k, v] of Object.entries({ Name: 'Mein Vocal', Type: '0', Start: '5.000', Num: '-1' })) e.setAttribute(k, v); t.el.appendChild(e); }
      const exp = () => { const cx = makeCtx({ mode: 'new', pl: null, ids: ['1'], name: 'S', root: '/' }), x = buildXmlDoc(cx), el = new DOMParser().parseFromString(x, 'application/xml').querySelector('COLLECTION > TRACK'); return { err: selfCheckXml(x, cx), el }; };
      const a = exp(); t.el = a.el; t.marks = [...a.el.querySelectorAll('POSITION_MARK')].map(m => ({ num: +m.getAttribute('Num'), type: +m.getAttribute('Type'), start: +m.getAttribute('Start'), end: m.hasAttribute('End') ? +m.getAttribute('End') : null, name: m.getAttribute('Name') }));
      const b = exp(), names = e => [...e.querySelectorAll('POSITION_MARK[Num="-1"][Type="0"]')].map(m => m.getAttribute('Name'));
      setProfile('jailr'); return { e1: a.err, e2: b.err, n1: names(a.el), n2: names(b.el) }; });
    eq([r.e1, r.e2], [[], []], 'Selbstprüfung');
    eq(r.n1, ['Mein Vocal', 'Intro', 'Drop 1', 'Break', 'Drop 2', 'Outro'], 'Memory Cues'); eq(r.n2, r.n1, 'kein Doppeln');
  } },
];
