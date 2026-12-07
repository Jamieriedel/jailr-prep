// WAVR iPad-Spike: misst, ob die Capacitor-Hülle trägt (ADR-001). Nutzt den echten Kern (Stick-Adapter, Datenmodell, Speicher).
import { readRekordboxStick } from '../../../src/core/adapters/rekordbox-stick.js';
import * as M from '../../../src/core/model/index.js';
import { openStore } from '../../../src/platform/web/storage.js';
import { walkPlaylists } from '../../../src/core/model/index.js';
import { registerPlugin } from '@capacitor/core';

const $ = (s) => document.querySelector(s);
const out = [];
const log = (msg) => {
  out.push(msg); $('#log').textContent = out.join('\n'); console.log('[spike] ' + msg);
  if (__SPIKE_AUTO__) try { FA().writeResult({ text: out.join('\n') }).catch(() => {}); } catch (e) { /* ohne Hülle */ }
};
const ms = (t0) => Math.round(performance.now() - t0) + ' ms';
const FA = () => {
  const C = window.Capacitor;
  if (window.__FA) return window.__FA; // Test-Attrappe am Desktop
  if (!C) throw new Error('Keine Capacitor-Hülle: diese Seite läuft nur in der iPad-App.');
  return (FA.p ||= registerPlugin('FolderAccess'));
};
const b64 = (s) => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const read = async (path, offset, length) => b64((await FA().readFile({ path, offset, length })).data);
const step = (fn) => async () => { try { await fn(); } catch (e) { log('FEHLER: ' + (e && e.message ? e.message : e)); } };
let stick = null;

const actions = {
  pick: step(async () => { const r = await FA().pickFolder(); log(`Ordner gewählt: ${r.name}`); }),
  restore: step(async () => { const t0 = performance.now(); const r = await FA().restore(); log(`Gemerkter Ordner wieder offen: ${r.name}${r.stale ? ' (Lesezeichen erneuert)' : ''}, ${ms(t0)}`); }),
  stick: step(async () => {
    const t0 = performance.now();
    const pdb = await read('PIONEER/rekordbox/export.pdb');
    const t1 = performance.now();
    let anlz = 0;
    const { lib, issues } = await readRekordboxStick({
      pdb: pdb.buffer, volume: 'STICK',
      read: async (rel) => { try { const b = await read(rel.replace(/^\//, '')); anlz++; return b.buffer; } catch (e) { return null; } },
    });
    stick = lib;
    const pls = [...walkPlaylists(lib.playlists)];
    const cues = Object.values(lib.tracks).reduce((a, t) => a + t.cues.length, 0), grids = Object.values(lib.tracks).filter((t) => t.grid.length).length;
    log(`Stick gelesen: export.pdb ${(pdb.length / 1024) | 0} KB in ${Math.round(t1 - t0)} ms; ${lib.order.length} Tracks, ${pls.length} Playlists, ${pls.reduce((a, p) => a + p.node.trackIds.length, 0)} Einträge, ${anlz} ANLZ-Dateien, ${grids} mit Grid, ${cues} Cues; gesamt ${ms(t0)}`);
    log(`Prüfung: ${M.check(lib).length} Fehler, ${issues.length} Hinweise${issues.length ? ' (z. B. ' + issues[0] + ')' : ''}`);
    log('Stichprobe: ' + lib.order.slice(0, 3).map((id) => { const t = lib.tracks[id]; return `${t.artist} – ${t.title} (${t.cues.length} Cues, ${t.grid.length ? t.grid[0].bpm + ' BPM' : 'kein Grid'})`; }).join(' | '));
  }),
  big: step(async () => {
    if (!stick) throw new Error('Erst „Stick lesen“.');
    const t = Object.values(stick.tracks).sort((a, b) => b.files[0].size - a.files[0].size)[0], path = t.files[0].location.replace(/^\//, ''), size = t.files[0].size;
    const CH = 4 << 20, t0 = performance.now(); let n = 0;
    for (let o = 0; o < size; o += CH) n += (await read(path, o, CH)).length;
    const s = (performance.now() - t0) / 1000;
    log(`Größte Datei: ${t.title}, ${(n / 1048576).toFixed(1)} MB in 4-MB-Stücken in ${s.toFixed(2)} s = ${(n / 1048576 / s).toFixed(1)} MB/s`);
  }),
  play: step(async () => {
    if (!stick) throw new Error('Erst „Stick lesen“.');
    const all = Object.values(stick.tracks), t = all.find((x) => /\.mp3$/i.test(x.files[0].location)) || all[0];
    if (!t) throw new Error('Keine Audiodatei auf dem Stick.');
    const t0 = performance.now(), bytes = await read(t.files[0].location.replace(/^\//, ''));
    const t1 = performance.now();
    const ctx = new AudioContext(), buf = await ctx.decodeAudioData(bytes.buffer.slice(0));
    const t2 = performance.now();
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start(0, Math.min(60, buf.duration / 3));
    setTimeout(() => { src.stop(); ctx.close(); }, 8000);
    log(`${t.files[0].kind || 'Audio'} „${t.title}“: ${(bytes.length / 1048576).toFixed(1)} MB gelesen in ${Math.round(t1 - t0)} ms, dekodiert in ${Math.round(t2 - t1)} ms (${buf.duration.toFixed(0)} s, ${buf.sampleRate} Hz). Spielt jetzt 8 s – hörst du es?`);
  }),
  big10k: step(async () => {
    const t0 = performance.now(), lib = M.library({ source: { kind: 'jailr', name: 'synthetisch' } });
    for (let i = 0; i < 10000; i++) {
      M.addTrack(lib, {
        id: 'x' + i, title: 'Track ' + i, artist: 'Artist ' + (i % 700), duration: 300, bpm: 120 + (i % 20), rating: i % 6,
        files: [{ location: `/Contents/A/${i}.mp3`, path: `/Volumes/S/Contents/A/${i}.mp3`, size: 9e6 }],
        grid: [M.gridPoint({ t: 0.05, bpm: 128 })], cues: Array.from({ length: 8 }, (_, k) => M.cue({ slot: k, start: 10 + k * 30 })),
      });
    }
    const t1 = performance.now(), json = JSON.stringify(lib), t2 = performance.now();
    const st = openStore({ name: 'jailr-spike', version: 1, stores: ['library'] });
    await st.put('library', 'main', lib);
    const t3 = performance.now(); const back = await st.get('library', 'main'); const t4 = performance.now();
    log(`10.000 Tracks: bauen ${Math.round(t1 - t0)} ms, JSON ${(json.length / 1048576).toFixed(1)} MB in ${Math.round(t2 - t1)} ms, IndexedDB schreiben ${Math.round(t3 - t2)} ms, lesen ${Math.round(t4 - t3)} ms, Prüfung ${M.check(back).length} Fehler`);
  }),
  copy: step(async () => { await navigator.clipboard.writeText(out.join('\n')); log('(Ergebnis kopiert)'); }),
};

for (const [k, fn] of Object.entries(actions)) $(`[data-a="${k}"]`).addEventListener('click', fn);
log(`WAVR iPad-Spike · ${navigator.userAgent}`);

// Automatischer Lauf im Simulator (CI, SPIKE_AUTO=1 beim Bauen): Test-Stick aus den Dokumenten der App statt echtem Stick.
// Ordnerwahl und „Nach Neustart“ brauchen echte Hände und einen echten Stick, die bleiben für Jamie.
if (__SPIKE_AUTO__) {
  (async () => {
    await step(async () => { const r = await FA().useAppFolder({ name: 'JAILRSTICK' }); log(`Test-Stick: ${r.name}`); })();
    for (const a of ['stick', 'big', 'play', 'big10k']) await actions[a]();
    log('SPIKE-ENDE');
  })();
}
