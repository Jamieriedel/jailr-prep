// B5: eigene Beat-/Downbeat-Erkennung, Serato-BeatGrid, lose Ordner, Vergleich mit rekordbox-Grid.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { assert, eq } from './run.mjs';
import { open, genAudio, ffmpeg, audioLib, addAudio, analyzeAll, TMP } from './helpers.mjs';
import { loadGolden } from './cues.test.mjs';
const CASES = [['b1.wav', ['--bpm', '126', '--offset', '0.25']], ['b2.wav', ['--bpm', '122', '--offset', '0.41', '--layout', 'groove', '--swing', '0.3', '--seed', '3']], ['b3.wav', ['--bpm', '132', '--offset', '0.1', '--layout', 'short', '--seed', '5']],
  ['b4.wav', ['--bpm', '98', '--offset', '1.37', '--seed', '8']], ['b5.wav', ['--bpm', '174', '--offset', '0.05', '--seed', '9']], ['b6.wav', ['--bpm', '118.5', '--offset', '0.77', '--layout', 'groove', '--swing', '0.5', '--seed', '11']]];
const detect = async (page, file) => { await page.evaluate(() => { if (!document.querySelector('#__t')) { const i = document.createElement('input'); i.type = 'file'; i.id = '__t'; i.hidden = true; document.body.append(i); } });
  await page.setInputFiles('#__t', file); return page.evaluate(async () => { const buf = await decodeFile(document.querySelector('#__t').files[0], 22050); return detectGrid(buf.getChannelData(0), buf.getChannelData(1), 22050); }); };
const err = (truth, t0) => { const per = 60 / truth.bpm, off = ((t0 - truth.offset) % (4 * per) + 4 * per) % (4 * per); return { beat: Math.round(off / per) % 4, ms: Math.round((((off % per) + per / 2) % per - per / 2) * 10000) / 10 }; };
function serMp3(src, name, pos, bpm) { // MP3 with a "Serato BeatGrid" GEOB frame
  const out = path.join(TMP, name); if (fs.existsSync(out)) return out;
  let a = fs.readFileSync(src); if (a.subarray(0, 3).toString() === 'ID3') { const s = ((a[6] & 127) << 21) | ((a[7] & 127) << 14) | ((a[8] & 127) << 7) | (a[9] & 127); a = a.subarray(10 + s); }
  const pl = Buffer.alloc(2 + 4 + 8 + 1); pl[0] = 1; pl.writeUInt32BE(1, 2); pl.writeFloatBE(pos, 6); pl.writeFloatBE(bpm, 10);
  const body = Buffer.concat([Buffer.from([0]), Buffer.from('application/octet-stream\0', 'latin1'), Buffer.from('\0'), Buffer.from('Serato BeatGrid\0', 'latin1'), pl]);
  const fr = Buffer.concat([Buffer.from('GEOB'), Buffer.from([body.length >>> 24, (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255, 0, 0]), body]);
  const n = fr.length, hd = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, (n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127]);
  fs.writeFileSync(out, Buffer.concat([hd, fr, a])); return out;
}
export default [
  { name: 'Erkennung auf 6 Tracks (98–174 BPM, Swing), WAV und MP3: BPM, Beat ±5 ms, Takt 1', fn: async ({ page, url }) => {
    await open(page, url);
    for (const [n, a] of CASES) { const g = genAudio(n, a);
      for (const f of [g.file, ffmpeg(g.file, n + '.mp3', ['-c:a', 'libmp3lame', '-b:a', '320k'])]) { const d = await detect(page, f), e = err(g.truth, d.tempos[0].t);
        assert(Math.abs(d.bpm - g.truth.bpm) <= 0.02, `${path.basename(f)} BPM ${d.bpm}`); assert(Math.abs(e.ms) <= 5, `${path.basename(f)} ${e.ms} ms`); eq(e.beat, 0, `${path.basename(f)} Takt 1`); } }
  } },
  { name: 'Track ohne Grid in der XML: eigenes Grid, analysiert, Export mit TEMPO', fn: async ({ page, url }) => {
    const g = genAudio('b1.wav', CASES[0][1]);
    await open(page, url); await page.setInputFiles('#inXml', audioLib('nogrid2.xml', [{ file: g.file, bpm: 0, offset: 0, dur: g.truth.dur, title: 'ohne' }]));
    await page.waitForFunction(() => state.tracks.size === 1); await addAudio(page, [g.file]);
    const st = await analyzeAll(page); eq(st[0].status, 'done', st[0].err);
    const r = await page.evaluate(() => { const t = state.tracks.get('1'); state.tracks.get('1').manual = { cue: true, ok: true }; const cx = makeCtx({ mode: 'new', pl: null, ids: ['1'], name: 'X', root: '/' }), x = buildXmlDoc(cx);
      return { src: t.gridSrc, t: t.tempos[0], err: selfCheckXml(x, cx), tempo: (x.match(/<TEMPO /g) || []).length, hint: hints(t).map(h => h.why).join() }; });
    eq(r.src, 'auto', 'Quelle'); assert(Math.abs(err(g.truth, r.t.t).ms) <= 5 && r.t.bpm === 126, 'Grid ' + JSON.stringify(r.t));
    eq([r.err, r.tempo], [[], 1], 'Export mit Grid'); assert(/Beatgrid von JAILR Prep erkannt/.test(r.hint), 'Hinweis zum Prüfen');
    await page.reload(); await page.waitForFunction(() => typeof state === 'object');
    await page.setInputFiles('#inXml', path.join(TMP, 'nogrid2.xml')); await page.waitForFunction(() => state.tracks.size === 1 && state.tracks.get('1').analysis);
    eq(await page.evaluate(() => state.tracks.get('1').gridSrc), 'auto', 'nach Neuladen wiederhergestellt');
  } },
  { name: 'Serato BeatGrid (GEOB) wird gelesen', fn: async ({ page, url }) => {
    const g = genAudio('b1.wav', CASES[0][1]), mp3 = serMp3(ffmpeg(g.file, 'b1.wav.mp3', ['-c:a', 'libmp3lame', '-b:a', '320k']), 'serato-grid.mp3', 0.25, 126);
    await open(page, url); await page.setInputFiles('#inXml', audioLib('sergrid.xml', [{ file: mp3, bpm: 0, offset: 0, dur: g.truth.dur, title: 'ser', kind: 'MP3 File' }]));
    await page.waitForFunction(() => state.tracks.size === 1); await addAudio(page, [mp3]);
    const st = await analyzeAll(page); eq(st[0].status, 'done', st[0].err);
    eq(await page.evaluate(() => [state.tracks.get('1').gridSrc, state.tracks.get('1').tempos]), ['serato', [{ t: 0.25, bpm: 126, beat: 1 }]], 'Serato-Grid');
  } },
  { name: 'Loser Ordner ohne rekordbox: Tags, Ordner = Playlists, Analyse, Export nur mit Pfad', fn: async ({ page, url }) => {
    const dir = path.join(TMP, 'Lose Musik'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'Deep'), { recursive: true });
    const g1 = genAudio('b2.wav', CASES[1][1]), g2 = genAudio('b3.wav', CASES[2][1]);
    fs.copyFileSync(g1.file, path.join(dir, 'Jaeger & Soehne - Groove Eins.wav')); // Playwright cannot read uploaded files with non-ASCII names; umlauts are covered by the tags below
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', g2.file, '-c:a', 'libmp3lame', '-b:a', '192k', '-metadata', 'title=Tiefe Nacht', '-metadata', 'artist=DJ Ö', '-metadata', 'TKEY=8A', '-metadata', 'TBPM=132', path.join(dir, 'Deep', 'track02.mp3')]);
    await open(page, url); await page.setInputFiles('#inDir', dir);
    await page.waitForFunction(() => state.source === 'files' && state.tracks.size === 2);
    const r = await page.evaluate(() => ({ pl: state.playlists.map(p => [p.name, p.ids.length]), t: [...state.tracks.values()].map(t => [t.title, t.artist, t.cam, t.bpm]) }));
    eq(r.pl, [['Lose Musik', 1], ['Deep', 1]], 'Playlists'); eq(r.t, [['Tiefe Nacht', 'DJ Ö', '8A', 132], ['Groove Eins', 'Jaeger & Soehne', '', 0]], 'Tags/Dateiname');
    const st = await analyzeAll(page); assert(st.every(x => x.status === 'done'), JSON.stringify(st));
    eq(await page.evaluate(() => [...state.tracks.values()].map(t => [t.gridSrc, Math.round(t.bpm * 10) / 10])), [['auto', 132], ['auto', 122]], 'eigenes Grid');
    const x = await page.evaluate(() => { const cx0 = makeCtx({ mode: 'new', pl: null, ids: [...state.order], name: 'X', root: '/Volumes/USB' }); state.forceStick = true; const cx = makeCtx({ mode: 'new', pl: null, ids: [...state.order], name: 'X', root: '/Volumes/USB' }), xml = buildXmlDoc(cx), err = selfCheckXml(xml, cx); state.forceStick = false; return { blocked: cx0.plans.length, err, locs: [...xml.matchAll(/Location="([^"]+)"/g)].map(m => m[1]) }; });
    eq(x.blocked, 0, 'ohne Bestätigung kein rekordbox-Export (Duplikat-Schutz)');
    eq([x.err, x.locs], [[], ['file://localhost/Volumes/USB/Deep/track02.mp3', 'file://localhost/Volumes/USB/Jaeger%20%26%20Soehne%20-%20Groove%20Eins.wav']], 'Export mit Pfad');
  } },
  { name: 'Vergleich mit rekordbox-Grid: Bericht und CSV', fn: async ({ page, url }) => {
    await loadGolden(page, url);
    await page.evaluate(() => beatCompare()); await page.waitForFunction(() => !BCMP.run && BCMP.rows.length === 3, null, { timeout: 60000 });
    const r = await page.evaluate(() => BCMP.rows.map(x => [x.err || '', Math.abs(x.ms) <= 5, x.down, Math.abs(x.dBpm) <= 0.02]));
    eq(r, [['', true, true, true], ['', true, true, true], ['', true, true, true]], 'eigene Erkennung = rekordbox-Grid (synthetisch exakt)');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-bc=csv]')]);
    const csv = fs.readFileSync(await dl.path(), 'utf8'); assert(csv.split('\r\n').length === 4 && csv.includes('Takt 1 richtig'), 'CSV');
  } },
];
