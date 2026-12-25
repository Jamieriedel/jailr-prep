// @ts-nocheck
// Deck-Modus (Performance): zwei Decks im Stil moderner Club-Player, eigenes Design (keine Grafiken oder Layouts von Pioneer, Regel 5).
// Audio läuft sample-genau im Audio-Thread (src/workers/deck.worklet.js, Engine in src/core/play/engine.js): Keylock, Loops, Slip,
// Quantize, Scratch. Hier: Mixer (Auto-Gain, Trim, EQ, Filter, Fader, Crossfader), Kopfhörer-Vorhören (4 Kanäle oder Split),
// Beat-FX (Echo, Hall), Limiter, Aufnahme mit Trackliste (weiter in Set Master), Browser mit „Was passt“.
// Die App gibt ihre Helfer über initDecks() herein, dieses Modul greift nicht selbst auf state & Co. zu.
import { beatPos, beatTime, snapBeat, bpmAt, jumpBeats, loopBeats, syncRate, alignPhase, tempoPct, waveBands, heardPos } from '../core/play/deck.js';
import { wavFromChunks, cueSheet } from '../core/play/engine.js';
import { matchScore, shiftKey, keyFits } from '../core/play/match.js';
import { WAVE_COLORS, waveColors } from '../core/play/colors.js';
import { audioContext, loadWorklet, workletNode, outputChannels, setOutputChannels, outputDelay, keepAwake, download } from '../platform/index.js';
import DECK_WORKLET from 'virtual:deck-worklet';

let A = null; // Helfer der App
const JUMPS = [1, 2, 4, 8, 16, 32], RANGES = [0.06, 0.08, 0.16, 0.5], ZOOMS = [4, 8, 16, 32], FXB = [0.5, 0.75, 1, 2];
const PREF_KEY = 'jailr-decks';
const DK = { one: 1, disp: false, optOpen: false, on: false, zoom: 8, jump: 4, sel: null, xf: 0.5, raf: 0, ui: false, match: false, played: new Set(),
  q: true, ag: true, out: 'auto', cm: 0, lat: 0, wc: 'classic', fx: { type: 'echo', beats: 0.75, lvl: 0.5, on: false }, rec: null, last: null };
try { const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}'); for (const k of ['zoom', 'jump', 'q', 'ag', 'out', 'cm', 'lat', 'disp', 'wc']) if (k in p) DK[k] = p[k]; if (p.fx) Object.assign(DK.fx, p.fx, { on: false }); } catch (e) {}
let COL = waveColors(DK.wc); // Farben der Wellenform (lo/mi/hi), wählbar im Menü
const wcLegend = () => ['lo', 'mi', 'hi'].map((b, i) => `<span><i style="background:rgb(${COL[b].join(',')})"></i>${['Bass', 'Mitten', 'Höhen'][i]}</span>`).join('');
const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify({ zoom: DK.zoom, jump: DK.jump, q: DK.q, ag: DK.ag, out: DK.out, cm: DK.cm, lat: DK.lat, disp: !!DK.disp, wc: DK.wc, fx: { type: DK.fx.type, beats: DK.fx.beats, lvl: DK.fx.lvl } })); } catch (e) {} };
const mkDeck = (n) => ({ n, id: null, t: null, a: null, ct: null, buf: null, wave: null, ov: null, off: 0, rate: 1, bend: 0, range: 0.08, keylock: true, slip: false,
  tempo: 0.5, cue: 0, hold: false, loop: null, sync: false, on: false, rep: { p: 0, at: 0 }, cmdAt: 0, hAt: 0, vol: 1, trim: 0.5, eq: { hi: 0.5, mid: 0.5, low: 0.5 }, filt: 0.5, pfl: false,
  loading: false, bendT: 0, jogTouch: false, shift: false, playedFor: 0, recLogged: false, n2: null });
const D = [mkDeck(1), mkDeck(2)];
export const DECKS = D; // für Tests (window.DECKS) 
const G = { ready: null, node: null, rec: null }; // Audio-Graph
Object.defineProperty(D, 'dk', { value: DK }); // für Tests: window.DECKS.dk
for (const d of D) Object.defineProperty(d, 'at', { get: () => pos(d) }); // aktuelle Position (rekordbox-Zeit), auch für Tests
for (const d of D) Object.defineProperty(d, 'heard', { get: () => shown(d) }); // gehörte Position (Anzeige, mit Latenz-Ausgleich), für Tests

export function initDecks(deps) { A = deps; }
export const decksOn = () => DK.on;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ctx = () => audioContext();
const now = () => ctx().currentTime;
const send = (m) => G.node && G.node.port.postMessage(m);
const speed = (d) => d.rate * (1 + d.bend);

/* ---------- Audio-Graph ---------- */
function graph() {
  if (G.ready) return G.ready;
  G.ready = (async () => {
    await loadWorklet(DECK_WORKLET);
    const c = ctx(), gain = (v = 1) => { const g = c.createGain(); g.gain.value = v; return g; }, bq = (type, f, q) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; };
    G.node = workletNode('jailr-decks', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 2] });
    G.node.port.onmessage = (e) => report(e.data);
    G.master = gain(); G.cue = gain();
    for (const d of D) {
      const n = { ag: gain(), trim: gain(), lo: bq('lowshelf', 90), mid: bq('peaking', 1000, 0.7), hi: bq('highshelf', 9000), lp: bq('lowpass', 22000, 0.9), hp: bq('highpass', 10, 0.9), fader: gain(), xf: gain(), pfl: gain(0) };
      G.node.connect(n.ag, d.n - 1);
      n.ag.connect(n.trim); n.trim.connect(n.lo); n.lo.connect(n.mid); n.mid.connect(n.hi); n.hi.connect(n.lp); n.lp.connect(n.hp);
      n.hp.connect(n.fader); n.fader.connect(n.xf); n.xf.connect(G.master); n.hp.connect(n.pfl); n.pfl.connect(G.cue);
      d.nodes = n; mixApply(d);
    }
    // Beat-FX auf der Summe: Echo im Takt (mit Ausklang), Hall. Danach Limiter als Schutz.
    const fxOut = gain(); G.master.connect(fxOut);
    G.echoSend = gain(0); G.delay = c.createDelay(4); const fb = gain(0.45), fbLp = bq('lowpass', 5000); G.echoWet = gain(DK.fx.lvl);
    G.master.connect(G.echoSend); G.echoSend.connect(G.delay); G.delay.connect(fbLp); fbLp.connect(fb); fb.connect(G.delay); G.delay.connect(G.echoWet); G.echoWet.connect(fxOut);
    G.revSend = gain(0); const conv = c.createConvolver(); conv.buffer = impulse(c, 2.6); G.revWet = gain(DK.fx.lvl);
    G.master.connect(G.revSend); G.revSend.connect(conv); conv.connect(G.revWet); G.revWet.connect(fxOut);
    G.lim = c.createDynamicsCompressor(); G.lim.threshold.value = -1.5; G.lim.knee.value = 0; G.lim.ratio.value = 20; G.lim.attack.value = 0.002; G.lim.release.value = 0.12;
    fxOut.connect(G.lim); G.out = gain(); G.lim.connect(G.out);
    // Kopfhörer: Vorhören gemischt mit Master (Cue-Mix)
    G.cueA = gain(); G.cueB = gain(0); G.cueSum = gain(); G.cue.connect(G.cueA); G.out.connect(G.cueB); G.cueA.connect(G.cueSum); G.cueB.connect(G.cueSum);
    G.merge = c.createChannelMerger(4); G.merge.connect(c.destination);
    G.monoM = gain(); G.monoC = gain(); for (const g of [G.monoM, G.monoC]) { g.channelCount = 1; g.channelCountMode = 'explicit'; g.channelInterpretation = 'speakers'; }
    G.split2 = c.createChannelSplitter(2); G.splitC = c.createChannelSplitter(2);
    routing();
    G.rec = workletNode('jailr-rec', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] }); const mute = gain(0);
    G.out.connect(G.rec); G.rec.connect(mute); mute.connect(c.destination);
    G.rec.port.onmessage = (e) => { if (DK.rec) { DK.rec.chunks.push(e.data); DK.rec.frames += e.data.length / 2; } };
    fxApply();
  })();
  return G.ready;
}
function impulse(c, sec) { // Hall: abklingendes Rauschen, eigener Code
  const n = Math.round(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const x = b.getChannelData(ch); let s = 12345 + ch * 777; for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; x[i] = ((s / 0x7fffffff) * 2 - 1) * Math.pow(1 - i / n, 3); } }
  return b;
}
/** Ausgang: 4 Kanäle (Master 1/2, Kopfhörer 3/4, z. B. am Controller), Split (links Master, rechts Kopfhörer, mono) oder nur Master. */
export function outMode() { return DK.out === 'auto' ? (outputChannels() >= 4 ? 'quad' : 'off') : DK.out; }
function routing() {
  const m = outMode();
  for (const n of [G.out, G.cueSum, G.monoM, G.monoC, G.split2, G.splitC]) try { n.disconnect(); } catch (e) {}
  if (G.rec) G.out.connect(G.rec);
  G.out.connect(G.cueB);
  if (m === 'quad') { setOutputChannels(4); G.out.connect(G.split2); G.split2.connect(G.merge, 0, 0); G.split2.connect(G.merge, 1, 1); G.cueSum.connect(G.splitC); G.splitC.connect(G.merge, 0, 2); G.splitC.connect(G.merge, 1, 3); }
  else if (m === 'split') { setOutputChannels(2); G.out.connect(G.monoM); G.monoM.connect(G.merge, 0, 0); G.cueSum.connect(G.monoC); G.monoC.connect(G.merge, 0, 1); }
  else { setOutputChannels(2); G.out.connect(G.split2); G.split2.connect(G.merge, 0, 0); G.split2.connect(G.merge, 1, 1); }
  G.cueA.gain.value = 1 - DK.cm; G.cueB.gain.value = DK.cm;
}
const eqDb = (v) => (v <= 0.5 ? (v - 0.5) * 2 * 30 : (v - 0.5) * 2 * 6); // links −30 dB (fast weg), rechts +6 dB
// Eigene Gain-Korrektur des Tracks (t.manual.gain, im Prep-Detail gesetzt) hat Vorrang, sonst Auto-Gain aus der Analyse
const agDb = (d) => (Number.isFinite(d.t?.manual?.gain) ? d.t.manual.gain : DK.ag && d.a && Number.isFinite(d.a.lufs) ? Math.max(-12, Math.min(12, -9 - d.a.lufs)) : 0);
function mixApply(d) {
  const n = d.nodes; if (!n) return;
  const t = now(), set = (p, v) => p.setTargetAtTime(v, t, 0.012);
  set(n.ag.gain, Math.pow(10, agDb(d) / 20));
  set(n.trim.gain, Math.pow(10, ((d.trim - 0.5) * 2 * 12) / 20));
  set(n.lo.gain, eqDb(d.eq.low)); set(n.mid.gain, eqDb(d.eq.mid)); set(n.hi.gain, eqDb(d.eq.hi));
  const f = d.filt; // Mitte aus, links Tiefpass, rechts Hochpass
  set(n.lp.frequency, f < 0.48 ? 200 * Math.pow(100, f / 0.48) : 22000);
  set(n.hp.frequency, f > 0.52 ? 10 * Math.pow(400, (f - 0.52) / 0.48) : 10);
  set(n.fader.gain, Math.pow(d.vol, 1.6));
  const x = DK.xf, g = d.n === 1 ? (x <= 0.5 ? 1 : Math.cos((x - 0.5) * Math.PI)) : (x >= 0.5 ? 1 : Math.cos((0.5 - x) * Math.PI));
  set(n.xf.gain, g); set(n.pfl.gain, d.pfl ? 1 : 0);
}
const masterDeck = () => { const p = D.filter((d) => d.on && d.a); if (!p.length) return D.find((d) => d.a) || null; return p.sort((a, b) => b.vol - a.vol)[0]; };
function fxApply() {
  if (!G.echoSend) return;
  const t = now(), m = masterDeck(), beat = m ? 60 / (bpm(m) * speed(m) || 120) : 0.5;
  G.delay.delayTime.setTargetAtTime(Math.min(3.9, beat * DK.fx.beats), t, 0.05);
  G.echoSend.gain.setTargetAtTime(DK.fx.on && DK.fx.type === 'echo' ? 1 : 0, t, 0.01);
  G.revSend.gain.setTargetAtTime(DK.fx.on && DK.fx.type === 'reverb' ? 1 : 0, t, 0.01);
  G.echoWet.gain.setTargetAtTime(DK.fx.lvl, t, 0.02); G.revWet.gain.setTargetAtTime(DK.fx.lvl * 0.8, t, 0.02);
}

/* ---------- Position und Transport ---------- */
function report(m) {
  if (m.t !== 'pos') return;
  for (const d of D) {
    const i = d.n - 1; if (performance.now() - d.cmdAt < 120) continue; // Meldung kann älter sein als der letzte Befehl
    d.rep = { p: m.p[i], at: m.at };
    if (d.on !== m.on[i]) { d.on = m.on[i]; if (!d.on) { d.hold = false; awake(); } }
  }
}
/** Position in rekordbox-Zeit, aus der letzten Meldung des Audio-Threads hochgerechnet. */
function pos(d) {
  if (!d.buf) return 0;
  let p = d.rep.p + (d.on ? Math.max(0, now() - d.rep.at) * speed(d) : 0) - d.off;
  if (d.loop && d.on) { const [s, e] = d.loop; if (p > e) p = s + ((p - s) % (e - s)); }
  return Math.max(0, d.a ? Math.min(p, d.a.dur) : p);
}
const mark = (d) => { d.cmdAt = performance.now(); };
function setPos(d, p) { if (Math.abs(p - pos(d)) > 0.05) d.hAt = now(); d.rep = { p: p + d.off, at: now() }; mark(d); }
/** Ausgabe-Latenz in Sekunden: was der Browser meldet plus die eigene Korrektur (DK.lat, ms). Gilt für Decks und Vorschau. */
export const heardLag = () => Math.max(0, outputDelay() + (+DK.lat || 0) / 1000);
/** Position, die gerade aus der Box kommt (nur Anzeige). Nach Start oder Sprung höchstens so weit zurück, wie seitdem vergangen ist. */
function shown(d) {
  const p = pos(d); if (!d.on) return p;
  return Math.min(p, heardPos(p, Math.min(heardLag(), Math.max(0, now() - d.hAt)), speed(d), d.loop));
}
function play(d) { if (!d.buf || d.on) return; if (ctx().state === 'suspended') ctx().resume(); setPos(d, pos(d)); d.hAt = now(); d.on = true; mark(d); send({ t: 'on', d: d.n - 1, on: true }); started(d); awake(); }
function pause(d) { if (!d.on) return; setPos(d, pos(d)); d.on = false; mark(d); send({ t: 'on', d: d.n - 1, on: false }); awake(); }
function seek(d, p) { p = Math.max(0, Math.min(p, d.a ? d.a.dur - 0.05 : d.buf ? d.buf.duration : 0)); setPos(d, p); send({ t: 'jump', d: d.n - 1, p: p + d.off }); }
function setRate(d, r) { d.rate = r; setPos(d, pos(d)); send({ t: 'rate', d: d.n - 1, r }); fxApply(); }
function setBend(d, b) { d.bend = b; setPos(d, pos(d)); send({ t: 'bend', d: d.n - 1, b }); }
function sendLoop(d) { send({ t: 'loop', d: d.n - 1, l: d.loop ? [d.loop[0] + d.off, d.loop[1] + d.off] : null }); }
const awake = () => keepAwake(D.some((d) => d.on));
function started(d) { // Trackliste für die Aufnahme
  if (DK.rec && !d.recLogged && d.t) { d.recLogged = true; DK.rec.list.push({ at: DK.rec.frames / ctx().sampleRate, title: d.t.title, artist: d.t.artist || '' }); }
}

/* ---------- Aktionen (Touch, Maus, Controller) ---------- */
const other = (d) => D[2 - d.n];
const bpm = (d) => (d.a ? bpmAt(d.a, pos(d)) : d.t?.bpm || 0);
const beatLen = (d) => 60 / (bpm(d) || 120);
function syncTo(d, align = true) {
  const m = other(d);
  if (!d.a || !m.a) { if (align) A.toast('Sync braucht zwei geladene, analysierte Tracks.'); d.sync = false; return; }
  setRate(d, syncRate(bpm(m) * speed(m), bpm(d), d.range));
  if (align && m.on && d.on) seek(d, alignPhase(m.a, pos(m), d.a, pos(d)));
}
export async function loadDeck(n, id) {
  const d = D[n - 1], t = A.state.tracks.get(id);
  if (!t) return;
  if (d.on) { A.toast(`Deck ${n} läuft. Erst stoppen, dann laden.`); return; }
  if (!t.file) { A.toast('Keine Audiodatei verbunden', 1); return; }
  d.loading = true; d.t = t; d.id = id; render();
  try {
    const [buf] = await Promise.all([A.decodeFile(t.file, 0), graph()]);
    if (d.id !== id) return;
    d.buf = buf; d.a = t.analysis || null; d.off = A.offOf(t); d.ct = d.a ? A.cueTimes(t) : null;
    d.wave = waveBands(buf.getChannelData(0), buf.sampleRate, 150);
    d.ov = null; d.loop = null; d.sync = false; d.hold = false; d.bend = 0; d.playedFor = 0; d.recLogged = false;
    const ch = []; for (let i = 0; i < Math.min(2, buf.numberOfChannels); i++) ch.push(buf.getChannelData(i).slice());
    send({ t: 'load', d: n - 1, ch }); send({ t: 'keylock', d: n - 1, on: d.keylock }); send({ t: 'slip', d: n - 1, on: d.slip });
    d.cue = d.ct ? d.ct.A ?? 0 : d.a ? d.a.db[0] : 0; seek(d, d.cue); setRate(d, 1 + (d.tempo - 0.5) * 2 * d.range); mixApply(d);
  } catch (e) { A.toast(e.message || 'Laden fehlgeschlagen', 1); d.t = d.id = null; d.buf = null; }
  d.loading = false; render();
}
function cueDown(d) {
  if (!d.buf) return;
  if (d.on && !d.hold) { pause(d); seek(d, d.cue); return; }
  if (Math.abs(pos(d) - d.cue) < 0.03) { d.hold = true; play(d); return; }
  d.cue = d.a && DK.q ? snapBeat(d.a, pos(d)) : pos(d); seek(d, d.cue);
}
function cueUp(d) { if (d.hold) { d.hold = false; pause(d); seek(d, d.cue); } }
function playBtn(d) { if (!d.buf) return; if (d.hold) { d.hold = false; return; } d.on ? pause(d) : play(d); }
function pad(d, k) {
  if (!d.buf) { A.toast('Erst einen Track laden.'); return; }
  if (!d.ct) { A.toast('Ohne Analyse keine Hot Cues. Den Track erst analysieren.'); return; }
  const at = d.ct[k];
  if (at == null || d.shift) { // freies Pad (oder Shift): Hot Cue hier setzen
    const p = DK.q ? snapBeat(d.a, pos(d)) : pos(d);
    A.setCue(d.t, k, p); d.ct = A.cueTimes(d.t); d.ov = null; padsRefresh(d);
    A.toast(`Hot Cue ${A.LBL[k]} gesetzt`); return;
  }
  d.loop = A.HLC.includes(k) && d.ct[k + 'e'] != null ? [at, d.ct[k + 'e']] : null; sendLoop(d);
  if (d.on && DK.q && d.a) { // Quantize: Sprung behält die Phase im Beat, das Deck bleibt im Takt
    const q = Math.floor(beatPos(d.a, pos(d))), t0 = beatTime(d.a, q);
    send({ t: 'jumpPhase', d: d.n - 1, at: at + d.off, t0: t0 + d.off, beat: beatLen(d) }); setPos(d, at + (pos(d) - t0));
  } else { seek(d, at); play(d); }
}
function padsRefresh(d) { const el = $(`.dk[data-d="${d.n}"]`); if (!el) return; for (const b of $$('[data-pad]', el)) b.toggleAttribute('data-empty', !(d.ct && d.ct[b.dataset.pad] != null)); }
function jump(d, n) {
  if (!d.a) return; const p = pos(d), np = jumpBeats(d.a, p, n), dt = np - p;
  if (d.loop) { d.loop = d.loop.map((x) => x + dt); sendLoop(d); }
  setPos(d, np); send({ t: 'jumpRel', d: d.n - 1, s: dt });
}
const loopLen = (d) => (d.loop && d.a ? Math.round(beatPos(d.a, d.loop[1]) - beatPos(d.a, d.loop[0])) : 0);
function loop(d, n) {
  if (!d.a) { A.toast('Loops brauchen das Beatgrid aus der Analyse.'); return; }
  const p = pos(d);
  if (!n || loopLen(d) === n) d.loop = null;
  else if (DK.q) d.loop = loopBeats(d.a, p, n);
  else d.loop = [p, beatTime(d.a, beatPos(d.a, p) + n)];
  sendLoop(d);
}
function tempoSet(d, v) { d.tempo = v; if (!d.sync) setRate(d, 1 + (v - 0.5) * 2 * d.range); }
function jog(d, steps) {
  if (!d.buf) return;
  if (!d.on) { const dt = steps * 0.012; setPos(d, pos(d) + dt); send({ t: 'jumpRel', d: d.n - 1, s: dt }); return; } // stehend: suchen
  clearTimeout(d.bendT);
  if (d.jogTouch) { setBend(d, -1 + (steps * 0.08) / d.rate); d.bendT = setTimeout(() => setBend(d, -1), 35); return; } // Scratch
  setBend(d, Math.max(-0.3, Math.min(0.3, steps * 0.01))); d.bendT = setTimeout(() => setBend(d, 0), 90); // Pitch Bend
}
function jogTouch(d, on) { d.jogTouch = on; if (!d.on) return; clearTimeout(d.bendT); setBend(d, on ? -1 : 0); }
function toggle(d, k) {
  d[k] = !d[k];
  if (k === 'keylock') send({ t: 'keylock', d: d.n - 1, on: d.keylock });
  if (k === 'slip') send({ t: 'slip', d: d.n - 1, on: d.slip });
  if (k === 'pfl') mixApply(d);
  if (k === 'sync' && d.sync) syncTo(d);
}

/** Lampen am Controller: Aktion → an/aus. Außerhalb des Deck-Modus alles aus. Cue leuchtet, solange das Deck am Cue-Punkt steht. */
export function deckLeds() {
  const o = {};
  if (!DK.on) return o;
  for (const d of D) {
    const p = `d${d.n}.`;
    o[p + 'play'] = !!d.on;
    o[p + 'cue'] = !!(d.buf && (d.hold || (!d.on && Math.abs(pos(d) - d.cue) < 0.02)));
    o[p + 'sync'] = !!d.sync;
    o[p + 'pfl'] = !!d.pfl;
    for (let i = 1; i <= 8; i++) o[p + 'hc' + i] = !!(d.ct && d.ct[A.MK[i - 1]] != null);
  }
  return o;
}

/** Controller-Aktion im Deck-Modus. true = erledigt. */
export function deckAction(e) {
  if (!DK.on) return false;
  const m = /^d([12])\.(.+)$/.exec(e.a), press = e.ctl.k === 'btn' && e.v === true, rel = e.ctl.k === 'btn' && e.v === false;
  if (e.a === 'xf') { DK.xf = e.v; D.forEach(mixApply); return true; }
  if (e.a === 'browse') { browse(e.v); return true; }
  if (e.a === 'browse.push') { if (press && DK.sel) loadDeck(D[0].on && !D[1].on ? 2 : 1, DK.sel); return true; }
  if (!m) return false;
  const d = D[+m[1] - 1], act = m[2];
  if (act === 'cue') { press ? cueDown(d) : rel && cueUp(d); return true; }
  if (act === 'shift') { d.shift = e.v === true; return true; }
  if (act === 'jogtouch') { jogTouch(d, e.v === true); return true; }
  if (act === 'jog') { jog(d, e.v); return true; }
  if (act === 'tempo') { tempoSet(d, 1 - e.v); return true; } // Fader oben = langsamer, wie am Club-Player
  if (act === 'vol') { d.vol = e.v; mixApply(d); return true; }
  if (act === 'trim') { d.trim = e.v; mixApply(d); return true; }
  if (act === 'filter') { d.filt = e.v; mixApply(d); return true; }
  if (act === 'hi' || act === 'mid' || act === 'low') { d.eq[act] = e.v; mixApply(d); return true; }
  if (!press) return true;
  if (act === 'play') playBtn(d);
  else if (act === 'sync') toggle(d, d.shift ? 'keylock' : 'sync');
  else if (act === 'pfl') toggle(d, 'pfl');
  else if (act === 'load') { if (DK.sel) loadDeck(d.n, DK.sel); }
  else { const h = /^hc([1-8])$/.exec(act); if (h) pad(d, A.MK[+h[1] - 1]); }
  return true;
}

/* ---------- Aufnahme ---------- */
async function recToggle() {
  await graph();
  if (!DK.rec) {
    if (ctx().state === 'suspended') await ctx().resume();
    DK.rec = { chunks: [], frames: 0, list: [], start: Date.now() }; for (const d of D) d.recLogged = false; for (const d of D) if (d.on) started(d);
    G.rec.port.postMessage({ on: true }); DK.recDone = null; render(); return;
  }
  G.rec.port.postMessage({ on: false });
  await new Promise((r) => setTimeout(r, 120));
  const r = DK.rec; DK.rec = null;
  const name = `WAVR Mix ${A.today()}.wav`, wav = wavFromChunks(r.chunks, ctx().sampleRate);
  DK.recDone = { wav: new File([wav], name, { type: 'audio/wav' }), cue: new File([cueSheet(name, r.list)], name.replace(/\.wav$/, '.cue'), { type: 'text/plain' }), n: r.list.length, sec: r.frames / ctx().sampleRate };
  render();
}

/* ---------- Browser ---------- */
function ref() { const m = masterDeck(); return m && m.t ? m : null; }
/** Key des laufenden Tracks, so wie er gerade klingt (ohne Keylock mit dem Tempo verschoben). Danach leuchten passende Tracks grün. */
function refKey() { const r = ref(); return r && r.t.key ? (r.keylock ? r.t.key : shiftKey(r.t.key, speed(r))) : null; }
function list() {
  const l = A.state.view.map((id) => A.state.tracks.get(id)).filter(Boolean);
  const r = ref(); if (!DK.match || !r) return l.map((t) => ({ t }));
  const cur = { key: r.keylock ? r.t.key : shiftKey(r.t.key, speed(r)), bpm: bpm(r) * speed(r), energy: A.energyOf(r.t) };
  return l.filter((t) => t.id !== r.t.id).map((t) => ({ t, m: matchScore(cur, { key: t.key, bpm: t.bpm, energy: A.energyOf(t) }) })).sort((a, b) => b.m.score - a.m.score);
}
function browse(n) {
  const l = list(); if (!l.length) return;
  let i = l.findIndex((x) => x.t.id === DK.sel); i = Math.max(0, Math.min(l.length - 1, (i < 0 ? -1 : i) + Math.sign(n) * Math.min(4, Math.abs(n) || 1)));
  DK.sel = l[i].t.id; renderBrowser(); const r = $(`#dkList [data-id="${CSS.escape(DK.sel)}"]`); if (r) r.scrollIntoView({ block: 'nearest' });
}

/* ---------- Darstellung ---------- */
const kc = (t, k) => { k = k || (t && t.key); return k ? `<span class="kc" style="--h:${(k.n - 1) * 30}">${k.n}${k.l}</span>` : ''; };
const tg = (on, attr, label, title) => `<button class="tb sm ${on ? 'on' : ''}" ${attr} title="${title}">${label}</button>`;
function deckHtml(d) {
  const t = d.t, e = A.esc;
  return `<div class="dk" data-d="${d.n}">
  <div class="ps" aria-label="Bildschirm Deck ${d.n}">
    <div class="psother" aria-label="Partner-Deck"><span class="pson">${3 - d.n}</span><canvas class="pso"></canvas><span class="psot"></span></div>
    <div class="psh">${t && A.art ? A.art(t) : `<span class="art psart"></span>`}<div class="pst"><b>${t ? e(t.title) : 'Kein Track'}</b><span>${t ? e(t.artist || '') : 'Im Browser auf „' + d.n + '“ tippen'}</span></div><div class="psbars" aria-label="Takte bis zum nächsten Cue"><small class="psbn"></small><b class="psbv">--.-</b><small>Takte</small></div></div>
    <div class="psph" aria-hidden="true" title="Beat im Takt, Strich = Beat des anderen Decks"><i></i><i></i><i></i><i></i><u></u></div>
    <div class="pswv"><canvas class="psw" aria-label="Wellenform Deck ${d.n}"></canvas></div>
    <div class="psovw"><div class="psletters"></div><canvas class="psov" aria-label="Übersicht Deck ${d.n}, tippen zum Springen"></canvas></div>
    <div class="psnum"><div class="psdeck"><small>Deck</small><b>${d.n}</b></div><div class="pstime"><small>Rest</small><b class="psrem">–</b><span class="psel"></span></div><div class="pstempo"><small class="psrng"></small><b class="pspct">–</b><span class="psmt"></span></div><div class="psbpm"><small class="psbl">BPM</small><b class="psb">–</b></div><div class="pskeyw"><small>Key</small><span class="pskey"></span><span class="psmk"></span></div></div>
  </div>
  <div class="dkh"><span class="dkn">${d.n}</span><div class="dkt"><b>${t ? e(t.title) : 'Kein Track'}</b><span>${t ? e(t.artist || '') : `<button class="btn sm dkload" data-goto-br>Track laden ↓</button>`}</span></div><span class="dkkey">${kc(t)}</span></div>
  <div class="dknum"><div><small>Restzeit</small><b class="dkrem">–</b><span class="dkel"></span></div><div class="dkbeat" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="dkbpm"><small>BPM</small><b class="dkb">–</b><span class="dkp"></span></div></div>
  <canvas class="dkov" aria-label="Übersicht von Deck ${d.n}, tippen zum Springen"></canvas>
  <div class="dkpads">${A.MK.slice(0, 8).map((k) => `<button class="pad" data-pad="${k}" style="--c:${A.CUE[k].col}" ${d.ct && d.ct[k] != null ? '' : 'data-empty'} title="Leeres Pad: Hot Cue hier setzen">${A.LBL[k]}</button>`).join('')}</div>
  <div class="dktr"><button class="tb cue" data-cue aria-label="Cue">CUE</button><button class="tb play" data-play aria-label="Play/Pause"><svg viewBox="0 0 24 24"><path d="M5 5v14l9-7z"/><path d="M16 5h2.5v14H16zM20.5 5H23v14h-2.5z"/></svg></button>
    <div class="dkctl"><div class="seg2"><button data-jump="-1" aria-label="Zurück springen">◀︎</button><select data-jsel aria-label="Sprungweite">${JUMPS.map((j) => `<option ${j === DK.jump ? 'selected' : ''} value="${j}">${j}</option>`).join('')}</select><button data-jump="1" aria-label="Vor springen">▶︎</button></div>
    <div class="seg2"><button data-loop="4">Loop 4</button><button data-loop="8">8</button><button data-loop="16">16</button><button data-loop="0" aria-label="Loop aus">Exit</button></div>
    ${tg(d.sync, 'data-tg="sync"', 'SYNC', 'Tempo und Takt ans andere Deck')}${tg(d.keylock, 'data-tg="keylock"', 'KEY', 'Keylock: Tonhöhe bleibt beim Tempo-Ändern')}${tg(d.slip, 'data-tg="slip"', 'SLIP', 'Slip: nach Loop oder Scratch läuft der Track weiter, als wäre nichts gewesen')}</div></div>
  <div class="dktempo"><select data-range aria-label="Tempo-Bereich">${RANGES.map((r) => `<option ${r === d.range ? 'selected' : ''} value="${r}">±${Math.round(r * 100)} %</option>`).join('')}</select><input type="range" min="0" max="1" step="0.001" value="${d.tempo}" data-tempo aria-label="Tempo Deck ${d.n}"><button class="lnk" data-t0>0 %</button></div>
</div>`;
}
function mixHtml() {
  const ch = (d) => `<div class="mxch"><span class="mxag" data-ag="${d.n}"></span>${['hi', 'mid', 'low'].map((k) => `<label>${k === 'hi' ? 'Hi' : k === 'mid' ? 'Mid' : 'Low'}<input type="range" min="0" max="1" step="0.01" value="${d.eq[k]}" data-eq="${d.n}:${k}"></label>`).join('')}<label>Filter<input type="range" min="0" max="1" step="0.01" value="${d.filt}" data-flt="${d.n}"></label><button class="pfl ${d.pfl ? 'on' : ''}" data-pfl="${d.n}" aria-label="Kopfhörer Deck ${d.n}" title="Im Kopfhörer vorhören"><svg viewBox="0 0 24 24"><path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="5" height="7" rx="1.5"/><rect x="16" y="14" width="5" height="7" rx="1.5"/></svg></button><input class="vf" type="range" min="0" max="1" step="0.01" value="${d.vol}" data-vol="${d.n}" aria-label="Kanal ${d.n}"></div>`;
  const fx = DK.fx;
  return `<div class="dkmix"><div class="mxchs">${ch(D[0])}${ch(D[1])}</div><input type="range" min="0" max="1" step="0.01" value="${DK.xf}" data-xf aria-label="Crossfader"><small>Crossfader</small>
  <div class="mxfx"><select data-fxt aria-label="Effekt"><option value="echo" ${fx.type === 'echo' ? 'selected' : ''}>Echo</option><option value="reverb" ${fx.type === 'reverb' ? 'selected' : ''}>Hall</option></select><select data-fxb aria-label="Beats">${FXB.map((b) => `<option value="${b}" ${b === fx.beats ? 'selected' : ''}>${b === 0.5 ? '½' : b === 0.75 ? '¾' : b} Beat</option>`).join('')}</select><input type="range" min="0" max="1" step="0.01" value="${fx.lvl}" data-fxl aria-label="Effekt-Anteil"><button class="tb sm ${fx.on ? 'on' : ''}" data-fxon>FX</button></div></div>`;
}
function topHtml() {
  const r = DK.rec, rd = DK.recDone, om = outMode();
  return `<div class="dkbar">
  <details class="dkmodes"><summary class="tb sm" title="Modus wechseln" aria-label="Modus wechseln"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></summary><div class="dkmpop">${[['prep', 'Prep'], ['decks', 'Performance'], ['export', 'Export'], ['master', 'Master']].map(([v, l]) => `<button class="btn ghost ${v === 'decks' ? 'on' : ''}" data-mode-go="${v}">${l}</button>`).join('')}</div></details>
  <div class="seg2 dkone" role="group" aria-label="Deck zeigen">${[1, 2].map((n) => `<button data-one="${n}" class="${DK.one === n ? 'on' : ''}" aria-pressed="${DK.one === n}" aria-label="Deck ${n} zeigen">${n}</button>`).join('')}</div>
  <button class="tb sm ${DK.disp ? 'on' : ''}" data-disp aria-pressed="${!!DK.disp}" title="Anzeige: nur Wellenform, Zeit, Tempo, Key und Cues, groß. Bedienen über den Controller.">Anzeige</button>
  <button class="tb sm ${DK.q ? 'on' : ''}" data-q title="Quantize: Cues, Loops und Sprünge rasten auf den Beat ein">Q</button>
  <details class="dkopt" ${DK.optOpen ? 'open' : ''}><summary class="tb sm" title="Lautstärke, Kopfhörer, Latenz und Wellenform-Farben">Optionen <span aria-hidden="true">▾</span></summary><div class="dkpop">
  <div class="dkprow"><div><b>Auto-Gain</b><small>Alle Tracks gleich laut, aus der Analyse. Eine eigene Gain-Korrektur am Track hat Vorrang.</small></div><button class="tb sm ${DK.ag ? 'on' : ''}" data-agt title="Auto-Gain: alle Tracks gleich laut (aus der Analyse)">${DK.ag ? 'An' : 'Aus'}</button></div>
  <label class="dkout">Kopfhörer <select data-out><option value="auto" ${DK.out === 'auto' ? 'selected' : ''}>Automatisch (${outputChannels() >= 4 ? '4 Kanäle erkannt' : 'Stereo'})</option><option value="split" ${DK.out === 'split' ? 'selected' : ''}>Split: links Master, rechts Kopfhörer</option><option value="off" ${DK.out === 'off' ? 'selected' : ''}>Aus (nur Master)</option></select></label>
  <label class="dkout">Cue-Mix <input type="range" min="0" max="1" step="0.05" value="${DK.cm}" data-cm aria-label="Kopfhörer: Vorhören bis Master" ${om === 'off' ? 'disabled' : ''}></label>
  <label class="dkout" title="Ausgleich für die Verzögerung bis zur Box (z. B. Bluetooth): Wellenform und Zeit laufen mit dem Ton. Der Browser meldet ${Math.round(outputDelay() * 1000)} ms, hier kommt deine Korrektur dazu.">Latenz ${Math.round(outputDelay() * 1000)} ms + <input type="number" min="-100" max="500" step="5" value="${DK.lat}" data-lat aria-label="Latenz-Korrektur in Millisekunden"> ms</label>
  <small class="dkphint">Latenz nur ändern, wenn Bild und Ton auseinanderlaufen, z. B. mit Bluetooth-Box.</small>
  <label class="dkout" title="Farben für Bass, Mitten und Höhen. „Farbenblind“ ist bei Rot-Grün-Schwäche gut zu unterscheiden, „Einfarbig“ geht nur über die Helligkeit.">Wellenform <select data-wc>${Object.entries(WAVE_COLORS).map(([id, p]) => `<option value="${id}" ${DK.wc === id ? 'selected' : ''}>${p.name}</option>`).join('')}</select></label>
  <div class="dkwcl" aria-hidden="true">${wcLegend()}</div></div></details>
  <span class="sp"></span>
  ${rd ? `<span class="pnote">Aufnahme: ${rd.sec < 60 ? Math.round(rd.sec) + ' s' : Math.round(rd.sec / 60) + ' min'}, ${rd.n} Tracks${rd.sec < 5 ? ', zu kurz für Set Master' : ''}</span>${rd.sec < 5 ? '' : '<button class="btn sm" data-rec-sm>In Set Master öffnen</button>'}<button class="btn sm ghost" data-rec-dl>Speichern</button>` : ''}
  <button class="tb sm rec ${r ? 'on' : ''}" data-rec title="Mix aufnehmen (WAV mit Trackliste)">● ${r ? '<span class="dkrt">0:00</span>' : 'REC'}</button></div>`;
}
function showOne(n) { // welches Deck am Handy hochkant groß zu sehen ist
  DK.one = n === 2 ? 2 : 1; const s = $('#decks'); if (!s) return; s.dataset.show = DK.one;
  for (const b of $$('[data-one]', s)) { const x = +b.dataset.one === DK.one; b.classList.toggle('on', x); b.setAttribute('aria-pressed', x); }
}
function renderBrowser() {
  const el = $('#dkList'); if (!el) return; const e = A.esc;
  if (!DK.sel || !A.state.tracks.has(DK.sel)) DK.sel = A.state.focus || A.state.view[0] || null;
  const r = ref(), rk = refKey(); DK.rk = rk ? rk.n + rk.l : '';
  el.innerHTML = list().map(({ t, m }) => `<div class="dkr ${t.id === DK.sel ? 'sel' : ''} ${rk && keyFits(rk, t.key) ? 'kf' : ''} ${D.some((d) => d.id === t.id) ? 'ld' : ''} ${DK.played.has(t.id) ? 'pl' : ''}" data-id="${e(t.id)}"><span class="ti"><b>${DK.played.has(t.id) ? '✓ ' : ''}${e(t.title)}</b><span>${e(t.artist || '')}${m ? ` · <span class="why">${m.key ? e(m.key.name) : 'Key reibt'}${m.gap != null ? `, ${m.gap > 0 ? '+' : ''}${m.gap.toFixed(1)} %` : ''}</span>` : ''}</span></span>${m ? `<span class="sc" style="--s:${m.score}">${m.score}</span>` : '<span></span>'}${kc(t)}<span class="bp">${t.bpm ? t.bpm.toFixed(1) : '–'}</span><span class="en">${t.analysis ? '' : '<i>nicht analysiert</i>'}</span><button class="btn sm" data-ld="1" aria-label="Auf Deck 1">1</button><button class="btn sm" data-ld="2" aria-label="Auf Deck 2">2</button></div>`).join('') || '<p class="pnote">Keine Tracks in dieser Playlist.</p>';
  const h = $('#dkMatch'); if (h) { h.classList.toggle('on', DK.match); h.textContent = DK.match && r ? `Passend zu Deck ${r.n}` : 'Was passt?'; }
}
export function render() {
  const s = $('#decks'); if (!s || !DK.on) return;
  s.classList.toggle('disp', !!DK.disp); s.dataset.show = DK.one;
  s.innerHTML = `${topHtml()}<div class="dkwaves"><canvas id="dkZoom" aria-label="Waveforms beider Decks"></canvas><div class="dkzoom"><button data-zoom="-1" aria-label="Weiter weg">−</button><button data-zoom="1" aria-label="Näher ran">+</button></div></div>
  <div class="dkrow">${deckHtml(D[0])}${mixHtml()}${deckHtml(D[1])}</div>
  <div class="dkbr"><div class="dkbrh"><b>Browser</b><button class="tb sm" id="dkMatch" data-match title="Nach Key, Tempo und Energie zum laufenden Track sortieren">Was passt?</button><span class="pnote">${A.esc(A.plName())} · Browser-Knopf am Controller wählt, Laden legt auf das Deck</span></div><div id="dkList"></div></div>`;
  renderBrowser(); D.forEach((d) => { d.ov = null; }); draw();
}
export function showDecks(on) {
  DK.on = on; cancelAnimationFrame(DK.raf);
  if (!on) return;
  if (!DK.ui) { DK.ui = true; bindUi(); }
  graph().catch((e) => A.toast('Audio-Engine startet nicht: ' + e.message, 1));
  render(); let last = performance.now();
  const loopF = () => { if (!DK.on) return; const t = performance.now(); tick((t - last) / 1000); last = t; draw(); DK.raf = requestAnimationFrame(loopF); }; loopF();
}
function tick(dt) { // Verlauf (gespielt nach 30 s), Sync folgt, FX-Tempo, Aufnahmezeit
  for (const d of D) {
    if (d.on && d.t) { d.playedFor += dt; if (d.playedFor > 30 && !DK.played.has(d.t.id)) { DK.played.add(d.t.id); renderBrowser(); } }
    if (d.sync && other(d).on && d.a && other(d).a && Math.abs(d.rate - syncRate(bpm(other(d)) * speed(other(d)), bpm(d), d.range)) > 1e-4) syncTo(d, false);
  }
  { const rk = refKey(); if ((rk ? rk.n + rk.l : '') !== DK.rk) renderBrowser(); } // anderer Track oder Tonhöhe: grüne Markierung nachziehen
  if (DK.fx.on) fxApply();
  const rt = $('.dkrt'); if (rt && DK.rec) { const s = DK.rec.frames / ctx().sampleRate; rt.textContent = `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; }
}

function fit(cv) {
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); return { c, w: r.width, h: r.height };
}
const rgb = (v, a) => `rgba(${v[0]},${v[1]},${v[2]},${a})`;
/** Mitlaufende Waveform einer Spur: Abspielposition in der Mitte, Beat-Raster, Cues, Loop. */
function lane(c, d, y, w, h, big, mini) {
  c.fillStyle = big ? '#000' : A.TH.surface; c.fillRect(0, y, w, h);
  const mid = y + h / 2, W = DK.zoom, p = shown(d), t0 = p - W / 2, px = w / W;
  if (!d.wave) { if (mini) return; c.fillStyle = A.TH.dim; c.font = '13px "Space Grotesk",sans-serif'; c.textAlign = 'center'; c.fillText(d.loading ? `Deck ${d.n} lädt …` : (w < 560 ? `Deck ${d.n} leer` : `Deck ${d.n} ist leer · Track im Browser auf „${d.n}“ tippen`), w / 2, mid + 4); c.textAlign = 'left'; return; }
  if (d.loop) { c.fillStyle = big ? 'rgba(255,170,40,.22)' : 'rgba(61,155,255,.16)'; c.fillRect((d.loop[0] - t0) * px, y, (d.loop[1] - d.loop[0]) * px, h); }
  for (const z of mixZones(d)) { c.fillStyle = z.fill; c.fillRect((z.a - t0) * px, y, (z.b - z.a) * px, h); }
  const wv = d.wave, pps = wv.pps, hh = h / 2 - 3;
  for (let x = 0; x < w; x++) {
    const a = Math.floor((t0 + x / px + d.off) * pps), b = Math.max(a + 1, Math.floor((t0 + (x + 1) / px + d.off) * pps));
    if (b <= 0 || a >= wv.lo.length) continue;
    let lo = 0, mi = 0, hi = 0; for (let i = Math.max(0, a); i < Math.min(b, wv.lo.length); i++) { if (wv.lo[i] > lo) lo = wv.lo[i]; if (wv.mi[i] > mi) mi = wv.mi[i]; if (wv.hi[i] > hi) hi = wv.hi[i]; }
    const past = x < w / 2 ? 0.55 : 1;
    c.fillStyle = rgb(COL.lo, 0.95 * past); const l = (lo / 255) * hh; c.fillRect(x, mid - l, 1, 2 * l);
    c.fillStyle = rgb(COL.mi, 0.85 * past); const m = (mi / 255) * hh * 0.9; c.fillRect(x, mid - m, 1, 2 * m);
    c.fillStyle = rgb(COL.hi, 0.8 * past); const s = (hi / 255) * hh * 0.7; c.fillRect(x, mid - s, 1, 2 * s);
  }
  if (d.a) { // Beat-Raster: kurze Striche oben und unten, Takt-Anfänge kräftiger
    const q0 = Math.ceil(beatPos(d.a, t0)), q1 = beatPos(d.a, t0 + W);
    for (let q = q0; q <= q1; q++) { const x = Math.round((beatTime(d.a, q) - t0) * px), bar = ((q % 4) + 4) % 4 === 0; c.fillStyle = bar ? 'rgba(240,68,58,.9)' : 'rgba(233,232,228,.45)'; const L = bar ? 10 : 6; c.fillRect(x, y, 1, L); c.fillRect(x, y + h - L, 1, L); }
  }
  if (d.ct) for (const k of A.MK.slice(0, 8)) { const at = d.ct[k]; if (at == null || at < t0 || at > t0 + W) continue; const x = Math.round((at - t0) * px); c.fillStyle = A.CUE[k].col; c.fillRect(x, y, 2, h); c.fillRect(x, y, 14, 13); c.fillStyle = '#0B0C0E'; c.font = 'bold 10px "Space Grotesk",sans-serif'; c.fillText(A.LBL[k], x + 3, y + 10); }
  { const x = Math.round((d.cue - t0) * px); if (x >= 0 && x <= w) { c.fillStyle = '#FF9A1F'; c.beginPath(); c.moveTo(x - 6, y + h); c.lineTo(x + 6, y + h); c.lineTo(x, y + h - 8); c.fill(); } }
  c.fillStyle = '#fff'; c.fillRect(Math.round(w / 2) - 1, y, 2, h);
  if (!big) { c.fillStyle = A.TH.dim; c.font = '11px "Space Grotesk",sans-serif'; c.fillText(String(d.n), 6, y + 14); }
}
function overview(d, cv) {
  const { c, w, h } = fit(cv); if (!w) return;
  if (!d.wave) { c.clearRect(0, 0, w, h); return; }
  if (!d.ov || d.ovW !== cv.width || d.ovFor !== cv) { d.ovFor = cv; // einmal pro Track zeichnen, danach nur noch Abspielposition darüber
    const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height; const oc = o.getContext('2d'), dpr = cv.width / w; oc.setTransform(dpr, 0, 0, dpr, 0, 0);
    const wv = d.wave, n = wv.lo.length, mid = h / 2, dur = d.a ? d.a.dur : d.buf.duration;
    for (let x = 0; x < w; x++) { const a = Math.floor(((x / w) * dur + d.off) * wv.pps), b = Math.floor((((x + 1) / w) * dur + d.off) * wv.pps); let lo = 0, mi = 0, hi = 0; for (let i = Math.max(0, a); i < Math.min(b, n); i++) { lo = Math.max(lo, wv.lo[i]); mi = Math.max(mi, wv.mi[i]); hi = Math.max(hi, wv.hi[i]); }
      oc.fillStyle = rgb(COL.lo, 0.9); oc.fillRect(x, mid - (lo / 255) * mid, 1, (2 * lo / 255) * mid); oc.fillStyle = rgb(COL.mi, 0.8); oc.fillRect(x, mid - (mi / 255) * mid * 0.85, 1, (2 * mi / 255) * mid * 0.85); oc.fillStyle = rgb(COL.hi, 0.75); oc.fillRect(x, mid - (hi / 255) * mid * 0.6, 1, (2 * hi / 255) * mid * 0.6); }
    for (const z of mixZones(d)) { oc.fillStyle = z.fill; oc.fillRect((z.a / dur) * w, 0, ((z.b - z.a) / dur) * w, h); }
    if (d.ct) for (const k of A.MK.slice(0, 8)) if (d.ct[k] != null) { oc.fillStyle = A.CUE[k].col; oc.fillRect(Math.round((d.ct[k] / dur) * w), 0, 2, h); }
    d.ov = o; d.ovDur = dur; d.ovW = cv.width;
  }
  c.clearRect(0, 0, w, h); c.drawImage(d.ov, 0, 0, w, h);
  const x = (shown(d) / d.ovDur) * w; c.fillStyle = 'rgba(11,12,14,.55)'; c.fillRect(0, 0, x, h); c.fillStyle = '#fff'; c.fillRect(Math.round(x) - 1, 0, 2, h);
  if (d.loop) { c.fillStyle = 'rgba(61,155,255,.35)'; c.fillRect((d.loop[0] / d.ovDur) * w, 0, Math.max(2, ((d.loop[1] - d.loop[0]) / d.ovDur) * w), h); }
}
/** WAVR-Mixzonen: Transition 1 (D bis F) und Mix-Out (G bis H) als Fläche, damit man sieht, wo gemischt wird. */
function mixZones(d) {
  const c = d.ct, z = []; if (!c) return z;
  if (c.D != null && c.X != null && c.X > c.D) z.push({ a: c.D, b: c.X, fill: 'rgba(80,220,205,.13)' });
  if (c.F != null && c.G != null && c.G > c.F) z.push({ a: c.F, b: c.G, fill: 'rgba(255,154,31,.13)' });
  return z;
}
const CUEN = { A: 'Start', B: 'Bass Swap', H1: 'C', D: 'Mix 1', H2: 'E', X: 'Mix 1 Ende', F: 'Mix-Out', G: 'Mix-Out Ende' };
/** Nächster Cue vor der Abspielposition, mit Abstand in Takten.Beats (wie man auf Platten zählt). */
function nextCue(d, p) {
  if (!d.ct || !d.a) return null; let best = null;
  for (const k of A.MK.slice(0, 8)) { const at = d.ct[k]; if (at != null && at > p + 0.05 && (!best || at < best.at)) best = { k, at }; }
  if (!best) return null; const b = Math.max(0, beatPos(d.a, best.at) - beatPos(d.a, p));
  return { ...best, bars: Math.floor(b / 4), beat: Math.floor(b % 4) + 1 };
}
const setTxt = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
function drawScreen(d, el) {
  const ps = $('.ps', el); if (!ps || !ps.offsetParent) return false;
  const cv = $('.psw', ps), { c, w, h } = fit(cv); if (w) lane(c, d, 0, w, h, true);
  overview(d, $('.psov', ps));
  const p = shown(d), dur = d.a ? d.a.dur : d.buf ? d.buf.duration : 0, sp = speed(d), o = other(d), rem = dur - p;
  // Partner-Deck als schmaler Streifen im gleichen Zoom: Beats liegen sichtbar übereinander (eigene Idee)
  const po = $('.psother', ps); if (po.offsetParent) { const oc = fit($('.pso', po)); if (oc.w) lane(oc.c, o, 0, oc.w, oc.h, true, true); const r = o.buf ? (o.a ? o.a.dur : o.buf.duration) - shown(o) : 0; setTxt($('.psot', po), o.buf ? `-${fm(r)} · ${(bpm(o) * speed(o)).toFixed(1)}` : 'leer'); po.classList.toggle('on', o.on); }
  setTxt($('.psrem', ps), d.buf ? '-' + fm(rem) : '–'); $('.psrem', ps).classList.toggle('end', !!d.buf && d.on && rem < 30);
  setTxt($('.psel', ps), d.buf ? fm(p) : '');
  setTxt($('.psb', ps), d.buf && bpm(d) ? (bpm(d) * sp).toFixed(1) : '–');
  setTxt($('.pspct', ps), d.buf ? `${tempoPct(d.rate) > 0 ? '+' : ''}${tempoPct(d.rate).toFixed(2)}%` : '–');
  setTxt($('.psrng', ps), `Tempo ±${Math.round(d.range * 100)}`); setTxt($('.psmt', ps), d.keylock ? 'Keylock' : '');
  const m = masterDeck(), isM = !!(d.buf && m === d && o.buf);
  ps.classList.toggle('master', isM); ps.classList.toggle('on', d.on); ps.classList.toggle('sync', !!d.sync);
  setTxt($('.psbl', ps), d.sync ? 'Sync' : isM ? 'Master' : 'BPM');
  const k = d.t && d.t.key ? (d.keylock ? d.t.key : shiftKey(d.t.key, sp)) : null, kh = kc(d.t, k), kEl = $('.pskey', ps); if (kEl.dataset.k !== kh) { kEl.innerHTML = kh; kEl.dataset.k = kh; }
  let mk = ''; if (k && o.t && o.t.key && o.buf) { const ok = o.keylock ? o.t.key : shiftKey(o.t.key, speed(o)), r = matchScore({ key: ok, bpm: 0 }, { key: k, bpm: 0 }); mk = r.key ? '✓' : '≠'; }
  const mkEl = $('.psmk', ps); setTxt(mkEl, mk); mkEl.className = 'psmk' + (mk === '✓' ? ' ok' : mk ? ' bad' : ''); mkEl.title = mk === '✓' ? 'Tonart passt zum anderen Deck' : mk ? 'Tonart reibt mit dem anderen Deck' : '';
  // Takt-Anzeige: welcher Beat im Takt, und wo der Beat des anderen Decks liegt
  const q = d.a ? beatPos(d.a, p) : -1, ph = $('.psph', ps); $$('i', ph).forEach((i, j) => i.classList.toggle('on', q >= 0 && ((Math.floor(q) % 4) + 4) % 4 === j));
  const u = $('u', ph); if (d.a && o.a && o.on) { const oq = beatPos(o.a, shown(o)), x = ((oq % 4) + 4) % 4; u.style.left = `${(x / 4) * 100}%`; u.hidden = false; let off = (q - Math.floor(q)) - (oq - Math.floor(oq)); if (off > 0.5) off -= 1; if (off < -0.5) off += 1; ph.classList.toggle('ok', d.on && Math.abs(off) < 0.03); } else { u.hidden = true; ph.classList.remove('ok'); }
  const nx = nextCue(d, p), bars = $('.psbars', ps);
  setTxt($('.psbv', bars), nx ? `${nx.bars}.${nx.beat}` : '--.-'); setTxt($('.psbn', bars), nx ? `bis ${A.LBL[nx.k]} ${CUEN[nx.k] || ''}` : 'kein Cue mehr'); bars.style.setProperty('--c', nx ? A.CUE[nx.k].col : 'var(--dim)'); bars.classList.toggle('soon', !!nx && nx.bars < 4);
  // Hot-Cue-Buchstaben über der Übersicht, einmal pro Track
  const lt = $('.psletters', ps), key = d.id + ':' + (d.ct ? A.MK.slice(0, 8).map((k2) => d.ct[k2]).join(',') : '') + ':' + dur;
  if (lt.dataset.k !== key) { lt.dataset.k = key; lt.innerHTML = d.ct && dur ? A.MK.slice(0, 8).filter((k2) => d.ct[k2] != null).map((k2) => `<span style="left:${(d.ct[k2] / dur) * 100}%;--c:${A.CUE[k2].col}">${A.LBL[k2]}</span>`).join('') : ''; }
  return true;
}
const fm = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`; };
function draw() {
  const z = $('#dkZoom'); if (!z) return;
  const { c, w, h } = fit(z); if (w && z.offsetParent) { const lh = (h - 4) / 2; lane(c, D[0], 0, w, lh); lane(c, D[1], lh + 4, w, lh); }
  for (const d of D) {
    const el = $(`.dk[data-d="${d.n}"]`); if (!el) continue;
    const scr = drawScreen(d, el);
    if (!scr) overview(d, $('.dkov', el));
    const p = shown(d), dur = d.a ? d.a.dur : d.buf ? d.buf.duration : 0, sp = speed(d);
    const rem = dur - p; $('.dkrem', el).textContent = d.buf ? '-' + fm(rem) : '–'; $('.dkrem', el).classList.toggle('end', !!d.buf && d.on && rem < 30);
    $('.dkel', el).textContent = d.buf ? fm(p) : '';
    $('.dkb', el).textContent = d.buf && bpm(d) ? (bpm(d) * sp).toFixed(1) : '–';
    $('.dkp', el).textContent = d.buf ? `${tempoPct(d.rate) > 0 ? '+' : ''}${tempoPct(d.rate).toFixed(1)} %` : '';
    const k = d.t && d.t.key ? (d.keylock ? d.t.key : shiftKey(d.t.key, sp)) : null, kEl = $('.dkkey', el), kh = kc(d.t, k);
    if (kEl.dataset.k !== kh) { kEl.innerHTML = kh; kEl.dataset.k = kh; }
    const q = d.a ? Math.floor(beatPos(d.a, p)) : -1; $$('.dkbeat i', el).forEach((i, j) => i.classList.toggle('on', q >= 0 && ((q % 4) + 4) % 4 === j));
    el.classList.toggle('on', d.on); $('[data-cue]', el).classList.toggle('on', !!d.buf && !d.on);
    for (const b of $$('[data-tg]', el)) b.classList.toggle('on', !!d[b.dataset.tg]);
    $$('[data-loop]', el).forEach((b) => b.classList.toggle('on', +b.dataset.loop > 0 && loopLen(d) === +b.dataset.loop));
    const ag = $(`[data-ag="${d.n}"]`); if (ag) { const v = agDb(d); const own = Number.isFinite(d.t?.manual?.gain); ag.textContent = d.a && (DK.ag || own) ? `${own ? 'Gain' : 'AG'} ${v > 0 ? '+' : ''}${v.toFixed(1)} dB` : ''; }
  }
}

function bindUi() {
  const s = $('#decks');
  const dk = (e) => { const el = e.target.closest('.dk'); return el ? D[+el.dataset.d - 1] : null; };
  s.addEventListener('pointerdown', (e) => {
    const d = dk(e); if (!d) return;
    if (e.target.closest('[data-cue]')) { e.preventDefault(); cueDown(d); const up = () => { cueUp(d); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); }; addEventListener('pointerup', up); addEventListener('pointercancel', up); }
    const ov = e.target.closest('.dkov,.psov'); if (ov && d.buf) { const r = ov.getBoundingClientRect(); seek(d, ((e.clientX - r.left) / r.width) * d.ovDur); }
  });
  // Handy hochkant: ein Deck groß, wischen wechselt das Deck
  let sw = null;
  s.addEventListener('touchstart', (e) => { const r = e.target.closest('.dkrow'); sw = r && !e.target.closest('input,canvas,select') && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
  s.addEventListener('touchend', (e) => { if (!sw) return; const t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y; sw = null; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) showOne(dx < 0 ? 2 : 1); }, { passive: true });
  s.addEventListener('toggle', (e) => { if (e.target.matches && e.target.matches('.dkopt')) DK.optOpen = e.target.open; }, true);
  s.addEventListener('click', (e) => { 
    const T = e.target;
    const op = s.querySelector('.dkopt'); if (op && op.open && !T.closest('.dkopt')) op.open = false; const mo = s.querySelector('.dkmodes'); if (mo && mo.open && !T.closest('.dkmodes')) mo.open = false;
    const mg = T.closest('[data-mode-go]'); if (mg) { const b = document.querySelector(`#viewSw [data-view="${mg.dataset.modeGo}"]`); const m = s.querySelector('.dkmodes'); if (m) m.open = false; if (b && mg.dataset.modeGo !== 'decks') b.click(); return; }
    const on1 = T.closest('[data-one]'); if (on1) { showOne(+on1.dataset.one); return; }
    if (T.closest('[data-disp]')) { DK.disp = !DK.disp; savePrefs(); render(); return; }
    const z = T.closest('[data-zoom]'); if (z) { const i = ZOOMS.indexOf(DK.zoom) - +z.dataset.zoom; DK.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, i))]; savePrefs(); return; }
    if (T.closest('[data-q]')) { DK.q = !DK.q; T.closest('[data-q]').classList.toggle('on', DK.q); savePrefs(); return; }
    if (T.closest('[data-agt]')) { DK.ag = !DK.ag; T.closest('[data-agt]').classList.toggle('on', DK.ag); T.closest('[data-agt]').textContent = DK.ag ? 'An' : 'Aus'; D.forEach(mixApply); savePrefs(); return; }
    if (T.closest('[data-rec]')) { recToggle(); return; }
    if (T.closest('[data-rec-sm]') && DK.recDone) { A.openSetMaster([DK.recDone.wav, DK.recDone.cue]); return; }
    if (T.closest('[data-rec-dl]') && DK.recDone) { download(DK.recDone.wav.name, DK.recDone.wav); setTimeout(() => download(DK.recDone.cue.name, DK.recDone.cue), 400); return; }
    if (T.closest('[data-goto-br]')) { $('.dkbr').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (T.closest('[data-match]')) { DK.match = !DK.match; renderBrowser(); return; }
    if (T.closest('[data-fxon]')) { DK.fx.on = !DK.fx.on; T.closest('[data-fxon]').classList.toggle('on', DK.fx.on); fxApply(); return; }
    const pf = T.closest('[data-pfl]'); if (pf) { const d = D[+pf.dataset.pfl - 1]; toggle(d, 'pfl'); pf.classList.toggle('on', d.pfl); return; }
    const ld = T.closest('[data-ld]'); if (ld) { const id = ld.closest('[data-id]').dataset.id; DK.sel = id; showOne(+ld.dataset.ld); loadDeck(+ld.dataset.ld, id); return; }
    const r = T.closest('.dkr'); if (r) { DK.sel = r.dataset.id; renderBrowser(); return; }
    const d = dk(e); if (!d) return;
    if (T.closest('[data-play]')) playBtn(d);
    const p = T.closest('[data-pad]'); if (p) pad(d, p.dataset.pad);
    const j = T.closest('[data-jump]'); if (j) jump(d, +j.dataset.jump * DK.jump);
    const l = T.closest('[data-loop]'); if (l) loop(d, +l.dataset.loop);
    const g = T.closest('[data-tg]'); if (g) toggle(d, g.dataset.tg);
    if (T.closest('[data-t0]')) { d.sync = false; tempoSet(d, 0.5); const r2 = $('[data-tempo]', T.closest('.dk')); if (r2) r2.value = 0.5; }
  });
  s.addEventListener('input', (e) => {
    const x = e.target, d = dk(e);
    if (x.matches('[data-tempo]') && d) { d.sync = false; tempoSet(d, +x.value); }
    if (x.matches('[data-xf]')) { DK.xf = +x.value; D.forEach(mixApply); }
    if (x.dataset.vol) { const dd = D[+x.dataset.vol - 1]; dd.vol = +x.value; mixApply(dd); }
    if (x.dataset.flt) { const dd = D[+x.dataset.flt - 1]; dd.filt = +x.value; mixApply(dd); }
    if (x.dataset.eq) { const [n, k] = x.dataset.eq.split(':'), dd = D[+n - 1]; dd.eq[k] = +x.value; mixApply(dd); }
    if (x.matches('[data-wc]')) { DK.wc = WAVE_COLORS[x.value] ? x.value : 'classic'; COL = waveColors(DK.wc); D.forEach((d) => { d.ov = null; }); savePrefs(); const l = $('.dkwcl', s); if (l) l.innerHTML = wcLegend(); }
    if (x.matches('[data-lat]')) { const v = Math.round(+x.value); DK.lat = Number.isFinite(v) ? Math.max(-100, Math.min(500, v)) : 0; savePrefs(); }
    if (x.matches('[data-cm]')) { DK.cm = +x.value; if (G.cueA) { G.cueA.gain.value = 1 - DK.cm; G.cueB.gain.value = DK.cm; } savePrefs(); }
    if (x.matches('[data-fxl]')) { DK.fx.lvl = +x.value; fxApply(); savePrefs(); }
  });
  s.addEventListener('change', (e) => {
    const x = e.target, d = dk(e);
    if (x.matches('[data-jsel]')) { DK.jump = +x.value; $$('[data-jsel]').forEach((y) => { y.value = x.value; }); savePrefs(); }
    if (x.matches('[data-range]') && d) { d.range = +x.value; if (!d.sync) tempoSet(d, d.tempo); }
    if (x.matches('[data-out]')) { DK.out = x.value; if (G.merge) routing(); savePrefs(); render(); }
    if (x.matches('[data-fxt]')) { DK.fx.type = x.value; fxApply(); savePrefs(); }
    if (x.matches('[data-fxb]')) { DK.fx.beats = +x.value; fxApply(); savePrefs(); }
  });
}
