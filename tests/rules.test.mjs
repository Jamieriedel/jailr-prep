// P5: aus eigenen Cues lernen – Regeln „Slot X = n Takte vor/nach Abschnitt Y“ mit Fallback, Regel-Editor, Anwendung im Export.
import { assert, eq } from './run.mjs';
import { loadGolden } from './cues.test.mjs';
const setMarks = page => page.evaluate(() => { // your own cues: C at the first drop, E 16 bars before the outro
  for (const t of state.tracks.values()) { const L = sections(t), a = t.analysis, d1 = L.find(x => x.t === 'main'), o = L.find(x => x.t === 'outro');
    t.marks = [{ num: 2, type: 0, start: a.db[d1.s], end: null, name: 'Drop' }, { num: 4, type: 0, start: a.db[o.s - 16], end: null, name: 'Raus' }]; } });
export default [
  { name: 'Lernen findet die Regeln, Fallback, Anwendung auf neue Tracks', fn: async ({ page, url }) => {
    await loadGolden(page, url); await setMarks(page);
    const r = await page.evaluate(() => { const ts = [...state.tracks.values()], L = learnRules(ts);
      return L.map(x => ({ slot: x.slot, name: x.name, sup: x.support, hit: ts.every(t => { const S = sections(t), want = x.slot === 2 ? S.find(s => s.t === 'main').s : S.find(s => s.t === 'outro').s - 16; return ruleBar(t, x.rules) === want; }), txt: ruleTxt(x.rules[0]) })); });
    eq(r.map(x => [x.slot, x.name, x.sup, x.hit]), [[2, 'Drop', 1, true], [4, 'Raus', 1, true]], 'Regeln');
    console.log('    ' + r.map(x => `${'ABCDEFGH'[x.slot]}: ${x.txt}`).join(' · '));
    eq(await page.evaluate(() => { const t = state.tracks.get('1'); return [ruleBar(t, [{ type: 'build', n: 1, edge: 's', off: 0 }, { type: 'main', n: 2, edge: 's', off: -8 }]), sections(t).filter(x => x.t === 'main')[1].s - 8]; }).then(x => x[0] === x[1]), true, 'Fallback greift, wenn es den Abschnitt nicht gibt');
  } },
  { name: 'Regel-Editor: lernen, übernehmen, als Profil speichern; Export setzt die Regel-Cues', fn: async ({ page, url }) => {
    await loadGolden(page, url); await setMarks(page);
    await page.evaluate(() => { state.focus = '1'; openModal('profile', profOf('jailr')); });
    await page.click('[data-pa=rules]'); await page.click('[data-ra=learn]'); await page.waitForSelector('[data-rsug]');
    await page.click('[data-ra=take]'); eq(await page.$$eval('.rbox', b => b.length), 2, 'zwei Regel-Cues');
    await page.click('[data-ra=done]'); await page.click('[data-pa=save]');
    const r = await page.evaluate(() => { const t = state.tracks.get('3'); t.marks = []; t.manual = { cue: true, ok: true }; const cx = makeCtx({ mode: 'new', pl: null, ids: ['3'], name: 'R', root: '/' }), x = buildXmlDoc(cx);
      const el = new DOMParser().parseFromString(x, 'application/xml'); const pm = n => el.querySelector(`POSITION_MARK[Num="${n}"]`); const L = sections(t), a = t.analysis;
      return { err: selfCheckXml(x, cx), c: [pm(2).getAttribute('Name'), +pm(2).getAttribute('Start')], wantC: Math.round(a.db[L.find(s => s.t === 'main').s] * 1000) / 1000, e: pm(4).getAttribute('Name'), shown: SHOWN.join(',') }; });
    eq(r.err, [], 'Selbstprüfung'); eq(r.c, ['Drop', r.wantC], 'C am Drop'); eq(r.e, 'Raus', 'E gesetzt');
    assert(r.shown.includes('R2') && r.shown.includes('R4'), 'Regel-Cues sichtbar: ' + r.shown);
    await page.evaluate(() => setProfile('jailr'));
  } },
];
