// B1: Cue-Profile. Das Standardprofil muss bit-gleich exportieren wie vor der Umstellung (tests/fixtures/export-standard.xml).
import fs from 'node:fs';
import path from 'node:path';
import { assert, eq } from './run.mjs';
import { loadGolden } from './cues.test.mjs';
const FX = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures', 'export-standard.xml');
export const exportAll = (page, marks) => page.evaluate(marks => {
  const ts = [...state.tracks.values()];
  if (marks) { ts[0].marks = [{ num: 2, type: 0, start: 10, end: null, name: 'Mein C' }, { num: -1, type: 0, start: 20, end: null, name: 'Meine Memory' }]; ts[1].marks = [{ num: 0, type: 0, start: 1.5, end: null, name: 'Mein A' }]; }
  for (const t of ts) { t.manual = { ...(t.manual || {}), cue: true, ok: true }; if (t.el && marks) { for (const pm of [...t.el.querySelectorAll('POSITION_MARK')]) pm.remove(); for (const m of t.marks) { const e = t.el.ownerDocument.createElement('POSITION_MARK'); e.setAttribute('Name', m.name); e.setAttribute('Type', String(m.type)); e.setAttribute('Start', m.start.toFixed(3)); e.setAttribute('Num', String(m.num)); t.el.appendChild(e); } } }
  const cx = makeCtx({ mode: 'new', pl: null, ids: [...state.order], name: 'Golden', root: '/Volumes/X' }); const x = buildXmlDoc(cx);
  return { xml: x.replace(/Version="[^"]*" Company/, 'Version="x" Company'), err: selfCheckXml(x, cx) };
}, marks);
export default [
  { name: 'Standardprofil: Export bit-gleich zur Referenz', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    const r = await exportAll(page, true);
    eq(r.err, [], 'Selbstprüfung');
    if (process.env.UPDATE_GOLDEN || !fs.existsSync(FX)) { fs.writeFileSync(FX, r.xml); console.log('    export-standard.xml geschrieben'); }
    eq(r.xml === fs.readFileSync(FX, 'utf8'), true, 'XML identisch');
  } },
  { name: 'Vorlagen: Minimal, Mix-In/Mix-Out, Nur Memory Cues', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    const marksOf = xml => [...new DOMParser().parseFromString(xml, 'application/xml').querySelectorAll('COLLECTION > TRACK')].map(t => [...t.querySelectorAll('POSITION_MARK')].map(m => m.getAttribute('Num') + '|' + m.getAttribute('Name') + '|' + m.getAttribute('Type')));
    const res = {};
    for (const id of ['minimal', 'inout', 'memory']) {
      await page.evaluate(id => setProfile(id), id);
      const r = await exportAll(page, true); eq(r.err, [], id + ' Selbstprüfung');
      res[id] = await page.evaluate(x => [...new DOMParser().parseFromString(x, 'application/xml').querySelectorAll('COLLECTION > TRACK')].map(t => [...t.querySelectorAll('POSITION_MARK')].map(m => m.getAttribute('Num') + '|' + m.getAttribute('Name') + '|' + m.getAttribute('Type'))), r.xml);
    }
    eq(res.minimal[2], ['0|Start|0', '-1|Emergency Loop 16 Beats|4'], 'Minimal');
    eq(res.minimal[0].slice(0, 2), ['2|Mein C|0', '-1|Meine Memory|0'], 'eigene Cues bleiben');
    eq(res.inout[2].map(x => x.split('|').slice(0, 2).join('|')), ['0|Mix-In', '1|Mix-In Ende', '2|Mix-Out', '3|Mix-Out Ende', '-1|Emergency Loop 16 Beats'], 'Mix-In/Mix-Out');
    eq(res.memory[2].map(x => x.split('|')[0]), ['-1', '-1', '-1', '-1', '-1', '-1', '-1'], 'alles Memory');
    eq(res.memory[0].filter(x => x.startsWith('-1|Meine Memory')).length, 1, 'eigene Memory bleibt');
    await page.evaluate(() => setProfile('jailr'));
    const back = await exportAll(page, true); eq(back.xml === fs.readFileSync(FX, 'utf8'), true, 'zurück auf Standard = Referenz');
    await page.evaluate(() => setProfile('memory'));
    // a second export after re-import must not duplicate the app's memory cues
    const again = await page.evaluate(() => { const t = [...state.tracks.values()][2]; const x = buildXmlDoc(makeCtx({ mode: 'new', pl: null, ids: [t.id], name: 'A', root: '/Volumes/X' }));
      const el = new DOMParser().parseFromString(x, 'application/xml').querySelector('COLLECTION > TRACK'); t.marks = [...el.querySelectorAll('POSITION_MARK')].map(m => ({ num: +m.getAttribute('Num'), type: +m.getAttribute('Type'), start: +m.getAttribute('Start'), end: m.hasAttribute('End') ? +m.getAttribute('End') : null, name: m.getAttribute('Name') }));
      t.el = el; const cx = makeCtx({ mode: 'new', pl: null, ids: [t.id], name: 'A', root: '/Volumes/X' }), x2 = buildXmlDoc(cx); return { n: new DOMParser().parseFromString(x2, 'application/xml').querySelectorAll('POSITION_MARK').length, err: selfCheckXml(x2, cx) }; });
    eq(again, { n: 7, err: [] }, 'kein Doppeln nach Re-Import');
    await page.evaluate(() => setProfile('jailr'));
  } },
  { name: 'Editor: doppelte Slots gesperrt, eigenes Profil mit Längen, Export/Import', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    await page.evaluate(() => openModal('settings')); await page.click('[data-act=profEdit]');
    await page.selectOption('[data-pe="B.slot"]', '0');
    assert(await page.$eval('[data-pa=save]', b => b.disabled), 'doppelter Slot gesperrt');
    assert(/Slot A ist doppelt belegt/.test(await page.textContent('#modal')), 'Hinweis');
    await page.selectOption('[data-pe="B.slot"]', '2'); await page.selectOption('[data-pe="D.len"]', '32'); await page.uncheck('[data-pe="X.on"]');
    await page.fill('[data-pe="B.name"]', 'Bass rein');
    await page.click('[data-pa=save]');
    const r = await page.evaluate(() => { const t = state.tracks.get('1'), c = computeCues(t); return { id: PROF.id.startsWith('c'), T1, lbl: LBL.B, d: c.X - c.D, shown: SHOWN.join(''), custom: S.cueProfiles.length }; });
    eq(r, { id: true, T1: 8, lbl: 'C', d: 8, shown: 'ABDFGL', custom: 1 }, 'eigenes Profil aktiv');
    const r2 = await exportAll(page, false); eq(r2.err, [], 'Export ok');
    assert(r2.xml.includes('Name="Bass rein" Type="0"') && r2.xml.includes('Num="2" Red="176"'), 'B auf Slot C mit Namen');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => { openModal('profile', PROF); document.querySelector('[data-pa=export]').click(); })]);
    const js = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    eq([js.type, js.profile.r.B.name, js.profile.r.D.len], ['cue-profile', 'Bass rein', 32], 'Export-Datei');
    eq(await page.evaluate(j => { const p = cleanProfile(j.profile); return [p.r.B.slot, p.r.X.on, profErrors(p).length]; }, js), [2, 0, 0], 'Import liest dieselben Werte');
    eq(await page.evaluate(() => cleanProfile({ r: { A: { on: 1, slot: 99, name: '<b>x</b>', col: 'red' } } }).r.A), { on: 1, slot: 0, name: '<b>x</b>', col: '#28E214' }, 'Import wird bereinigt');
  } },
];
