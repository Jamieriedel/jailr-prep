// A1: fremde Libraries. Windows-Pfade, Unicode NFC/NFD, rekordbox 6 und 7, große Libraries, alle Formate, variable Grids, ohne Grid.
// Grundregel: Kein Pfad darf zu Duplikaten führen – jede exportierte Location ist byte-gleich mit der aus der Collection.
import fs from 'node:fs';
import path from 'node:path';
import { assert, eq } from './run.mjs';
import { open, loadXml, genXml, genAudio, ffmpeg, audioLib, addAudio, analyzeAll, TMP } from './helpers.mjs';
const exportCheck = page => page.evaluate(() => {
  const ids = [...state.order], cx = makeCtx({ mode: 'new', pl: null, ids, name: 'Test', root: '/Volumes/X' }), t0 = performance.now();
  const xml = buildXmlDoc(cx), ms = performance.now() - t0, err = selfCheckXml(xml, cx);
  const d = new DOMParser().parseFromString(xml, 'application/xml'), out = [...d.querySelectorAll('COLLECTION > TRACK')].map(x => x.getAttribute('Location'));
  const inp = [...state.tracks.values()].map(t => t.loc);
  return { err, n: out.length, uniq: new Set(out).size, same: out.every(l => state.locSet.has(l)), inN: inp.length, ms };
});
export default [
  { name: 'locToPath: Windows, Backslashes, %-Fehler, NFD, Doppel-Slashes', fn: async ({ page, url }) => {
    await open(page, url);
    const r = await page.evaluate(() => [
      'file://localhost/C:/Users/DJ/Music/a%20b.mp3', 'file://localhost/c:/Users/DJ/Music/a.mp3', 'file:///D:/Musik/x.wav', 'file://localhost/E:\\Musik\\Sub\\y.aiff',
      'file://localhost/Users/dj/Music/Mo%CC%88nch.mp3', 'file://localhost/Users/dj/Music/M%C3%B6nch.mp3', 'file://localhost/Users/dj/Music/100%%20Pure.mp3', 'file://localhost/Users/dj//Music///z.mp3',
      'file://localhost/Volumes/USB/Contents/a&b.mp3', 'file://localhost/Users/dj/Music/%E6%9D%B1%E4%BA%AC.flac', 'file://localhost//NAS/share/m.mp3', 'file://localhost/Users/dj/Music/bad%E6%9D.mp3'].map(locToPath));
    eq(r, ['C:/Users/DJ/Music/a b.mp3', 'C:/Users/DJ/Music/a.mp3', 'D:/Musik/x.wav', 'E:/Musik/Sub/y.aiff', '/Users/dj/Music/Mönch.mp3', '/Users/dj/Music/Mönch.mp3', '/Users/dj/Music/100% Pure.mp3', '/Users/dj/Music/z.mp3',
      '/Volumes/USB/Contents/a&b.mp3', '/Users/dj/Music/東京.flac', '//NAS/share/m.mp3', '/Users/dj/Music/bad%E6%9D.mp3'], 'Pfade');
    eq(await page.evaluate(() => [encLoc('E:/Contents/Ä b.mp3'), encLoc('/Volumes/USB/Contents/Ä b.mp3')]), ['file://localhost/E:/Contents/%C3%84%20b.mp3', 'file://localhost/Volumes/USB/Contents/%C3%84%20b.mp3'], 'encLoc');
  } },
  { name: 'Windows + NFD + rekordbox 6: alles geladen, Export ohne Duplikate', fn: async ({ page, url }) => {
    await open(page, url);
    await loadXml(page, genXml('win-nfd-rb6.xml', ['--n', '300', '--os', 'win', '--nfd', '--product', '6']));
    const r = await page.evaluate(() => ({ n: state.tracks.size, pl: state.playlists.map(p => p.ids.length), bad: [...state.tracks.values()].filter(t => /[\\:]/.test(t.fname) || t.fname !== t.fname.normalize('NFC')).length, product: state.product }));
    eq(r, { n: 300, pl: [40, 20], bad: 0, product: '6.8.5' }, 'Import');
    const x = await exportCheck(page);
    eq([x.err, x.n, x.uniq, x.same], [[], 300, 300, true], 'Export');
  } },
  { name: 'Gemischte Pfade, gleiche Dateinamen in mehreren Ordnern, Playlist-Keys anders kodiert', fn: async ({ page, url }) => {
    await open(page, url);
    let xml = fs.readFileSync(genXml('mixed-dup.xml', ['--n', '90', '--os', 'mixed', '--dupnames']), 'utf8');
    // playlist by Location: lower-case hex and NFC instead of NFD – must still find the tracks
    xml = xml.replace(/(<TRACK Key=")(file:[^"]+)"/g, (m, a, l) => a + l.replace(/%[0-9A-F]{2}/g, h => h.toLowerCase()) + '"');
    const f = path.join(TMP, 'mixed-dup2.xml'); fs.writeFileSync(f, xml);
    await loadXml(page, f);
    eq(await page.evaluate(() => state.playlists.map(p => p.ids.length)), [40, 20], 'Playlists vollständig');
    const x = await exportCheck(page);
    eq([x.err, x.n, x.uniq, x.same], [[], 90, 90, true], 'Export');
    // matching files with equal names: path decides, ambiguous ones are flagged instead of guessed
    const r = await page.evaluate(() => {
      const mk = (rel, size) => { const f = new File([new Uint8Array(size)], rel.split('/').pop()); f._rel = rel; return f; };
      const t = [...state.tracks.values()].find(x => /Crate 1\/Same Name 5\.mp3$/.test(x.path)), u = [...state.tracks.values()].find(x => /Same Name 6\.mp3$/.test(x.path));
      addFiles([mk('A/Crate 1/Same Name 5.mp3', 3), mk('A/Crate 2/Same Name 5.mp3', 4), mk('X/One/Same Name 6.mp3', 5), mk('Y/Two/Same Name 6.mp3', 6)], true);
      return { right: t.file && t.file._rel, amb: u.fileAmb };
    });
    eq(r, { right: 'A/Crate 1/Same Name 5.mp3', amb: true }, 'gleiche Namen: Pfad entscheidet, sonst „unklar“');
  } },
  { name: '12.000 Tracks: Laden, Speicher, Export, Zuordnung schnell genug', fn: async ({ page, url }) => {
    await open(page, url);
    const t0 = Date.now();
    await loadXml(page, genXml('big12k.xml', ['--n', '12000', '--os', 'mixed', '--nfd']));
    await page.waitForSelector('#tb tr.r');
    const load = Date.now() - t0;
    const mem = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : 0);
    const x = await exportCheck(page);
    const match = await page.evaluate(() => { const fs = []; for (let i = 0; i < 12000; i++) { const f = new File([new Uint8Array(1)], `Unbekannt ${i} mit langem Namen (Extended Mix).mp3`); f._rel = 'M/' + f.name; fs.push(f); } const t0 = performance.now(); addFiles(fs, true); return performance.now() - t0; });
    console.log(`    Laden ${load} ms · Heap ${mem} MB · Export ${Math.round(x.ms)} ms · Zuordnung 12k×12k ${Math.round(match)} ms`);
    eq([x.err, x.n, x.uniq, x.same], [[], 12000, 12000, true], 'Export');
    assert(load < 15000, 'Laden zu langsam: ' + load);
    assert(mem < 600, 'Speicher: ' + mem);
    assert(match < 8000, 'Zuordnung zu langsam: ' + match);
  } },
  { name: 'Formate: WAV, AIFF (16/24 Bit, AIFC sowt), FLAC, M4A (AAC), MP3; ALAC sauber als Fehler', fn: async ({ page, url }) => {
    const a = genAudio('fmt.wav', ['--bpm', '128', '--offset', '0.3', '--seed', '7']);
    const files = {
      wav: a.file, aiff: genAudio('fmt.aiff', ['--bpm', '128', '--offset', '0.3', '--seed', '7']).file,
      aiff24: ffmpeg(a.file, 'fmt24.aiff', ['-c:a', 'pcm_s24be']), aifc: ffmpeg(a.file, 'fmtsowt.aif', ['-c:a', 'pcm_s16le', '-f', 'aiff']),
      flac: ffmpeg(a.file, 'fmt.flac'), m4a: ffmpeg(a.file, 'fmt-aac.m4a', ['-c:a', 'aac', '-b:a', '256k']), mp3: ffmpeg(a.file, 'fmt.mp3', ['-c:a', 'libmp3lame', '-b:a', '320k']),
      alac: ffmpeg(a.file, 'fmt-alac.m4a', ['-c:a', 'alac']) };
    const kinds = { wav: 'WAV File', aiff: 'AIFF File', aiff24: 'AIFF File', aifc: 'AIFF File', flac: 'FLAC File', m4a: 'M4A File', mp3: 'MP3 File', alac: 'M4A File' };
    await open(page, url);
    await page.setInputFiles('#inXml', audioLib('fmt.xml', Object.entries(files).map(([k, f]) => ({ file: f, bpm: 128, offset: 0.3, dur: a.truth.dur, title: k, kind: kinds[k] }))));
    await page.waitForFunction(() => state.tracks.size === 8);
    await addAudio(page, Object.values(files));
    const st = await analyzeAll(page);
    const by = Object.fromEntries(st.map(x => [x.title, x]));
    for (const k of Object.keys(files)) if (k !== 'alac') eq(by[k].status, 'done', k + ': ' + by[k].err);
    eq(by.alac.status, 'error', 'ALAC'); eq(await page.evaluate(() => [...state.tracks.values()].find(t => t.title === 'alac').errCode), 'alac', 'ALAC-Code');
    const c = await page.evaluate(() => Object.fromEntries([...state.tracks.values()].filter(t => t.analysis).map(t => { const c = computeCues(t); return [t.title, [c.A, c.F, c.G, c.L]]; })));
    console.log('    ' + JSON.stringify(c));
    for (const k of ['aiff', 'aiff24', 'aifc', 'flac']) eq(c[k], c.wav, k + ' = WAV');
    for (const k of ['m4a', 'mp3']) eq(c[k][0], c.wav[0], k + ': A wie WAV'); // lossy: decisions may differ on borderline material, A must not
  } },
  { name: 'Variables Beatgrid und Track ohne Grid', fn: async ({ page, url }) => {
    const v = genAudio('drift.wav', ['--bpm', '124', '--offset', '0.2', '--layout', 'short', '--drift', '0.25', '--seed', '9']);
    const B = v.truth.beats, tempos = [];
    for (let i = 0; i + 32 < B.length; i += 32) tempos.push({ t: B[i], bpm: 60 * 32 / (B[i + 32] - B[i]) });
    const lib = audioLib('drift.xml', [{ file: v.file, bpm: 124, offset: 0.2, dur: v.truth.dur, title: 'drift' }, { file: genAudio('nogrid.wav', ['--bpm', '126', '--layout', 'short']).file, bpm: 0, offset: 0, dur: 120, title: 'nogrid' }]);
    const xml = fs.readFileSync(lib, 'utf8').replace(/<TEMPO[^>]*\/>/, tempos.map(t => `<TEMPO Inizio="${t.t.toFixed(3)}" Bpm="${t.bpm.toFixed(2)}" Metro="4/4" Battito="1"/>`).join(''));
    fs.writeFileSync(lib, xml);
    await open(page, url);
    await page.setInputFiles('#inXml', lib); await page.waitForFunction(() => state.tracks.size === 2);
    eq(await page.evaluate(() => state.tracks.get('1').tempos.length), tempos.length, 'TEMPO-Einträge');
    await addAudio(page, [v.file, path.join(TMP, 'nogrid.wav')]);
    const st = await analyzeAll(page);
    eq(st.find(x => x.title === 'drift').status, 'done', 'variables Grid analysiert');
    eq(await page.evaluate(() => { const t = state.tracks.get('1'); return [gridState(t).filter(x => x.k !== 'unk').map(x => x.k), validate(t)]; }), [[], []], 'Grid passt, Cues gültig');
    const ng = st.find(x => x.title === 'nogrid');
    assert(ng.status === 'error' || ng.status === 'done', 'ohne Grid: klarer Zustand');
  } },
  { name: 'Stick-Tracks → Collection: eindeutig, NFD/Windows egal, Zweifelsfälle bleiben offen', fn: async ({ page, url }) => {
    await open(page, url);
    const r = await page.evaluate(xml => {
      const lib = parseLib(xml); resetLib(); state.source = 'usb'; state.volName = 'USB';
      const ls = lib.tracks.slice(0, 50);
      ls.forEach((l, i) => { const t = mkTrack({ id: 's' + i, title: l.title, artist: l.artist, dur: l.dur, size: l.size, fname: l.fname.normalize('NFD'), usbRel: '/Contents/' + l.fname, path: '/Volumes/USB/Contents/' + l.fname }); t.loc = 'usb:' + i; state.tracks.set(t.id, t); state.order.push(t.id); });
      const tw = mkTrack({ id: 'twin', title: ls[0].title, artist: ls[0].artist, dur: ls[0].dur, size: ls[0].size, fname: ls[0].fname, usbRel: '/Contents/x/' + ls[0].fname }); tw.loc = 'usb:twin'; state.tracks.set('twin', tw); state.order.push('twin');
      attachLib(lib, 'c.xml');
      const got = [...state.tracks.values()].filter(t => t.libT), ids = got.map(t => t.libT.id);
      return { matched: got.length, uniq: new Set(ids).size, twin: !!state.tracks.get('twin').libT, s0: !!state.tracks.get('s0').libT, locOk: got.every(t => state.locSet.has(t.loc)) };
    }, fs.readFileSync(genXml('win-nfd-rb6.xml', ['--n', '300', '--os', 'win', '--nfd', '--product', '6']), 'utf8'));
    eq(r, { matched: 49, uniq: 49, twin: false, s0: false, locOk: true }, 'Zuordnung');
  } },
];
