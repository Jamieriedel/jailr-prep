// B3/B4: Energie 1–5/1–10, Schreibziele (Rating, Kommentar, Farbe), Key-Schreibweise, Kommentar-Vorlage. Eigene Kommentare bleiben immer.
import { assert, eq } from './run.mjs';
import { loadGolden } from './cues.test.mjs';
const xmlOf = page => page.evaluate(() => { const cx = makeCtx({ mode: 'new', pl: null, ids: [...state.order], name: 'T', root: '/Volumes/X' }); const x = buildXmlDoc(cx); return { err: selfCheckXml(x, cx), tr: [...new DOMParser().parseFromString(x, 'application/xml').querySelectorAll('COLLECTION > TRACK')].map(t => ({ c: t.getAttribute('Comments'), r: t.getAttribute('Rating'), col: t.getAttribute('Colour') })) }; });
export default [
  { name: 'Open Key / klassisch / Camelot für alle 24 Tonarten', fn: async ({ page, url }) => {
    await page.goto(url + '?notour');
    const r = await page.evaluate(() => Object.keys(CAM2KEY).map(c => { const k = parseKey(c); return [c, openKey(k), parseKey(openKey(k)).n + parseKey(openKey(k)).l]; }));
    for (const [c, ok, back] of r) eq(back, c, 'Rundweg ' + c + ' ' + ok);
    eq(r.find(x => x[0] === '8B')[1], '1d', 'C = 1d'); eq(r.find(x => x[0] === '1A')[1], '6m', 'Abm = 6m');
  } },
  { name: 'Standard-Kommentar wie bisher, eigener Text bleibt, kein Doppeln', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    const r = await page.evaluate(() => { const t = state.tracks.get('1'); const tag = commentTag(t);
      return { tag, a: withTag('Meine Notiz · Energie 2/5 · Gain +3 dB', tag), b: withTag(withTag('Meine Notiz', tag), tag), c: withTag('Energie pur, Vocal ab 2:10', tag), d: withTag('[E3] alt', tag) }; });
    assert(/^Energie [1-5]\/5 · (Lautheit ok|Gain [+−]\d+ dB)$/.test(r.tag), 'Format 4.0: ' + r.tag);
    eq(r.a, 'Meine Notiz · ' + r.tag, 'alter Tag ersetzt'); eq(r.b, 'Meine Notiz · ' + r.tag, 'kein Doppeln');
    eq(r.c, 'Energie pur, Vocal ab 2:10 · ' + r.tag, 'eigener Text mit „Energie“ bleibt'); eq(r.d, 'alt · ' + r.tag, 'Format [E3] entfernt');
  } },
  { name: 'Eigene Vorlage mit Platzhaltern, Vorlagenwechsel entfernt nur alte Tags', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    const r = await page.evaluate(() => { const t = state.tracks.get('1');
      S.cTpl = 'E{energie} · {key} · {lufs} LUFS · {bpm}'; const one = withTag('Mein Text', commentTag(t));
      S.cTplHist = [S.cTpl]; S.cTpl = '{stars} {openkey}'; const two = withTag(one, commentTag(t)), three = withTag(two, commentTag(t)); S.cTpl = ''; S.cTplHist = [];
      return { one, two, three, k: t.cam, ok: openKey(t.key), lufs: t.analysis.lufs.toFixed(1) }; });
    eq(r.one, `Mein Text · E${r.one.match(/E(\d+)/)[1]} · ${r.k} · ${r.lufs} LUFS · 126`, 'Vorlage 1');
    assert(/^Mein Text · [★☆]{5} \d{1,2}[dm]$/.test(r.two), 'Vorlage 2: ' + r.two); eq(r.three, r.two, 'stabil');
  } },
  { name: 'Energie 1–10, Rating gerundet, Farbe nach Wahl', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    const e = await page.evaluate(() => { const ts = [...state.tracks.values()]; const five = ts.map(stars); S.eScale = 10; const ten = ts.map(energyOf), rat = ts.map(ratingOf); S.eScale = 5; return { five, ten, rat }; });
    e.ten.forEach((v, i) => { assert(v >= 1 && v <= 10, 'Bereich'); assert(Math.abs(Math.ceil(v / 2) - e.five[i]) <= 1, 'passt zu 1–5'); eq(e.rat[i], Math.ceil(v / 2), 'Rating'); });
    let x = await xmlOf(page); eq(x.err, [], 'Selbstprüfung'); assert(x.tr.every(t => !t.col), 'Farbe aus');
    await page.evaluate(() => { S.writeColor = 'all'; }); x = await xmlOf(page);
    assert(x.tr.every(t => /^0x(0000FF|25FDE9|00FF00|FFA500|FF0000)$/.test(t.col)), 'Farbe gesetzt');
    await page.evaluate(() => { const t = state.tracks.get('1'); t.el.setAttribute('Colour', '0x660099'); S.writeColor = 'empty'; }); x = await xmlOf(page);
    eq(x.tr[0].col, '0x660099', 'eigene Farbe bleibt bei „nur ohne Farbe“');
    await page.evaluate(() => { S.writeColor = 'off'; S.writeRating = false; S.writeComment = false; }); x = await xmlOf(page);
    assert(x.tr.every(t => t.r === '0' && t.c === ''), 'nichts schreiben');
  } },
  { name: 'Einstellungen: Vorlage, Skala, Key-Schreibweise in der Oberfläche', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    await page.evaluate(() => openModal('settings'));
    await page.selectOption('#sKeyFmt', 'openkey');
    assert(/^\d{1,2}[dm]$/.test(await page.textContent('#tb .kc')), 'Open Key in der Liste');
    await page.selectOption('#sEScale', '10');
    await page.fill('#sTpl', 'E{energie}/{max}');
    assert(/E\d+\/10/.test(await page.textContent('#tplPrev')), 'Vorschau');
    await page.evaluate(() => { closeModal(); state.focus = '1'; renderDetail(); });
    eq(await page.$$eval('#dFacts .estars button', b => b.length), 10, '10 Stufen im Detail');
  } },
];
