// B2: Modi pro Playlist und pro Track: nur analysieren / nur Energie & Gain / nur Cues / alles.
import { assert, eq } from './run.mjs';
import { loadGolden } from './cues.test.mjs';
const out = page => page.evaluate(() => { for (const t of state.tracks.values()) t.manual = { ...(t.manual || {}), cue: true, ok: true };
  const cx = makeCtx({ mode: 'new', pl: state.playlists[0], ids: [...state.order], name: 'M', root: '/Volumes/X' }), x = buildXmlDoc(cx);
  return { err: selfCheckXml(x, cx), tr: [...new DOMParser().parseFromString(x, 'application/xml').querySelectorAll('COLLECTION > TRACK')].map(t => ({ marks: t.querySelectorAll('POSITION_MARK').length, rating: t.getAttribute('Rating'), com: t.getAttribute('Comments') })) }; });
export default [
  { name: 'Playlist-Modus und Track-Override steuern, was geschrieben wird', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    let r = await out(page); eq(r.err, [], 'alles'); assert(r.tr.every(t => t.marks === 7 && t.rating !== '0' && /Energie/.test(t.com)), 'alles: Cues + Energie');
    await page.selectOption('#plMode', 'energy');
    r = await out(page); eq(r.err, [], 'energie'); assert(r.tr.every(t => t.marks === 0 && t.rating !== '0' && /Energie/.test(t.com)), 'nur Energie: keine Cues');
    await page.selectOption('#plMode', 'cues');
    r = await out(page); assert(r.tr.every(t => t.marks === 7 && t.rating === '0' && t.com === ''), 'nur Cues: Rating/Kommentar unverändert');
    await page.selectOption('#plMode', 'analyze');
    r = await out(page); assert(r.tr.every(t => t.marks === 0 && t.rating === '0' && t.com === ''), 'nur analysieren: nichts geändert');
    assert(/Nur analysieren/.test(await page.textContent('#tb')), 'Hinweis in der Liste');
    await page.evaluate(() => { state.focus = '2'; renderDetail(); });
    await page.selectOption('#dActs [data-mode]', 'all');
    r = await out(page); eq(r.tr.map(t => t.marks), [0, 7, 0], 'Track-Override gewinnt');
    await page.reload(); await page.waitForFunction(() => typeof S === 'object');
    eq(await page.evaluate(() => S.plModes), { Test: 'analyze' }, 'gespeichert');
  } },
];
