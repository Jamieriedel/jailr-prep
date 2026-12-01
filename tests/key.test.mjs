// P2: eigene Key-Erkennung, Key-Wechsel, Abgleich mit rekordbox, Planer nutzt Ausstieg/Einstieg.
import { assert, eq } from './run.mjs';
import { open, genAudio, audioLib, addAudio, analyzeAll } from './helpers.mjs';
const KEYS = 'Am,C,Fm,G,Dbm,E,Bbm,F#,Ebm,D,Gm,Ab'.split(',');
export default [
  { name: '12 Tonarten (synthetisch): ≥ 9 exakt, Rest nur Parallel-/Quinttonart; Key-Wechsel erkannt; Hinweis bei Abweichung', fn: async ({ page, url }) => {
    const items = KEYS.map((k, i) => { const g = genAudio('key-' + k.replace('#', 's') + '.wav', ['--bpm', '124', '--key', k, '--seed', String(i + 20)]); return { file: g.file, bpm: 124, offset: 0.25, dur: g.truth.dur, title: k, key: k }; });
    const ch = genAudio('key-change.wav', ['--bpm', '124', '--key', 'Fm', '--key2', 'Bbm', '--seed', '40']);
    items.push({ file: ch.file, bpm: 124, offset: 0.25, dur: ch.truth.dur, title: 'wechsel', key: 'Fm' });
    items[1].key = 'F#'; // rekordbox says something else for "C"
    await open(page, url); await page.setInputFiles('#inXml', audioLib('keytest.xml', items)); await page.waitForFunction(n => state.tracks.size === n, items.length);
    await addAudio(page, items.map(x => x.file)); const st = await analyzeAll(page); assert(st.every(x => x.status === 'done'), 'Analyse');
    const r = await page.evaluate(() => [...state.tracks.values()].map(t => { const k = keyInfo(t), tk = parseKey(t.title === 'wechsel' ? 'Fm' : t.title); return { t: t.title, cam: k.cam, want: tk.n + tk.l, rel: parseKey(k.cam).n === tk.n || Math.abs(parseKey(k.cam).n - tk.n) % 11 === 1, ch: k.change, hint: hints(t).some(h => h.k === 'key') }; }));
    const ex = r.filter(x => x.t !== 'wechsel' && x.cam === x.want).length; console.log(`    Key exakt ${ex}/12, Fehler: ${r.filter(x => x.t !== 'wechsel' && x.cam !== x.want).map(x => x.t + '→' + x.cam).join(' ')}`);
    assert(ex >= 9, 'exakt ' + ex); assert(r.every(x => x.cam === x.want || x.rel), 'nur nahe Fehler');
    const w = r.find(x => x.t === 'wechsel'); assert(w.ch && parseInt(w.ch.cam) === 3 && parseInt(w.ch.from) === 4 && w.ch.at >= 48 && w.ch.at <= 60, 'Key-Wechsel Fm → Bbm (Familie 4 → 3): ' + JSON.stringify(w)); // major/minor of a run can still be the relative one, like single tracks
    assert(r.find(x => x.t === 'C').hint, 'Hinweis rekordbox ≠ JAILR');
    eq(await page.evaluate(() => { const a = [...state.tracks.values()].find(t => t.title === 'wechsel'), k = keyInfo(a); return [parseInt(k.entry), parseInt(k.exit)]; }), [4, 3], 'Einstieg/Ausstieg für den Planer');
    await page.evaluate(() => { state.focus = [...state.tracks.values()].find(t => t.title === 'wechsel').id; renderDetail(); });
    assert(/JAILR .*→/.test(await page.textContent('#dFacts')), 'Anzeige Key + Wechsel');
  } },
];
